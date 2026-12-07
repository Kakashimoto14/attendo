"""Draw the low-fidelity wireframes (Figures 3.4 and 3.5) as grey-box HTML and save them as PNG.

    backend/.venv/Scripts/python docs/defense-pack/wireframes.py
"""
import asyncio
import base64
import json
import subprocess
import tempfile
import urllib.request
from pathlib import Path

import websockets

HERE = Path(__file__).resolve().parent
OUT = HERE / "screenshots"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
PORT = 9335

STYLE = """
* { box-sizing: border-box; }
body { margin: 0; padding: 24px; background: #fff; font: 14px Arial, sans-serif; color: #333; }
.row { display: flex; gap: 28px; align-items: flex-start; }
.frame { border: 2px solid #555; border-radius: 10px; background: #fafafa; padding: 12px; }
.title { font-weight: bold; text-align: center; margin: 8px 0 0; font-size: 13px; }
.box { border: 1.5px solid #888; background: #e6e6e6; border-radius: 6px; padding: 8px; margin: 6px 0;
       display: flex; align-items: center; justify-content: center; text-align: center; color: #444; }
.line { height: 9px; background: #c9c9c9; border-radius: 4px; margin: 6px 0; }
.btn { border: 2px solid #444; background: #d0d0d0; border-radius: 6px; padding: 10px; text-align: center;
       font-weight: bold; margin: 8px 0; }
.x { position: relative; background: #f0f0f0; border: 1.5px dashed #777; }
.grid { display: grid; gap: 8px; }
.note { font-size: 12px; color: #555; margin-top: 4px; }
.arrow { align-self: center; font-size: 30px; color: #666; }
"""

INSTRUCTOR = """
<div class=row>
 <div>
  <div class=frame style="width:560px;height:400px">
   <div class=box style="height:38px;justify-content:space-between"><span>Logo · Attendo</span><span>Dashboard | Archived | Settings | Avatar</span></div>
   <div style="display:flex;justify-content:space-between;align-items:center"><div style="width:220px"><div class=line></div><div class=line style="width:60%"></div></div><div class=btn style="width:130px">+ Create class</div></div>
   <div class=grid style="grid-template-columns:1fr 1fr 1fr">
    <div class=box style="height:110px">Class card<br>name · section<br>schedule · room<br>⋮ menu</div>
    <div class=box style="height:110px">Class card</div><div class=box style="height:110px">Class card</div>
    <div class=box style="height:110px">Class card</div><div class=box style="height:110px">Class card</div>
    <div class="box x" style="height:110px">Empty state /<br>loading skeleton</div>
   </div>
  </div>
  <p class=title>(a) Instructor dashboard</p>
 </div>
 <div>
  <div class=frame style="width:560px;height:400px">
   <div class=box style="height:38px">Top navigation</div>
   <div class=box style="height:62px">Class banner: name · section · schedule · room</div>
   <div class=row style="gap:10px">
    <div style="flex:1">
     <div class=box style="height:58px">Invitation link + code<br>[Copy] [New code]</div>
     <div class=btn>Start attendance</div>
     <div class=box style="height:96px">Enrolled students list<br>(name · student no.)</div>
    </div>
    <div class="box x" style="width:220px;height:220px;flex-direction:column">QR CODE<br>(large, rotates every 30 s)<br><br>Countdown 0:24<br>[End attendance]</div>
   </div>
  </div>
  <p class=title>(b) Class details with attendance QR display</p>
 </div>
</div>
"""

def phone(label, inner):
    return f"""<div><div class=frame style="width:230px;height:430px">{inner}</div><p class=title>{label}</p></div>"""

