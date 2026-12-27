"""Desktop Firefox smoke test. All extra permissions and UI automation live in a temporary copy."""
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import Request, urlopen
import uuid


class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.end_headers()
        self.wfile.write(b'<h1>Example</h1><textarea>private value</textarea><div style="height:1800px"></div><h2>Details</h2><div style="height:1200px"></div>')


def free_port():
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        return listener.getsockname()[1]


def install(port, addon):
    deadline = time.monotonic() + 20
    while True:
        try:
            channel = socket.create_connection(("127.0.0.1", port), 12)
            break
        except OSError:
            if time.monotonic() > deadline:
                raise
            time.sleep(0.1)
    with channel, channel.makefile("rb") as stream:
        def receive():
            header = b""
            while (byte := stream.read(1)) != b":":
                if not byte.isdigit() or len(header)>8:
                    raise RuntimeError("Invalid Marionette frame")
                header += byte
            return json.loads(stream.read(int(header)))

        receive()
        for seq, (cmd, args) in enumerate([
            ("WebDriver:NewSession", {"capabilities": {}}),
            ("Addon:Install", {"path": str(addon), "temporary": True}),
        ]):
            frame = json.dumps([0, seq, cmd, args]).encode()
            channel.sendall(str(len(frame)).encode() + b":" + frame)
            response = receive()
            if response[2]:
                raise RuntimeError(response[2])


def stop(child):
    child.terminate()
    try:
        child.wait(timeout=6)
    except subprocess.TimeoutExpired:
        child.kill()
        child.wait()


def run(root, fixture):
    port = free_port()
    key = str(uuid.uuid4())
    profile = root / "profile"
    profile.mkdir()
    marionette = free_port()
    (profile / "user.js").write_text(f'user_pref("marionette.port",{marionette});')
    addon = root / "addon"
    shutil.copytree("apps/extension/.output/firefox-mv3", addon)
    for name in ["manifest.json", "background.js"]:
        path = addon / name
        contents = path.read_text().replace("127.0.0.1:8787", f"127.0.0.1:{port}")
        if name == "manifest.json":
            manifest = json.loads(contents)
            manifest["host_permissions"] = ["http://127.0.0.1/*"]
            contents = json.dumps(manifest)
        else:
            contents += '\nbrowser.tabs.create({url:browser.runtime.getURL("popup.html")});'
        path.write_text(contents)
    with (addon / "popup.html").open("a") as html:
        html.write('<script src="smoke.js"></script>')
    (addon / "smoke.js").write_text("""
    setTimeout(async()=>{
      const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
      const el=id=>document.getElementById(id);
      const fixtureTab=await browser.tabs.create({url:"http://127.0.0.1:PORT/"});
      await wait(600);
      el("current").click();
      for(let i=0;i<40;i++){
        const tab=await browser.tabs.get(fixtureTab.id);
        if(tab.groupId>=0 && (await browser.tabGroups.get(tab.groupId)).title==="Nodus · Boxed") break;
        if(i===39) throw new Error("Missing Nodus group");
        await wait(100);
      }
      el("toggle").click();
      for(let i=0;i<200 && document.querySelector("aside").hidden;i++)await wait(100);
      el("preview").click();
      for(let i=0;i<50 && el("share").hidden;i++)await wait(100);
      const code=document.querySelector("pre").textContent.slice(12,20);
      el("share").click();
      for(let i=0;i<50 && el("setup").hidden;i++)await wait(100);
      el("code").value=code;
      el("enable").click();
      await browser.tabs.create({url:"about:blank"});
    },600);
    """.replace("PORT", str(fixture.server_port)))

    def call(name, **args):
        payload = json.dumps({"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":name,"arguments":args}})
        req = Request(f"http://127.0.0.1:{port}/mcp", payload.encode(), headers={
            "Accept":"application/json, text/event-stream", "Content-Type":"application/json", "Authorization":"Bearer "+key})
        with urlopen(req, timeout=15) as res:
            result = json.load(res)["result"]
            assert not result.get("isError"), result
            return result["content"][0]["text"]

    server = subprocess.Popen(["node","apps/server/src/index.ts"], env=dict(os.environ, PORT=str(port), NODUS_MCP_TOKEN=key, NODUS_ALLOW_ACTIONS="1"))
    try:
        browser = subprocess.Popen(["firefox","--headless","-no-remote","-profile",str(profile),"--marionette"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            install(marionette, addon)
            for _ in range(100):
                if call("browser_status") == "boxed":
                    break
                time.sleep(.15)
            else:
                raise RuntimeError("Firefox did not connect and box the fixture")
            first = call("browser_snapshot")
            assert "private value" not in first and "Example" in first
            for _ in range(50):
                if call("box_status")=="running":
                    break
                time.sleep(.1)
            else:
                raise RuntimeError("Background consent not active")
            time.sleep(.3)
            if os.environ.get("NODUS_STUDY") == "1":
                # Local HTTP MCP -> relay -> background Firefox tab, no model.
                samples = {"browser_snapshot": [], "browser_jump": [], "browser_scroll": []}

                def measure(tool, **args):
                    start = time.perf_counter()
                    result = call(tool, **args)
                    samples[tool].append((time.perf_counter() - start) * 1000)
                    return result

                for _ in range(20):
                    top = measure("browser_snapshot")
                    assert "[s2 h2] Details" in top
                    measure("browser_jump", snapshotId=top.splitlines()[0].split()[1], ref="s2")
                    bottom = measure("browser_snapshot")
                    assert "Example" not in bottom and "Details" in bottom
                    measure("browser_scroll", snapshotId=bottom.splitlines()[0].split()[1], pixels=-2000)
                for tool, values in samples.items():
                    values.sort()
                    print(tool, len(values), "p50/p95 ms", round(values[len(values)//2-1],1),
                          round(values[len(values)*95//100-1],1))
            text = call("browser_snapshot")
            assert "[s2 h2] Details" in text
            call("browser_jump",snapshotId=text.splitlines()[0].split()[1],ref="s2")
            after = call("browser_snapshot")
            assert "Details" in after and "Example" not in after
            print("Firefox snapshot, background grant and section jump passed")
        finally:
            stop(browser)
    finally:
        stop(server)


with tempfile.TemporaryDirectory() as tmp, ThreadingHTTPServer(("127.0.0.1",0),Fixture) as fixture:
    threading.Thread(target=fixture.serve_forever,daemon=True).start()
    try:
        run(Path(tmp),fixture)
    finally:
        fixture.shutdown()
