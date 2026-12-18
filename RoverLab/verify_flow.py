from playwright.sync_api import sync_playwright
from pathlib import Path
import sys,json
n=int(sys.argv[1]) if len(sys.argv)>1 else 3
out=Path('../output/playwright')
with sync_playwright() as p:
 b=p.chromium.launch(channel="chrome")
 q=b.new_page(offline=True)
 errors=[]
 q.on("pageerror",lambda e:errors.append(str(e)))
 q.on("console",lambda m:errors.append(m.text[:150]) if m.type=='error' else None)
 q.set_default_timeout(9000)
 q.goto(Path('../RoverLab.html').resolve().as_uri())
 q.wait_for_selector('body:not([inert])')
 click=q.click
 for w,h in [(1920,1080),(1440,900),(1366,768)]:
  q.set_viewport_size(dict(width=w,height=h));q.wait_for_timeout(350)
  print(w,q.evaluate("document.body.scrollWidth"),errors)
  q.screenshot(path=out/f's{n}-{w}.png')
 for name in ['top','free','eye','orbit']:click('[data-view='+name+']')
 click('#home')
 assert q.is_visible('#flow [data-tab=models][aria-current=step]') and q.is_visible('#trackFile')
 if n>=2:
  click('[data-tab=work]');click('#newRover')
  q.wait_for_timeout(400)
  for i in [2,4,6]:
   q.locator('#shelf button').nth(i-1).click()
   if i==2:click('#mirrorPart')
  click('#copyPart');click('#rotatePart');click('#backEdit');q.wait_for_timeout(300);click('#forwardEdit');q.wait_for_timeout(300)
  q.screenshot(path=out/f'assembly{n}.png')
  with q.expect_download() as dl:click('#rig')
  dl.value.save_as(out/'test.rlrig')
  q.set_input_files('#file',out/'test.rlrig');q.wait_for_timeout(450)
  print('instances',q.locator('#tree button').count(),errors)
  click('[data-tab=models]');click('[data-preset="0"]');q.wait_for_selector('#race')
 q.set_input_files('#file',dict(name='bad.rlscene',mimeType='application/zip',buffer=b'bad'))
 q.wait_for_selector('#errorFile');click('#cancelScene')
 q.set_input_files('#file','../docs/sprint.rlscene')
 click('#acceptScene');q.wait_for_selector('#work')
 click('#step');q.wait_for_timeout(600);click('#reset')
 q.select_option('#rate',label="4×");click('#play')
 q.wait_for_function("document.querySelector('#outcome').textContent.includes('完赛')",timeout=30000)
 print('finish',q.inner_text('#score'),errors)
 click('#replay');click('#live')
 if n>=3:
  click('[data-tab=software]')
  q.fill('#source','require missing');click('#compile');assert '缺少接口 missing' in q.inner_text('#diagnostic')
  click('#builtin');click('#compile');print(q.inner_text('#diagnostic'))
  click('[data-tab=race]');q.locator('#tune input[type=number]').nth(2).fill('0.65')
  click('#rerun');q.wait_for_function("document.querySelector('#outcome').textContent.includes('完赛')",timeout=25000)
  click('[data-tab=results]');q.wait_for_function("document.querySelector('#decision').textContent==='通过'");print(q.inner_text('#ab'))
  for key in ['testReport','save','csv','report']:
   with q.expect_download() as dl:click('#'+key)
   dl.value.save_as(out/dl.value.suggested_filename)
  q.set_input_files('#file',out/'RoverLab.rlproj');q.wait_for_timeout(650)
  print('reloaded',q.inner_text('#diagnostic'),errors)
 assert not errors,errors
 b.close()
