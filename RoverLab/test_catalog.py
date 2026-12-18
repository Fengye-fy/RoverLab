"""Run from RoverLab. Chrome reads the single file and retrieves the actual HTTPS catalog."""
import json, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
root=Path(__file__).resolve().parent
with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
    b=pw.chromium.launch(channel='chrome')
    ctx=b.new_context(viewport={'width':1440,'height':940})
    p=ctx.new_page()
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m:print(m.text[:250]) if m.type=='error' else None)
    req=[]
    p.on('request',lambda r:req.append(r.url) if r.url.startswith('https:') else None)
    p.set_default_timeout(7000)
    p.goto((root.parent/'RoverLab.html').as_uri())
    def click(s):p.locator(s).click()
    def entry(t):p.locator('.libentry').filter(has_text=t).first.click()
    click('#partsOpen')
    expect(p.locator('#libPart')).to_have_value('94')
    click('#cloudTab')
    click('#refresh')
    expect(p.locator('#libNotice')).to_contain_text('发现 30')
    assert len(req)==1 and req[0].endswith('index.json')
    entry('窄束')
    assert len(req)==1
    p.get_by_text('下载参数包',exact=False).first.click()
    expect(p.locator('#libNotice')).to_contain_text('校验通过')
    assert len(req)==2 and 'tof-narrow' in req[-1]
    expect(p.locator('#libPart')).to_have_value('96')
    p.locator('#partsDialog').screenshot(path='Library.png')
    click('#useProfile')
    expect(p.locator('#m4')).to_have_text('> 2')
    click('#partsOpen')
    entry('Camera Module 3 广角')
    click('#useProfile')
    expect(p.locator('#pfov')).to_have_value('67')
    click('[data-tab=models]')
    with p.expect_download() as d:click('#legacySave')
    proj=Path(tmp)/'snapshot.json'
    d.value.save_as(proj)
    data=json.loads(proj.read_text())
    assert data['vehicle']['hardware']['range']['params']['maxM']==2
    assert data['vehicle']['bindings']['94']=='camera'
    ctx.set_offline(True)
    p.reload()
    click('#partsOpen')
    entry('窄束')
    expect(p.locator('#targetConfig')).to_be_visible()
    p.get_by_text('移除本地缓存').click()
    click('#libClose')
    click('#open')
    with p.expect_file_chooser() as fc:click('#dropZone')
    fc.value.set_files(proj)
    expect(p.locator('#m4')).to_have_text('> 2')
    expect(p.locator('#pfov')).to_have_value('67')
    assert len(req)==2
    ctx.set_offline(False)
    p.route('**/items/**',lambda route:route.fulfill(status=200,body='{}',headers={'Access-Control-Allow-Origin':'*'}))
    click('#partsOpen')
    click('#cloudTab')
    click('#refresh')
    expect(p.locator('#libNotice')).to_contain_text('发现 30')
    entry('窄束')
    p.get_by_text('下载参数包',exact=False).first.click()
    expect(p.locator('#libNotice')).to_contain_text('不匹配')
    assert not errors,errors
    print('Remote index, lazy download, model binding, offline cache, saved snapshot and corrupt-package rejection passed')
    b.close()
