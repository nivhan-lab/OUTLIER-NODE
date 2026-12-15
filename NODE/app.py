from pathlib import Path
from datetime import datetime
import json, secrets, sqlite3, subprocess, platform, ctypes
from fastapi import FastAPI, Header, HTTPException, UploadFile, File
from fastapi.responses import HTMLResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
import psutil, uvicorn
try:
    import pyperclip
except ImportError:
    pyperclip = None

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
FILES = DATA / "files"
DB = DATA / "node.db"
CONFIG = ROOT / "node_config.json"
FILES.mkdir(parents=True, exist_ok=True)

if CONFIG.exists():
    config = json.loads(CONFIG.read_text(encoding="utf-8"))
else:
    config = {"password": secrets.token_urlsafe(16)}
    CONFIG.write_text(json.dumps(config, indent=2), encoding="utf-8")
    print("\\nNODE first-run password:", config["password"])
    print("Keep this password private.\\n")

app = FastAPI(title="OUTLIER NODE")
app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")

def connect():
    c = sqlite3.connect(DB)
    c.row_factory = sqlite3.Row
    return c

with connect() as c:
    c.execute("CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, body TEXT NOT NULL, created TEXT NOT NULL)")

def require_auth(authorization):
    expected = "Bearer " + config["password"]
    if not authorization or not secrets.compare_digest(authorization, expected):
        raise HTTPException(401, "Sign in required")

def safe_path(relative=""):
    base = FILES.resolve()
    target = (FILES / relative).resolve()
    if target != base and base not in target.parents:
        raise HTTPException(400, "Invalid path")
    return target

class LoginBody(BaseModel):
    password: str

class NoteBody(BaseModel):
    body: str

@app.get("/", response_class=HTMLResponse)
def index():
    return (ROOT / "static" / "index.html").read_text(encoding="utf-8")

@app.post("/api/login")
def login(body: LoginBody):
    if not secrets.compare_digest(body.password, config["password"]):
        raise HTTPException(401, "Incorrect password")
    return {"token": config["password"]}

@app.get("/api/status")
def status(authorization: str | None = Header(default=None)):
    require_auth(authorization)
    vm = psutil.virtual_memory()
    disk = psutil.disk_usage(str(ROOT))
    return {
        "cpu": psutil.cpu_percent(interval=0.2),
        "ram": vm.percent,
        "ram_used": round(vm.used / 1024**3, 1),
        "ram_total": round(vm.total / 1024**3, 1),
        "disk": disk.percent,
        "disk_free": round(disk.free / 1024**3, 1),
        "uptime": round((datetime.now().timestamp() - psutil.boot_time()) / 3600, 1),
        "battery": (
            {"percent": round(psutil.sensors_battery().percent),
             "plugged": psutil.sensors_battery().power_plugged}
            if psutil.sensors_battery() else None
        )
    }

@app.get("/api/files")
def list_files(path: str = "", authorization: str | None = Header(default=None)):
    require_auth(authorization)
    folder = safe_path(path)
    if not folder.is_dir():
        raise HTTPException(404, "Folder not found")
    result = []
    for item in sorted(folder.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower())):
        result.append({"name": item.name, "directory": item.is_dir(),
                       "size": item.stat().st_size if item.is_file() else 0})
    return {"path": path, "items": result}

@app.post("/api/upload")
async def upload(path: str = "", file: UploadFile = File(...),
                 authorization: str | None = Header(default=None)):
    require_auth(authorization)
    folder = safe_path(path)
    if not folder.is_dir():
        raise HTTPException(404, "Folder not found")
    name = Path(file.filename or "upload.bin").name
    target = safe_path(str(Path(path) / name))
    if target.exists():
        raise HTTPException(409, "That filename already exists")
    content = await file.read(50 * 1024 * 1024 + 1)
    if len(content) > 50 * 1024 * 1024:
        raise HTTPException(413, "Maximum file size is 50 MB")
    target.write_bytes(content)
    return {"ok": True}

