from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as pw:
 b=pw.chromium.launch(channel="chrome")
 p=b.new_page(offline=True,viewport=dict(width=1366,height=768))
 p.on("pageerror",lambda e:print('ERROR',e))
 p.on("console",lambda m:print("console",m.text[:120]) if m.type=='error' else None)
 p.goto(Path('../RoverLab.html').resolve().as_uri())
 for k in [0,4,1]:
  p.click("[data-tab=models]")
  p.click(f'[data-preset="{k}"]')
  p.wait_for_selector('#flow [data-tab=race][aria-current=step]')
  p.select_option('#rate',label='4×')
  p.click('#play')
  p.wait_for_function("['完赛','DNF'].includes(document.getElementById('outcome').textContent)",timeout=145000)
  print(k,p.inner_text('#outcome'),p.inner_text('#score'),p.inner_text('#checks'),p.inner_text('#contacts'),p.text_content('#log')[-120:])
  assert p.inner_text("#outcome")=="完赛" and "0 次" in p.inner_text("#contacts")
  p.screenshot(path=f'../output/playwright/preset{k}.png')
 b.close()
