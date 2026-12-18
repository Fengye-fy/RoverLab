from pathlib import Path
from playwright.sync_api import sync_playwright
import json,zipfile
out=Path('../output/playwright')
with sync_playwright() as pw:
 b=pw.chromium.launch(channel="chrome")
 p=b.new_page(offline=True,viewport=dict(width=1366,height=768))
 errors=[]
 p.on("pageerror",lambda e:(print(e.stack),errors.append(str(e))))
 p.on("console",lambda m:errors.append(m.text[:150]) if m.type=='error' else None)
 p.on('dialog',lambda d:d.accept())
 p.set_default_timeout(6000)
 p.goto(Path('../RoverLab.html').resolve().as_uri())
 click=p.click
 def tab(name):click('[data-tab='+name+']')
 def save(sel,path):
  with p.expect_download() as dl:click(sel)
  dl.value.save_as(out/path)
 def load(path):
  p.set_input_files('#file',path);p.wait_for_timeout(450)
 def fill(k,x):p.fill('#'+k,str(x))
 def pick(k,i):p.select_option('#'+k,index=i)
 steps={
  'models':{'models'},'work':{'work','bind'},'software':{'software'},
  'race':{'race','watch','tuning'},'results':{'summaryPanel'}
 }
 assert p.locator('[data-tab]').evaluate_all('els=>els.map(el=>el.dataset.tab)')==list(steps)
 for width,height in [(1920,1080),(1440,900),(1366,768)]:
  p.set_viewport_size(dict(width=width,height=height))
  for name,expected in steps.items():
   tab(name);p.wait_for_timeout(110)
   assert p.get_attribute('#flow [aria-current=step]','data-tab')==name
   visible=set(p.locator('#inspector .panel:visible').evaluate_all('els=>els.map(el=>el.id)'))
   assert visible==expected,(width,name,visible)
   assert p.evaluate("['body','header','.work','.panels','.transport','#rail'].every(k=>{const e=document.querySelector(k);return e.scrollWidth<=e.clientWidth+1})"),(width,name)
   assert p.evaluate("Math.abs(world.width-world.clientWidth*devicePixelRatio)<2"),(width,name)
 print('layout passed')
 click('#keys');click('#keys');click('#miniFold');click('#miniFold');click('#mini');click('[data-view=orbit]')
 click('#open');click('#openClose');tab('work');click('#partsOpen');click('#savedTab');click('#cloudTab');click('#libClose')
 tab('models')
 bad=json.loads(Path('../docs/sprint.json').read_text(encoding='utf8'))
 del bad['start'];bad.update(unit='m',limit=3,collision='guess')
 p.set_input_files('#file',dict(name='bad.json',mimeType='application/json',buffer=json.dumps(bad).encode()))
 save('#errorFile','errors.json')
 err=json.loads((out/'errors.json').read_text(encoding='utf8'))['errors']
 assert len(err)==4,err
 click('#cancelScene')
 load('../docs/sprint.json');click('#acceptScene')
 tab('work');click('#newRover');p.wait_for_timeout(400)
 click('#preset');p.wait_for_timeout(250)
 assert '齐全' in p.text_content('#workCheck'),p.text_content('#workCheck')
 save('#partsZip','hardware.zip');save('#exportAssembly','hardware.glb')
 p.select_option('#rate',label='4×');click('#play');p.wait_for_function("document.querySelector('#outcome').textContent.includes('完赛')",timeout=30000)
 print('stock build passed')
 tab('work');click('#newRover');p.wait_for_timeout(350)
 p.locator('#shelf button').first.drag_to(p.locator('#world'))
 assert p.locator('#tree button').count()==1
 for i in [2,3,6,4,5,7]:
  click('#shelf button:nth-of-type('+str(i)+')')
  if i in [2,3]:click('#mirrorPart')
 pick('fromPin',1);pick('toPin',8);click('#wire')
 assert p.locator('#wires button').count()==1
 click('#wire');assert '占用' in p.inner_text('#toast')
 pick('toPin',0);pick('fromPin',8);click('#wire');assert '协议' in p.inner_text('#toast')
 pick('toPin',6);click('#wire');assert '电压' in p.inner_text('#toast')
 click('#wires button');click('#storePart');save('#partPack','demo.rlpart')
 p.set_input_files('#visual',out/'demo.rlpart');p.wait_for_timeout(350)
 click('#cutPart');click('#arrayPart') if p.is_visible('#arrayPart') else None
 click('#tree button');p.keyboard.press('ArrowRight')
 click('#groupParts');click('#rotatePart');click('#arrayPart');click('#backEdit');p.wait_for_timeout(300)
 save('#rig','blocks.rlrig')
 print('drag wire rig passed',errors)
 click('#reset');tab('race');pick('policy',1);pick('collision',2);fill('limit',40);p.locator('#limit').press('Tab')
 p.select_option('#rate',label='4×')
 p.select_option('#rate',label='4×');click('#play');p.wait_for_function("document.querySelector('#outcome').textContent.includes('完赛')",timeout=17000)
 print('manual build passed')
 click('#events>summary');click('#log .jump');click('#live');click('#events>summary')
 tab('software');p.set_input_files('#scriptFile','examples/main.rover');p.wait_for_timeout(400)
 assert '已编译' in p.text_content('#diagnostic')
 tab('race')
 p.set_input_files('#paramFile',dict(name='params.csv',mimeType='text/csv',buffer=b'key,value\ncruise,0.58'))
 p.wait_for_timeout(350);click('#tune button');fill('query','cruise');fill('query','')
 pick('sweepKey',2);fill('lo',.45);fill('hi',.55);fill('inc',.1);click('#scan')
 p.wait_for_function("document.querySelector('#best').textContent.includes('最快')",timeout=30000)
 tab('results');print(p.inner_text('#best'))
 p.screenshot(path=out/'scan.png')
 save('#save','scan.rlproj')
 p.wait_for_timeout(500);p.reload();tab('models');click('#recover');p.wait_for_timeout(650)
 tab('results');assert '最快' in p.inner_text('#best')
 tab('race');p.locator('#versions').focus();pick('versions',1);click('#rollback')
 p.wait_for_timeout(400)
 print('automatic recovery passed',errors)
 assert not errors,errors
 b.close()