@app.get("/api/download")
def download(path: str, authorization: str | None = Header(default=None)):
    require_auth(authorization)
    target = safe_path(path)
    if not target.is_file():
        raise HTTPException(404, "File not found")
    return FileResponse(target, filename=target.name)

@app.post("/api/folder")
def folder(path: str = "", name: str = "", authorization: str | None = Header(default=None)):
    require_auth(authorization)
    if not name or name in {".", ".."} or "/" in name or "\\" in name:
        raise HTTPException(400, "Invalid folder name")
    parent = safe_path(path)
    if not parent.is_dir():
        raise HTTPException(404, "Folder not found")
    (parent / name).mkdir(exist_ok=False)
    return {"ok": True}

@app.get("/api/notes")
def notes(authorization: str | None = Header(default=None)):
    require_auth(authorization)
    with connect() as c:
        return [dict(r) for r in c.execute("SELECT * FROM notes ORDER BY id DESC")]

@app.post("/api/notes")
def add_note(body: NoteBody, authorization: str | None = Header(default=None)):
    require_auth(authorization)
    value = body.body.strip()
    if not value or len(value) > 3000:
        raise HTTPException(400, "Notes must be 1–3000 characters")
    with connect() as c:
        cur = c.execute("INSERT INTO notes(body, created) VALUES (?, ?)",
                        (value, datetime.now().strftime("%d %b %Y · %H:%M")))
        return {"id": cur.lastrowid}

@app.delete("/api/notes/{note_id}")
def remove_note(note_id: int, authorization: str | None = Header(default=None)):
    require_auth(authorization)
    with connect() as c:
        c.execute("DELETE FROM notes WHERE id=?", (note_id,))
    return {"ok": True}


@app.post("/api/rename")
def rename_file(path: str = "", new_name: str = "",
                authorization: str | None = Header(default=None)):
    require_auth(authorization)
    if not new_name or new_name in {".", ".."} or "/" in new_name or "\\" in new_name:
        raise HTTPException(400, "Invalid new name")
    source = safe_path(path)
    if not source.exists():
        raise HTTPException(404, "File not found")
    target = safe_path(str(source.parent.relative_to(FILES) / new_name))
    if target.exists():
        raise HTTPException(409, "A file with that name already exists")
    source.rename(target)
    return {"ok": True, "name": new_name}

@app.delete("/api/files")
def delete_file(path: str, authorization: str | None = Header(default=None)):
    require_auth(authorization)
    target = safe_path(path)
    if not target.exists():
        raise HTTPException(404, "File not found")
    # Deliberately restrict deletion to files; folder deletion is not enabled.
    if not target.is_dir():
        target.unlink()
        return {"ok": True}
    raise HTTPException(400, "Folder deletion is disabled")

@app.get("/api/preview")
def preview_file(path: str, authorization: str | None = Header(default=None)):
    require_auth(authorization)
    target = safe_path(path)
    if not target.is_file():
        raise HTTPException(404, "File not found")
    return FileResponse(target, filename=target.name, content_disposition_type="inline")

@app.get("/api/clipboard")
def get_clipboard(authorization: str | None = Header(default=None)):
    require_auth(authorization)
    if pyperclip is None:
        raise HTTPException(503, "Clipboard support is not installed. Restart run.bat.")
    try:
        return {"text": pyperclip.paste()}
    except Exception:
        raise HTTPException(503, "Could not read the Windows clipboard")

@app.post("/api/clipboard")
def set_clipboard(note: NoteBody, authorization: str | None = Header(default=None)):
    require_auth(authorization)
    if pyperclip is None:
        raise HTTPException(503, "Clipboard support is not installed. Restart run.bat.")
    if len(note.body) > 10000:
        raise HTTPException(400, "Clipboard text is limited to 10,000 characters")
    try:
        pyperclip.copy(note.body)
        return {"ok": True}
    except Exception:
        raise HTTPException(503, "Could not write to the Windows clipboard")

