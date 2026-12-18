from pathlib import Path
from playwright.sync_api import sync_playwright
import json
root=Path(__file__).resolve().parent
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='chrome')
    p=b.new_page(offline=True,viewport=dict(width=1366,height=768))
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m:errors.append(m.text[:160]) if m.type=='error' else None)
    p.goto((root.parent/'RoverLab.html').as_uri())
    p.wait_for_selector('body:not([inert])')
    p.set_input_files('#file',root.parent/'docs/sprint.rlscene')
    p.click('#acceptScene')
    p.click('#workshopOpen')
    def change(name,val):
        el=p.locator('#fields label').filter(has_text=name).locator('input')
        el.fill(str(val))
        el.press('Tab')
    p.click('#shelf button:nth-of-type(4)')
    change('水平 px',320)
    change('垂直 px',180)
    change('帧率 fps',30)
    p.click('#shelf button:nth-of-type(1)')
    change('主频 MHz',15)
    p.click('[data-tab=watch]')
    assert '320 × 180 · 15 fps' in p.inner_text('#cameraStatus')
    assert p.locator('#feed').evaluate('c=>[c.width,c.height]')==[320,180]
    p.select_option('#rate',label='4×')
    p.click('#play')
    p.wait_for_function("document.querySelector('#outcome').textContent.includes('完赛')",timeout=30000)
    p.click('[data-tab=results]')
    with p.expect_download() as dl:p.click('#testReport')
    report=json.loads(dl.value.path().read_bytes())
    hw=report['simulation']
    print(report['time'],hw)
    assert abs(hw['captures']-report['time']*15)<=1
    assert not errors,errors
    b.close()
