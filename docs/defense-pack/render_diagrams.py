"""Render every ```mermaid block in the manuscript sources to screenshots/Fig<N>_diagram.png.

Each block is paired with the first "Figure N." caption that follows it. Rendering uses a local
copy of mermaid.min.js (pass its path) in headless Chrome; nothing is fetched from the network.

    backend/.venv/Scripts/python docs/defense-pack/render_diagrams.py <path-to-mermaid.min.js>
"""
import asyncio
import base64
import json
import re
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

import websockets

HERE = Path(__file__).resolve().parent
OUT = HERE / "screenshots"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
PORT = 9334
SOURCES = ["04-preliminary-and-ch1-ch2.md", "04-ch3-system-design.md", "04-ch4-ch5-ch6.md"]


def diagrams():
    for name in SOURCES:
        text = (HERE / name).read_text(encoding="utf-8")
        for match in re.finditer(r"```mermaid\n(.*?)```", text, re.S):
            caption = re.search(r"^Figure (\d+\.\d+)\.", text[match.end():], re.M)
            if caption:
                yield caption.group(1), match.group(1)


async def send(ws, counter, method, **params):
    counter[0] += 1
    await ws.send(json.dumps({"id": counter[0], "method": method, "params": params}))
    while True:
        message = json.loads(await ws.recv())
        if message.get("id") == counter[0]:
            if "error" in message:
                raise RuntimeError(f"{method}: {message['error']}")
            return message.get("result", {})


async def render(number, source, mermaid_js):
    html = Path(tempfile.mkdtemp()) / "diagram.html"
    html.write_text(
        "<!doctype html><meta charset=utf-8><body style='margin:0;background:#fff'>"
        f"<pre class=mermaid id=d>{source.replace('&', '&amp;').replace('<', '&lt;')}</pre>"
        f"<script src='{Path(mermaid_js).as_uri()}'></script>"
        "<script>mermaid.initialize({startOnLoad:false,theme:'neutral',fontFamily:'Times New Roman',"
        "flowchart:{htmlLabels:true}});mermaid.run({nodes:[d]}).then(()=>document.title='done')"
        ".catch(e=>document.title='error:'+e.message)</script>",
        encoding="utf-8",
    )
    request = urllib.request.Request(f"http://127.0.0.1:{PORT}/json/new?about:blank", method="PUT")
    target = json.loads(urllib.request.urlopen(request).read())
    async with websockets.connect(target["webSocketDebuggerUrl"], max_size=80_000_000) as ws:
        counter = [0]
        await send(ws, counter, "Emulation.setDeviceMetricsOverride", width=1400, height=1000,
                   deviceScaleFactor=2, mobile=False)
        await send(ws, counter, "Page.navigate", url=html.as_uri())
        title = ""
        for _ in range(60):
            await asyncio.sleep(0.25)
            title = (await send(ws, counter, "Runtime.evaluate", expression="document.title",
                                returnByValue=True))["result"].get("value", "")
            if title:
                break
        if title != "done":
            print(f"Figure {number}: {title or 'timeout'}")
            return
        box = (await send(ws, counter, "Runtime.evaluate", returnByValue=True, expression=
              "(()=>{const r=document.querySelector('#d svg').getBoundingClientRect();"
              "return [r.x,r.y,r.width,r.height]})()"))["result"]["value"]
        shot = await send(ws, counter, "Page.captureScreenshot", format="png", captureBeyondViewport=True,
                          clip={"x": box[0], "y": box[1], "width": box[2], "height": box[3], "scale": 1})
        path = OUT / f"Fig{number}_diagram.png"
        path.write_bytes(base64.b64decode(shot["data"]))
        print("saved", path.name)
    urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/close/{target['id']}")


async def main(mermaid_js):
    OUT.mkdir(exist_ok=True)
    chrome = subprocess.Popen([CHROME, "--headless=new", f"--remote-debugging-port={PORT}",
                               "--allow-file-access-from-files", f"--user-data-dir={tempfile.mkdtemp()}",
                               "about:blank"])
    try:
        for _ in range(50):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/version")
                break
            except OSError:
                await asyncio.sleep(0.2)
        for number, source in diagrams():
            await render(number, source, mermaid_js)
    finally:
        chrome.terminate()


asyncio.run(main(sys.argv[1]))
