from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome')
 page=b.new_page(viewport=dict(width=1400,height=940),offline=True)
 page.on('pageerror',lambda e:print('ERROR',e))
 page.goto(Path('../RoverLab.html').resolve().as_uri())
 page.locator('#rate').select_option('4×')
 page.locator('#play').click()
 try:page.get_by_text('▶　重跑',exact=True).wait_for(timeout=140000)
 finally:
  print(page.locator('#log').inner_text(),page.locator('#progress').inner_text(),page.locator('#state').inner_text())
  with page.expect_download() as d:page.locator('#csv').click()
  d.value.save_as('examples/run.csv')
 log=page.locator('#log').inner_text()
 assert log.count('红牌连续确认')==2 and log.count('黄牌连续确认')==2 and log.count('绿牌连续确认')==2
 assert '障碍等待' in log and '到达终点' in log
 b.close()
