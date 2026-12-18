from playwright.sync_api import sync_playwright
from pathlib import Path
Path('../output/playwright').mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome')
 page=b.new_page(viewport=dict(width=1400,height=940),offline=True)
 page.on('pageerror',lambda e:print('ERROR',e))
 page.on('console',lambda e:print(e.text[:220]) if e.type=='error' else None)
 page.goto(Path('../RoverLab.html').resolve().as_uri())
 page.wait_for_timeout(800)
 print(page.locator('body').inner_text()[:420])
 page.screenshot(path='../output/playwright/lab.png')
 page.locator('#step').click()
 print(page.locator('#log').inner_text())
 b.close()
