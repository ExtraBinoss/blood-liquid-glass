import os
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
url=os.environ.get('GLASS_URL','http://127.0.0.1:8765/')
chrome=os.environ.get('CHROME_BIN',str(Path.home()/'.cargo/bin/google-chrome'))
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=chrome,headless=True,args=['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1440,'height':1000})
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('console',lambda msg: errors.append(msg.text) if msg.type=='error' else None)
    page.add_init_script("""window.copyErrors=[]; const proto=WebGL2RenderingContext.prototype, copy=proto.copyTexSubImage2D; proto.copyTexSubImage2D=function(...args){const result=copy.apply(this,args); const err=this.getError();if(err) window.copyErrors.push(err);return result};""")
    page.goto(url,wait_until='domcontentloaded',timeout=20000)
    page.wait_for_selector('#stage[data-gpu=ready]',timeout=10000)
    page.wait_for_selector('#wasm-demo[data-ready=true]',timeout=10000)
    page.wait_for_timeout(500)
    page.screenshot(path=str(ROOT/'build/web-preview.png'))
    # Both original optical paths must render with no GL error.
    assert page.evaluate('window.copyErrors')==[],page.evaluate('window.copyErrors.slice(0,20)')
    page.get_by_role('button',name='Settings',exact=True).click()
    page.wait_for_timeout(600)
    assert page.locator('#popover').is_visible()
    assert page.get_by_role('button',name='Settings',exact=True).get_attribute('aria-expanded')=='true'
    page.screenshot(path=str(ROOT/'build/web-popover.png'))
    page.locator('#popover [data-option=Polished]').click()
    page.wait_for_timeout(600)
    assert 'Polished' in page.locator('#surface-value').inner_text()
    assert not page.locator('#popover').is_visible()
    page.locator('#seek').focus();page.keyboard.press('ArrowRight')
    page.wait_for_timeout(150)
    assert int(page.locator('#seek').input_value())==19
    page.get_by_role('button',name='Play',exact=True).click()
    page.wait_for_timeout(1300)
    page.get_by_role('button',name='Pause',exact=True).click()
    assert float(page.locator('#seek').input_value())>19
    page.get_by_role('button',name='Next page').click()
    assert page.locator('#page').inner_text()=='02 / 03'
    page.wait_for_timeout(200)
    page.get_by_role('button',name='Change WASM tone').click()
    assert page.locator('#wasm-demo').get_attribute('data-ready')=='true'
    assert page.evaluate('window.copyErrors')==[],page.evaluate('window.copyErrors.slice(0,20)')
    assert not errors,errors
    print('WebGL2 shader + WASM lens + popover morph/choice + keyboard slider + playback + pager + tone: OK')
    browser.close()
