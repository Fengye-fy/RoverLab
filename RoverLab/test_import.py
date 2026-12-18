from pathlib import Path
from playwright.sync_api import sync_playwright
Path('../output/playwright').mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome')
 page=b.new_page(viewport=dict(width=1400,height=940),offline=True)
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(Path('../RoverLab.html').resolve().as_uri())
 def click(q):page.locator(q).click()
 def upload(q,path):
  if q=='#open':click(q);q='#dropZone'
  with page.expect_file_chooser() as fc:click(q)
  fc.value.set_files(path)
  page.wait_for_timeout(1500)
  print(page.locator('#toast').inner_text(),errors)
 def save(q,path):
  with page.expect_download() as d:click(q)
  d.value.save_as(path)
 save('#save','../output/playwright/Harbor.rlproj')
 click('[data-tab=models]')

 save('#exportCar','../output/playwright/vision.vehicle.json')
 upload('#carFile','hardware/LC4-Vision.step')
 assert 'LC4-Vision' in page.locator('#project').inner_text()
 print(page.locator('#part option').count())
 page.select_option('#part','4')
 page.select_option('#role','left')
 click('#assign')
 click('[data-tab=models]')
 upload('#trackFile','../docs/sprint.rlscene')
 click('#acceptScene')
 save('#save','../output/playwright/imported.rlproj')
 upload('#open','examples/Harbor.json')
 upload('#open','../output/playwright/imported.rlproj')
 assert '直线标定场' in page.locator('#sceneName').inner_text()
 click('#step')
 click('[data-tab=models]')
 upload('#carFile','examples/LC4-Vision.glb')
 assert page.locator('#part option').count()==102
 for i,role in [(5,'left'),(11,'right'),(94,'camera'),(96,'range'),(25,'line')]:
  page.select_option('#part',str(i))
  page.select_option('#role',role)
  click('#assign')
 click('#geometry')
 print('Guessed dimensions',page.locator('#pspan').input_value(),page.locator('#pradius').input_value())
 assert page.locator('#pspan').input_value()=='170'
 click('#apply')
 click('[data-tab=models]')
 upload('#carFile',str(next(Path('../cad').glob('STL*/*底盘*.STL'))))
 assert page.locator('#part option').count()==6
 click('[data-tab=models]')
 page.select_option('#vehicle','2')
 page.wait_for_timeout(250)
 assert 'LineCar' in page.locator('#project').inner_text()
 assert not errors,errors
 b.close()
