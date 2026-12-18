import sys, tempfile, subprocess, secrets, time
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root/'bridge'))
from build_local import build
with tempfile.TemporaryDirectory() as tmp:
    for f in ['line.c','vision.cpp','control.py']:
        args,info=build(root/'bridge/examples'/f,Path(tmp))
        print('compiled',info['name'])
    path=Path(tmp)/'driver.py'
    path.write_text('def control(:')
    token=secrets.token_hex(24)
    proc=subprocess.Popen([sys.executable,'-c','from build_local import *;asyncio.run(host(Path(sys.argv[1]),sys.argv[2],False))'.replace('from build_local','import sys;from build_local'),str(path),token],cwd=root/'bridge')
    try:
        with sync_playwright() as pw:
            b=pw.chromium.launch(channel='chrome')
            p=b.new_page()
            errors=[]
            p.on('pageerror',lambda e:(errors.append(str(e)),print(e)))
            p.set_default_timeout(10000)
            p.goto((root.parent/'RoverLab.html').as_uri()+'#build='+token)
            p.click('[data-tab=software]')
            p.click('#nativeBuild')
            p.get_by_text('driver.py:1:',exact=False).first.wait_for()
            path.write_text('# @require left right line\ndef control(s): return {"forward":0.3}')
            for _ in range(2):
                p.click('#nativeBuild')
                p.wait_for_function("document.querySelector('#buildLog').textContent.includes('20 Hz')")
                p.click('#step')
                p.wait_for_function("parseFloat(document.querySelector('#m1').textContent)>0")
                p.click('[data-tab=software]')
            assert not errors,errors
            print('syntax diagnostic, Python rebuild, bridge and wheel feedback passed')
            b.close()
    finally:
        proc.terminate()
        proc.wait()
