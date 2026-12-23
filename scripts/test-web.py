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
    page.add_init_script("""window.copyErrors=[]; window.thumbLifts=[]; const proto=WebGL2RenderingContext.prototype, copy=proto.copyTexSubImage2D, loc=proto.getUniformLocation, uni=proto.uniform1f, liftLocations=new WeakSet(); proto.getUniformLocation=function(program,name){const l=loc.call(this,program,name);if(l&&name==="lift")liftLocations.add(l);return l}; proto.uniform1f=function(location,value){if(location&&liftLocations.has(location))window.thumbLifts.push(value);return uni.call(this,location,value)}; proto.copyTexSubImage2D=function(...args){const result=copy.apply(this,args); const err=this.getError();if(err) window.copyErrors.push(err);return result};""")
    page.goto(url,wait_until='domcontentloaded',timeout=20000)
    page.wait_for_selector('#stage[data-gpu=ready]',timeout=10000)
    page.wait_for_selector('#wasm-demo[data-ready=true]',timeout=10000)
    page.wait_for_timeout(500)
    page.screenshot(path=str(ROOT/'build/web-preview.png'))
    # Both original optical paths must render with no GL error.
    assert page.evaluate('window.copyErrors')==[],page.evaluate('window.copyErrors.slice(0,20)')
    # Render a deterministic grey patch with the production shader to check
    # actual track pixels at exact min/max and continuous hover at zero.
    optics=page.evaluate("""async () => {
      const {GlassRenderer}=await import(new URL('renderer.js',document.baseURI));
      const canvas=document.createElement('canvas'), bg=document.createElement('canvas');
      const renderer=new GlassRenderer(canvas);renderer.resize(200,100);bg.width=200;bg.height=100;
      const ctx=bg.getContext('2d');ctx.fillStyle='#808080';ctx.fillRect(0,0,200,100);
      renderer.setBackdrop(bg);
      const read=(x,y)=>{const a=new Uint8Array(4);renderer.gl.readPixels(x,y,1,1,renderer.gl.RGBA,renderer.gl.UNSIGNED_BYTE,a);return Array.from(a)};
      const base={x:10,y:10,w:180,h:80,corner:12,opacity:1,rail:[40,160,50,1],thumb:[40,2,2,1]};
      const endpoints=[];
      for(const value of [0,1]){renderer.begin();renderer.lens({...base,railValue:value,thumb:[value?160:40,2,2,1]});endpoints.push([read(39,50),read(161,50)]);}
      const colors=[];
      for(const button of [0,.001]){renderer.begin();renderer.lens({...base,rail:[0,0,0,0],button});colors.push(read(100,50));}
      renderer.dispose();return {endpoints,colors};
    }""")
    # At both rounded ends, 0% should stay achromatic, 100% should be visibly red.
    for pixel in optics['endpoints'][0]:
        assert abs(pixel[0]-pixel[1])<30,optics
    for pixel in optics['endpoints'][1]:
        assert pixel[0]-pixel[1]>40,optics
    assert max(abs(a-b) for a,b in zip(*optics['colors']))<4,optics
    # A click followed by leaving the star must settle and preserve its toggle.
    page.get_by_role('button',name='Favorite').click()
    page.mouse.move(800,350)
    page.wait_for_timeout(300)
    assert page.get_by_role('button',name='Favorite').inner_text()=='★'
    page.get_by_role('button',name='Settings',exact=True).click()
    page.wait_for_timeout(600)
    assert page.locator('#popover').is_visible()
    assert page.get_by_role('button',name='Settings',exact=True).get_attribute('aria-expanded')=='true'
    page.screenshot(path=str(ROOT/'build/web-popover.png'))
    page.locator('#popover [data-option=Polished]').click()
    page.wait_for_timeout(600)
    assert 'Polished' in page.locator('#surface-value').inner_text()
    page.locator('#popover').wait_for(state='hidden',timeout=8000)
    page.locator('#seek').focus();page.keyboard.press('ArrowRight')
    page.wait_for_timeout(150)
    assert int(page.locator('#seek').input_value())==19
    slider=page.locator('#seek').bounding_box()
    x=slider['x']+slider['width']*19/60; y=slider['y']+slider['height']/2
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+18,y-12,steps=6);page.wait_for_timeout(250);page.mouse.up();page.wait_for_timeout(250)
    assert page.evaluate('window.thumbLifts.length>0 && window.thumbLifts.every(x=>x===0)')
    start=float(page.locator('#seek').input_value())
    page.get_by_role('button',name='Play',exact=True).click()
    page.wait_for_function('(initial)=>Number(document.querySelector("#seek").value)>initial',arg=start,timeout=8000)
    page.get_by_role('button',name='Pause',exact=True).click()
    assert float(page.locator('#seek').input_value())>start
    page.get_by_role('button',name='Next page').click()
    assert page.locator('#page').inner_text()=='02 / 03'
    page.wait_for_timeout(200)
    page.get_by_role('button',name='Change WASM tone').click()
    assert page.locator('#wasm-demo').get_attribute('data-ready')=='true'
    assert page.evaluate('window.copyErrors')==[],page.evaluate('window.copyErrors.slice(0,20)')
    assert not errors,errors
    print('WebGL2 shader + WASM lens + popover morph/choice + keyboard slider + playback + pager + tone: OK')
    browser.close()
