
let token = sessionStorage.getItem("nodeToken") || "";
let currentPath = "", mediaUrl = "", shareSeen = "";

const $ = id => document.getElementById(id);

function toast(msg) {
  $("toast").textContent = msg;
  $("toast").classList.add("show");
  setTimeout(() => $("toast").classList.remove("show"), 2300);
}

async function api(url, opts = {}) {
  opts.headers = {
    ...(opts.headers || {}),
    ...(token ? { Authorization: "Bearer " + token } : {})
  };

  const r = await fetch(url, opts);
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw Error(d.detail || "Request failed");
  }
  return r.status === 204 ? {} : r.json();
}

function show(view) {
  document.querySelectorAll(".view").forEach(x => x.hidden = true);

  const landing = view === "landing";
  $("landingView").hidden = !landing;
  $("workspaceHeader").hidden = landing;

  document.querySelector(".nav").classList.add("nav-visible");
  $("lockBtn").classList.add("lock-visible");

  document.querySelectorAll(".nav button").forEach(b =>
    b.classList.toggle("active", b.dataset.view === view)
  );

  if (!landing) {
    const target = $(view + "View");
    if (!target) return;

    target.hidden = false;

    const names = {
      overview: "YOUR SPACE",
      files: "FILE SPACE",
      media: "MEDIA ROOM",
      clipboard: "CLIPBOARD LINK",
      notes: "QUICK NOTES",
      system: "SYSTEM",
      share: "QUICK SHARE",
      labs: "NODE LABS",
      creator: "THE CREATOR"
    };

    $("heading").innerHTML =
      (names[view] || view.toUpperCase()) + "<span>.</span>";

    $("sectionTag").textContent = "OUTLIER / NODE 001";

    if (view === "files") loadFiles();
    if (view === "notes") loadNotes();
    if (view === "system") refreshStatus();
    if (view === "media") loadMedia();
    if (view === "share") loadShare();
  }
}

async function refreshStatus() {
  try {
    const s = await api("/api/status");
    $("cpu").textContent = s.cpu;
    $("ram").textContent = s.ram;
    $("disk").textContent = s.disk;
    $("uptime").textContent = s.uptime;
    $("ramDetail").textContent = `${s.ram_used} / ${s.ram_total} GB`;
    $("diskDetail").textContent = s.disk_free + " GB free";
    $("batteryDetail").textContent = s.battery
      ? s.battery.percent + "%" + (s.battery.plugged ? " · CHARGING" : "")
      : "NOT AVAILABLE";
  } catch (e) {
    toast(e.message);
  }
}

function pathJoin(name) {
  return [currentPath, name].filter(Boolean).join("/");
}

function makeFileRow(item) {
  const row = document.createElement("div");
  row.className = "fileitem";

  const name = document.createElement("button");
  name.textContent = (item.directory ? "＋  " : "□  ") + item.name;
  name.onclick = () => item.directory
    ? (currentPath = pathJoin(item.name), loadFiles())
    : previewFile(pathJoin(item.name));

  const size = document.createElement("small");
  size.textContent = item.directory
    ? "FOLDER"
    : (item.size / 1024).toFixed(1) + " KB";

  const actions = document.createElement("div");
  actions.className = "fileactions";

  if (!item.directory) {
    const ren = document.createElement("button");
    ren.textContent = "RENAME";
    ren.onclick = () => renameFile(pathJoin(item.name));

    const del = document.createElement("button");
    del.textContent = "DELETE";
    del.onclick = () => deleteFile(pathJoin(item.name));

    actions.append(ren, del);
  }

  row.append(name, size, actions);
  return row;
}

async function loadFiles() {
  try {
    const d = await api("/api/files?path=" + encodeURIComponent(currentPath));
    $("crumb").textContent = "/" + currentPath;

    const box = $("fileList");
    box.innerHTML = "";

    if (!d.items.length)
      box.innerHTML = '<p class="placeholder">THIS FOLDER IS EMPTY.</p>';

    d.items.forEach(x => box.append(makeFileRow(x)));
  } catch (e) {
    toast(e.message);
  }
}

