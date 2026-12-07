"""Capture real screenshots of the running Attendo system with headless Chrome (DevTools protocol).

Usage (backend venv has `websockets`):
    backend/.venv/Scripts/python docs/defense-pack/capture_screens.py [base_url] [api_url]

Defaults: http://localhost:5174 and http://127.0.0.1:8000. Only signed-out screens are captured,
so no account, password or token is used. Images are written to docs/defense-pack/screenshots/.
"""
import asyncio
import base64
import json
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

import websockets

CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
OUT = Path(__file__).resolve().parent / "screenshots"
BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5174").rstrip("/")
API = (sys.argv[2] if len(sys.argv) > 2 else "http://127.0.0.1:8000").rstrip("/")
PORT = 9333

CLICK_TEXT = """(text => {
  const el = [...document.querySelectorAll('button, a')].find(e => e.textContent.trim() === text);
  if (!el) return 'missing: ' + text;
  el.click(); return 'clicked';
})(%s)"""

SUBMIT_FORM = """(() => { const f = document.querySelector('form'); if (!f) return 'no form';
  f.requestSubmit(); return 'submitted'; })()"""

TYPE_PASSWORD = """((id, value) => { const el = document.getElementById(id); if (!el) return 'missing';
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); return 'typed'; })(%s, %s)"""

JOBS = [
    {"file": "Fig3.9_swagger.png", "url": f"{API}/docs", "size": (1440, 900), "wait": 4},
    {"file": "Fig5.1a_instructor_signin.png", "url": f"{BASE}/index.html", "size": (1440, 900), "wait": 4},
    {"file": "Fig5.1b_instructor_register.png", "url": f"{BASE}/index.html", "size": (1440, 1000), "wait": 4,
     "steps": [CLICK_TEXT % json.dumps("Create an account"), TYPE_PASSWORD % (json.dumps("password"), json.dumps("weakpass"))]},
    {"file": "Fig5.8a_student_signin_mobile.png", "url": f"{BASE}/student.html", "size": (390, 844), "mobile": True, "wait": 4},
    {"file": "Fig5.8b_student_signup_validation_mobile.png", "url": f"{BASE}/student.html", "size": (390, 1400), "mobile": True, "wait": 4,
     "steps": [CLICK_TEXT % json.dumps("Create a student account"), SUBMIT_FORM]},
    {"file": "Fig3.7a_student_signin_desktop.png", "url": f"{BASE}/student.html", "size": (1440, 900), "wait": 4},
    {"file": "Fig5.7_invitation_invalid.png", "url": f"{BASE}/join/ZZZZ-ZZZZ", "size": (390, 844), "mobile": True, "wait": 5},
]


class Page:
    def __init__(self, ws):
        self.ws, self.next_id = ws, 0

    async def send(self, method, **params):
        self.next_id += 1
        my_id = self.next_id
        await self.ws.send(json.dumps({"id": my_id, "method": method, "params": params}))
        while True:
            message = json.loads(await self.ws.recv())
            if message.get("id") == my_id:
                if "error" in message:
                    raise RuntimeError(f"{method}: {message['error']}")
                return message.get("result", {})


async def capture(job):
    request = urllib.request.Request(f"http://127.0.0.1:{PORT}/json/new?about:blank", method="PUT")
    target = json.loads(urllib.request.urlopen(request).read())
    async with websockets.connect(target["webSocketDebuggerUrl"], max_size=50_000_000) as ws:
        page = Page(ws)
        width, height = job["size"]
        mobile = job.get("mobile", False)
        await page.send("Emulation.setDeviceMetricsOverride", width=width, height=height,
                        deviceScaleFactor=2 if mobile else 1, mobile=mobile)
        await page.send("Page.enable")
        await page.send("Page.navigate", url=job["url"])
        await asyncio.sleep(job.get("wait", 3))
        for step in job.get("steps", []):
            result = await page.send("Runtime.evaluate", expression=step, returnByValue=True)
            print("  step:", result.get("result", {}).get("value"))
            await asyncio.sleep(1.5)
        shot = await page.send("Page.captureScreenshot", format="png", captureBeyondViewport=False)
        (OUT / job["file"]).write_bytes(base64.b64decode(shot["data"]))
        print("saved", job["file"])
    urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/close/{target['id']}")


async def main():
    OUT.mkdir(exist_ok=True)
    profile = tempfile.mkdtemp(prefix="attendo-shots-")
    chrome = subprocess.Popen([CHROME, "--headless=new", f"--remote-debugging-port={PORT}",
                               f"--user-data-dir={profile}", "--hide-scrollbars", "--no-first-run",
                               "about:blank"])
    try:
        for _ in range(50):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/version")
                break
            except OSError:
                await asyncio.sleep(0.2)
        only = set(sys.argv[3:])
        for job in JOBS:
            if not only or job["file"] in only:
                await capture(job)
    finally:
        chrome.terminate()


asyncio.run(main())