STUDENT = '<div class=row>' + '<span class=arrow>→</span>'.join([
    phone("(a) Sign in / Create account", """
      <div class=box style="height:32px">Logo · Attendo Student</div><div class=line style="width:70%"></div>
      <div class=box style="height:30px">Email</div><div class=box style="height:30px">Password</div>
      <div class=btn>Sign in</div><div class=box style="height:30px">Sign in with Google</div>
      <div class=line style="width:80%;margin:14px auto"></div>
      <div class=note>Create account: name, student no. (24-00001), course, section, year level, email, password — all errors shown together</div>"""),
    phone("(b) Classes and join", """
      <div class=box style="height:32px;justify-content:space-between"><span>Attendo</span><span>Classes · Profile</span></div>
      <div class=box style="height:76px;flex-direction:column">Join a class<br>[ code or link ] [Find class]<br>preview → [Join this class]</div>
      <div class=box style="height:56px">Class card</div><div class=box style="height:56px">Class card</div><div class=box style="height:56px">Class card</div>"""),
    phone("(c) Class page", """
      <div class=box style="height:32px">← Classes</div>
      <div class=box style="height:62px">Class banner<br>schedule · instructor</div>
      <div class=btn style="padding:14px">Scan attendance QR code</div>
      <div class=grid style="grid-template-columns:1fr 1fr 1fr"><div class=box style="height:44px">Present</div><div class=box style="height:44px">Absent</div><div class=box style="height:44px">Rate</div></div>
      <div class=box style="height:84px">Attendance history<br>date · status</div><div class=note>[Leave class]</div>"""),
    phone("(d) Scan and result", """
      <div class=box style="height:32px">← Class</div>
      <div class="box x" style="height:210px;flex-direction:column">Camera view<br>[ target frame ]</div>
      <div class=box style="height:58px;border:2px solid #444">“Attendance recorded: Present”</div>
      <div class=note>Errors in plain language: expired code, not enrolled, already recorded</div>"""),
]) + '</div>'

JOBS = [("Fig3.4_wireframe_instructor.png", INSTRUCTOR), ("Fig3.5_wireframe_student.png", STUDENT)]


async def send(ws, counter, method, **params):
    counter[0] += 1
    await ws.send(json.dumps({"id": counter[0], "method": method, "params": params}))
    while True:
        message = json.loads(await ws.recv())
        if message.get("id") == counter[0]:
            return message.get("result", {})


async def main():
    OUT.mkdir(exist_ok=True)
    chrome = subprocess.Popen([CHROME, "--headless=new", f"--remote-debugging-port={PORT}",
                               f"--user-data-dir={tempfile.mkdtemp()}", "about:blank"])
    try:
        for _ in range(50):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/version")
                break
            except OSError:
                await asyncio.sleep(0.2)
        for name, body in JOBS:
            html = Path(tempfile.mkdtemp()) / "w.html"
            html.write_text(f"<!doctype html><meta charset=utf-8><style>{STYLE}</style><body><div id=w style='display:inline-block'>{body}</div>", encoding="utf-8")
            request = urllib.request.Request(f"http://127.0.0.1:{PORT}/json/new?about:blank", method="PUT")
            target = json.loads(urllib.request.urlopen(request).read())
            async with websockets.connect(target["webSocketDebuggerUrl"], max_size=80_000_000) as ws:
                counter = [0]
                await send(ws, counter, "Emulation.setDeviceMetricsOverride", width=1400, height=900,
                           deviceScaleFactor=2, mobile=False)
                await send(ws, counter, "Page.navigate", url=html.as_uri())
                await asyncio.sleep(1)
                box = (await send(ws, counter, "Runtime.evaluate", returnByValue=True, expression=
                       "(()=>{const r=document.getElementById('w').getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()"))["result"]["value"]
                shot = await send(ws, counter, "Page.captureScreenshot", format="png", captureBeyondViewport=True,
                                  clip={"x": box[0], "y": box[1], "width": box[2], "height": box[3], "scale": 1})
                (OUT / name).write_bytes(base64.b64decode(shot["data"]))
                print("saved", name)
    finally:
        chrome.terminate()


asyncio.run(main())