async function renameFile(path) {
  const old = path.split("/").pop();
  const name = prompt("RENAME FILE", old);
  if (!name || name === old) return;

  try {
    await api("/api/rename?path=" + encodeURIComponent(path) +
      "&new_name=" + encodeURIComponent(name), { method: "POST" });
    toast("RENAMED");
    loadFiles();
  } catch (e) {
    toast(e.message);
  }
}

async function deleteFile(path) {
  if (!confirm("Delete " + path.split("/").pop() + "? This cannot be undone."))
    return;

  try {
    await api("/api/files?path=" + encodeURIComponent(path), { method: "DELETE" });
    toast("DELETED");
    loadFiles();
  } catch (e) {
    toast(e.message);
  }
}

async function fetchBlob(path, endpoint) {
  const r = await fetch(endpoint + "?path=" + encodeURIComponent(path), {
    headers: { Authorization: "Bearer " + token }
  });

  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw Error(d.detail || "Could not load file");
  }

  return r.blob();
}

async function previewFile(path) {
  try {
    const blob = await fetchBlob(path, "/api/preview");
    const url = URL.createObjectURL(blob);
    const box = $("previewBox");

    box.hidden = false;
    box.innerHTML = "";

    const title = document.createElement("div");
    title.className = "sectionline";
    title.textContent = "PREVIEW / " + path.split("/").pop();

    const close = document.createElement("button");
    close.textContent = "CLOSE ×";
    close.onclick = () => {
      URL.revokeObjectURL(url);
      box.hidden = true;
      box.innerHTML = "";
    };

    title.append(close);
    box.append(title);

    const type = blob.type || "";
    let el;

    if (type.startsWith("image/")) {
      el = document.createElement("img");
      el.src = url;
      el.className = "imagepreview";
    } else if (type.startsWith("video/")) {
      el = document.createElement("video");
      el.controls = true;
      el.src = url;
      el.className = "mediapreview";
    } else if (type.startsWith("audio/")) {
      el = document.createElement("audio");
      el.controls = true;
      el.src = url;
    } else if (type.startsWith("text/") || /\.(txt|md|json|csv|log)$/i.test(path)) {
      el = document.createElement("pre");
      el.textContent = await blob.text();
      el.className = "textpreview";
    } else {
      el = document.createElement("p");
      el.className = "placeholder";
      el.textContent = "NO INLINE PREVIEW FOR THIS FILE TYPE. USE DOWNLOAD.";
    }

    box.append(el);

    const dl = document.createElement("a");
    dl.href = url;
    dl.download = path.split("/").pop();
    dl.textContent = "DOWNLOAD FILE";
    dl.className = "downloadlink";
    box.append(dl);
  } catch (e) {
    toast(e.message);
  }
}

