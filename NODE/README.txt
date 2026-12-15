OUTLIER NODE — BUILD 0.6.1

START NODE
1. Extract the NODE folder.
2. Install Python 3.10+ if needed (python.org; enable Add Python to PATH).
3. Double-click run.bat.
4. Copy the first-run password from the terminal.
5. Open http://127.0.0.1:8765 and sign in.

NEW IN 0.3
- Bolder, clearer typography while preserving the minimal monochrome design.
- System page adds battery status where supported.
- Authenticated Windows controls: lock, restart and shutdown.
- Restart/shutdown use a 15-second delay and require confirmation in the dashboard.
- A cancel button can abort a scheduled restart/shutdown.
- File preview for images, common text files, audio and video.
- Rename and delete individual files.
- Media Room for audio/video files in the root of File Space.
- Manual clipboard bridge: read Windows clipboard on your phone, or send phone text to Windows clipboard.
- Existing CPU/RAM/disk monitoring and Quick Notes retained.

FILE SAFETY
NODE can only browse/manage files inside NODE/data/files. It does not expose the rest of your Windows drive.
Uploads are limited to 50 MB. Folder deletion is disabled.
Clipboard access is manual and requires you to press a button.

REMOTE ACCESS — PRIVATE TAILSCALE NETWORK
1. Install Tailscale on the Windows PC and your phone.
2. Sign both devices into the SAME Tailscale account/tailnet.
3. Start NODE with run.bat and keep its terminal open.
4. On Windows, open Command Prompt and run:
   tailscale serve --bg 8765
5. Follow any Tailscale HTTPS/Serve setup prompt. Copy the https://...ts.net URL it prints.
6. On your phone, open Tailscale and connect. Visit that https://...ts.net address.
7. Sign into NODE using the same NODE password.

This is private to devices in your Tailscale network; it is not a public website.
Do NOT use `tailscale funnel`, router port forwarding, or expose NODE directly to the public internet.
NODE itself remains on-demand: remote access works only while the PC is on, Tailscale is connected, and run.bat is running.
To turn off the Tailscale Serve proxy later, run:
   tailscale serve reset

Keep node_config.json and your NODE password private. Do not share your tailnet with people you do not trust.


UPDATING FROM 0.2.0
1. Stop the old NODE process with Ctrl+C in its terminal.
2. Keep a backup of your existing NODE folder, especially node_config.json and data.
3. Extract this 0.6.1 ZIP into a NEW folder.
4. Copy your old node_config.json into the new NODE folder so your password stays the same.
5. Copy your old data folder into the new NODE folder to keep notes and files.
6. Run the new run.bat. Your Tailscale Serve command can remain as it is because NODE still uses port 8765.

REMOTE CONTROL NOTES
- Controls are protected by NODE's existing login token and should only be used over your private Tailscale network.
- Lock locks the active Windows session. It does not stop NODE.
- Restart and shutdown are delayed by 15 seconds. Use CANCEL SCHEDULED POWER ACTION during that window if needed.
- Keep the PC and NODE private; do not enable Tailscale Funnel or public port forwarding.


UPDATE NOTE — 0.6.1
The authenticated start screen is now a minimal NODE profile landing page. Use VIEW MODULES to open the existing dashboard tools. The profile circle is a temporary placeholder; replace it with a photo later if desired.