class PowerAction(BaseModel):
    action: str

@app.post("/api/system/action")
def system_action(body: PowerAction, authorization: str | None = Header(default=None)):
    require_auth(authorization)
    if platform.system() != "Windows":
        raise HTTPException(501, "Remote PC controls are available on Windows only")
    action = body.action
    if action == "lock":
        try:
            ctypes.windll.user32.LockWorkStation()
            return {"ok": True, "message": "PC locked"}
        except Exception:
            raise HTTPException(500, "Could not lock this Windows session")
    if action == "restart":
        command = ["shutdown", "/r", "/t", "15"]
    elif action == "shutdown":
        command = ["shutdown", "/s", "/t", "15"]
    else:
        raise HTTPException(400, "Unknown system action")
    try:
        subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return {"ok": True, "message": "Power action scheduled in 15 seconds"}
    except Exception:
        raise HTTPException(500, "Could not schedule the power action")

@app.post("/api/system/cancel-power")
def cancel_power(authorization: str | None = Header(default=None)):
    require_auth(authorization)
    if platform.system() != "Windows":
        raise HTTPException(501, "Available on Windows only")
    try:
        subprocess.Popen(["shutdown", "/a"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return {"ok": True, "message": "Scheduled shutdown/restart cancelled"}
    except Exception:
        raise HTTPException(500, "Could not cancel the scheduled power action")


# Quick Share: its own folder, so it never touches File Space
SHARE = DATA / "share"
SHARE.mkdir(parents=True, exist_ok=True)

def share_path(name):
    target = (SHARE / name).resolve()
    if target.parent != SHARE.resolve():
        raise HTTPException(400, "Invalid path")
    return target

@app.get("/api/share")
def list_share(authorization: str | None = Header(default=None)):
    require_auth(authorization)
    items = []
    for p in sorted(SHARE.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True):
        is_text = p.name.startswith("text-")
        items.append({"id": p.name, "name": p.name.split("__", 1)[-1], "size": p.stat().st_size,
                      "text": p.read_text(encoding="utf-8") if is_text else None})
    return items

@app.post("/api/share/text")
def share_text(body: NoteBody, authorization: str | None = Header(default=None)):
    require_auth(authorization)
    if not body.body.strip() or len(body.body) > 10000:
        raise HTTPException(400, "Text must be 1 to 10,000 characters")
    share_path(f"text-{secrets.token_hex(6)}.txt").write_bytes(body.body.encode("utf-8"))
    return {"ok": True}

@app.post("/api/share/file")
async def share_file(file: UploadFile = File(...), authorization: str | None = Header(default=None)):
    require_auth(authorization)
    content = await file.read(50 * 1024 * 1024 + 1)
    if len(content) > 50 * 1024 * 1024:
        raise HTTPException(413, "Maximum file size is 50 MB")
    name = Path(file.filename or "upload.bin").name
    share_path(f"file-{secrets.token_hex(6)}__{name}").write_bytes(content)
    return {"ok": True}

@app.get("/api/share/download")
def share_download(path: str, authorization: str | None = Header(default=None)):
    require_auth(authorization)
    target = share_path(path)
    if not target.is_file():
        raise HTTPException(404, "File not found")
    return FileResponse(target, filename=target.name.split("__", 1)[-1])

@app.delete("/api/share")
def share_delete(path: str, authorization: str | None = Header(default=None)):
    require_auth(authorization)
    share_path(path).unlink(missing_ok=True)
    return {"ok": True}

if __name__ == "__main__":
    print("NODE is running locally at http://127.0.0.1:8765")
    print("This starter binds to localhost only; remote access will be configured separately and securely.")
    uvicorn.run(app, host="127.0.0.1", port=8765, log_level="warning")