async function downloadFile(path) {
  try {
    const blob = await fetchBlob(path, "/api/download");
    const a = document.createElement("a");
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = path.split("/").pop();
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (e) {
    toast(e.message);
  }
}

async function loadMedia() {
  try {
    const d = await api("/api/files?path=");
    const box = $("mediaList");
    box.innerHTML = "";

    const items = d.items.filter(x =>
      !x.directory && /\.(mp3|wav|ogg|m4a|aac|flac|mp4|webm|mov|m4v)$/i.test(x.name)
    );

    if (!items.length) {
      box.innerHTML = '<p class="placeholder">NO MEDIA FILES FOUND. UPLOAD AUDIO OR VIDEO INTO THE ROOT OF FILE SPACE.</p>';
      return;
    }

    items.forEach(item => {
      const row = document.createElement("div");
      row.className = "fileitem";

      const b = document.createElement("button");
      b.textContent = "▶  " + item.name;
      b.onclick = () => playMedia(item.name);

      const sz = document.createElement("small");
      sz.textContent = (item.size / 1048576).toFixed(1) + " MB";

      row.append(b, sz);
      box.append(row);
    });
  } catch (e) {
    toast(e.message);
  }
}

async function playMedia(name) {
  try {
    const blob = await fetchBlob(name, "/api/preview");

    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    mediaUrl = URL.createObjectURL(blob);

    const isVideo = /\.(mp4|webm|mov|m4v)$/i.test(name);

    $("playerBox").hidden = false;
    $("playerName").textContent = name;

    const v = $("videoPlayer");
    const a = $("audioPlayer");

    v.pause();
    a.pause();
    v.removeAttribute("src");
    a.removeAttribute("src");

    v.hidden = !isVideo;
    a.hidden = isVideo;

    const player = isVideo ? v : a;
    player.src = mediaUrl;
    player.load();
    player.play().catch(() => {});

    $("playerBox").scrollIntoView({ behavior: "smooth", block: "nearest" });
  } catch (e) {
    toast(e.message);
  }
}

async function loadNotes() {
  try {
    const ns = await api("/api/notes");
    const box = $("notesList");
    box.innerHTML = "";

    ns.forEach(n => {
      const row = document.createElement("div");
      row.className = "note";

      const text = document.createElement("span");
      text.textContent = n.body + "\n" + n.created;

      const del = document.createElement("button");
      del.textContent = "DELETE";
      del.onclick = async () => {
        try {
          await api("/api/notes/" + n.id, { method: "DELETE" });
          loadNotes();
        } catch (e) {
          toast(e.message);
        }
      };

      row.append(text, del);
      box.append(row);
    });
  } catch (e) {
    toast(e.message);
  }
}

$("loginForm").onsubmit = async e => {
  e.preventDefault();

  try {
    const r = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: $("password").value })
    });

    if (!r.ok) throw Error("Incorrect access key");

    const d = await r.json();
    token = d.token;
    sessionStorage.setItem("nodeToken", token);

    $("login").hidden = true;
    $("app").hidden = false;

    show("landing");
    refreshStatus();
    toast("ACCESS GRANTED");
  } catch (e) {
    toast(e.message);
  }
};

document.querySelectorAll("[data-view]").forEach(b =>
  b.onclick = () => show(b.dataset.view)
);

$("aboutNav").onclick = () => {
  show("landing");
  const panel = $("aboutPanel");
  panel.hidden = false;
  $("aboutBtn").innerHTML = 'ABOUT NODE <span>−</span>';
  panel.scrollIntoView({ behavior: "smooth", block: "center" });
};

document.querySelectorAll("[data-open]").forEach(b =>
  b.onclick = () => show(b.dataset.open)
);

$("lockBtn").onclick = () => {
  token = "";
  sessionStorage.removeItem("nodeToken");
  $("app").hidden = true;
  $("login").hidden = false;
  $("password").value = "";
  toast("NODE LOCKED");
};

$("upBtn").onclick = () => {
  currentPath = currentPath.split("/").slice(0, -1).join("/");
  loadFiles();
};

$("folderBtn").onclick = async () => {
  const name = prompt("NEW FOLDER NAME");
  if (!name) return;

  try {
    await api("/api/folder?path=" + encodeURIComponent(currentPath) +
      "&name=" + encodeURIComponent(name), { method: "POST" });
    loadFiles();
  } catch (e) {
    toast(e.message);
  }
};

$("fileInput").onchange = async e => {
  const f = e.target.files[0];
  if (!f) return;

  const fd = new FormData();
  fd.append("file", f);

  try {
    await api("/api/upload?path=" + encodeURIComponent(currentPath), {
      method: "POST",
      body: fd
    });
    toast("FILE UPLOADED");
    loadFiles();
  } catch (err) {
    toast(err.message);
  }

  e.target.value = "";
};

$("noteForm").onsubmit = async e => {
  e.preventDefault();

  try {
    await api("/api/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: $("noteText").value })
    });

    $("noteText").value = "";
    loadNotes();
    toast("NOTE SAVED");
  } catch (err) {
    toast(err.message);
  }
};

$("readClip").onclick = async () => {
  try {
    const d = await api("/api/clipboard");
    $("clipText").value = d.text;
    toast("WINDOWS CLIPBOARD READ");
  } catch (e) {
    toast(e.message);
  }
};

$("writeClip").onclick = async () => {
  try {
    await api("/api/clipboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: $("clipText").value })
    });
    toast("SENT TO WINDOWS CLIPBOARD");
  } catch (e) {
    toast(e.message);
  }
};

$("copyClip").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("clipText").value);
    toast("COPIED ON THIS DEVICE");
  } catch (e) {
    toast("Allow clipboard permission in your browser");
  }
};

async function systemAction(action) {
  const prompts = {
    lock: ["Lock this PC?", "The Windows session will lock immediately."],
    restart: ["Restart this PC?", "Windows will restart in 15 seconds."],
    shutdown: ["Shut down this PC?", "Windows will shut down in 15 seconds."]
  };

  const [title, detail] = prompts[action] || ["Run system action?", ""];
  if (!confirm(title + "\n\n" + detail)) return;

  try {
    const result = await api("/api/system/action", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action })
    });
    toast(result.message || "ACTION SENT");
  } catch (e) {
    toast(e.message);
  }
}

$("pcLock").onclick = () => systemAction("lock");
$("pcRestart").onclick = () => systemAction("restart");
$("pcShutdown").onclick = () => systemAction("shutdown");

$("pcCancel").onclick = async () => {
  if (!confirm("Cancel a scheduled restart or shutdown?")) return;

  try {
    const result = await api("/api/system/cancel-power", { method: "POST" });
    toast(result.message || "CANCELLED");
  } catch (e) {
    toast(e.message);
  }
};

$("menuBtn").onclick = () => {
  if (token) show("landing");
};

$("viewModulesBtn").onclick = () => show("overview");

$("aboutBtn").onclick = () => {
  const panel = $("aboutPanel");
  panel.hidden = !panel.hidden;
  $("aboutBtn").innerHTML = panel.hidden
    ? 'ABOUT NODE <span>+</span>'
    : 'ABOUT NODE <span>−</span>';
};

async function loadShare() {
  try {
    const items = await api("/api/share");
    const key = JSON.stringify(items);
    const box = $("shareList");

    if (key === shareSeen) return;
    shareSeen = key;
    box.innerHTML = "";

    if (!items.length)
      box.innerHTML = '<p class="placeholder">NOTHING SHARED YET.</p>';

    items.forEach(item => {
      const row = document.createElement("div");
      row.className = "fileitem";

      const label = document.createElement("span");
      label.className = "sharelabel";
      label.textContent = item.text ?? item.name + " (" +
        (item.size / 1024).toFixed(1) + " KB)";

      const btn = (text, fn) => {
        const b = document.createElement("button");
        b.className = "sharebtn";
        b.textContent = text;
        b.onclick = fn;
        return b;
      };

      const main = item.text !== null
        ? btn("COPY", async () => {
            try {
              await navigator.clipboard.writeText(item.text);
              toast("COPIED");
            } catch (e) {
              toast("Could not copy");
            }
          })
        : btn("DOWNLOAD", () => downloadShare(item));

      const del = btn("DELETE", async () => {
        try {
          await api("/api/share?path=" + encodeURIComponent(item.id), {
            method: "DELETE"
          });
          shareSeen = "";
          loadShare();
        } catch (e) {
          toast(e.message);
        }
      });

      row.append(label, main, del);
      box.append(row);
    });
  } catch (e) {
    toast(e.message);
  }
}

async function downloadShare(item) {
  try {
    const url = URL.createObjectURL(
      await fetchBlob(item.id, "/api/share/download")
    );

    const a = document.createElement("a");
    a.href = url;
    a.download = item.name;
    a.click();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (e) {
    toast(e.message);
  }
}

$("shareSend").onclick = async () => {
  try {
    await api("/api/share/text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: $("shareText").value })
    });

    $("shareText").value = "";
    toast("SENT");
    shareSeen = "";
    loadShare();
  } catch (e) {
    toast(e.message);
  }
};

$("shareFile").onchange = async e => {
  const f = e.target.files[0];
  if (!f) return;

  const fd = new FormData();
  fd.append("file", f);

  try {
    toast("SENDING...");
    await api("/api/share/file", { method: "POST", body: fd });
    toast("SENT");
    shareSeen = "";
    loadShare();
  } catch (err) {
    toast(err.message);
  }

  e.target.value = "";
};

setInterval(() => {
  if (token && !$("app").hidden) refreshStatus();
}, 5000);

setInterval(() => {
  if (token && !$("app").hidden && !$("shareView").hidden) loadShare();
}, 4000);

if (token) {
  $("login").hidden = true;
  $("app").hidden = false;
  show("landing");
  refreshStatus();
}
