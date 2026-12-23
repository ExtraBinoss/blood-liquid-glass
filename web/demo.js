import {GlassRenderer} from './renderer.js';
import {loadBloodGlass} from './wasm.js';
import {Spring,morphBounds} from './motion.js';
const $=q=>document.querySelector(q), stage=$('#stage'),canvas=$('#glass'), reduced=matchMedia('(prefers-reduced-motion: reduce)');
const scene=document.createElement('canvas'),ctx=scene.getContext('2d',{alpha:false});
let renderer,wasm,theme=0,tone=0,preset="Optical",wasmTone=0,page=0,playing=false,seconds=18,speed=1;
let dirty=true,frame=0,last=0,nowSeconds=0,backdropDirty=true;
const wallpapers=['./coast.png','./dusk.png'].map(src=>{const img=new Image();img.onload=()=>{backdropDirty=true;wake();};img.src=src;return img;});
const springs=new Map();
const popup=new Spring(0,.27,.76);
let popupOpen=false,anchor=$('#settings');
const sliderState=new Map([$('#seek'),$('#strength')].map(el=>[el,{w:new Spring(21),h:new Spring(19),lift:new Spring(0),down:false,hot:false,lastX:0,stretch:0}]));
function resize(){const dpr=Math.min(devicePixelRatio||1,2),w=Math.max(1,Math.round(stage.clientWidth*dpr)),h=Math.max(1,Math.round(stage.clientHeight*dpr));
 if(scene.width!==w||scene.height!==h){scene.width=w;scene.height=h;renderer?.resize(w,h);backdropDirty=true;} }
function drawScene(){
 const w=scene.width,h=scene.height;ctx.setTransform(1,0,0,1,0,0);
 const img=wallpapers[theme];
 if(img?.complete&&img.naturalWidth){const scale=Math.max(w/img.naturalWidth,h/img.naturalHeight);ctx.drawImage(img,(w-img.naturalWidth*scale)/2,(h-img.naturalHeight*scale)/2,img.naturalWidth*scale,img.naturalHeight*scale);}
 else{
  // Original macOS-inspired abstract wallpaper, not a copied system asset.
  ctx.fillStyle=theme===2?'#102b57':'#20104c';ctx.fillRect(0,0,w,h);ctx.save();ctx.scale(w/1000,h/650);
  const colors=theme===2?['#2165ca','#4acee4','#99f9b9','#fdce7c']:['#35118c','#be54f3','#ff7a91','#ffc46c'];
  function ribbon(coords,c1,c2){let g=ctx.createLinearGradient(10,20,900,650);g.addColorStop(0,c1);g.addColorStop(1,c2);ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(coords[0],coords[1]);for(let i=2;i<coords.length;i+=6)ctx.bezierCurveTo(...coords.slice(i,i+6));ctx.closePath();ctx.fill();}
  ribbon([-110,110,210,-140,825,-50,1100,100,1000,250,450,135,190,360,0,490,-140,340,-110,110],colors[0],colors[1]);
  ribbon([-150,460,80,120,670,530,1150,-40,1300,300,650,570,360,670,160,770,-200,790,-150,460],colors[1],colors[2]);
  ribbon([-180,780,180,360,730,745,1170,210,1400,600,1020,760,800,860,400,980,-80,900,-180,780],colors[0],colors[3]);
  const glow=ctx.createRadialGradient(700,150,20,700,150,500);glow.addColorStop(0,'#ffffff2c');glow.addColorStop(1,'#ffffff00');ctx.fillStyle=glow;ctx.fillRect(0,0,1000,650);
  ctx.restore();
 }
 const gradient=ctx.createLinearGradient(0,0,0,h);gradient.addColorStop(0,'#05041015');gradient.addColorStop(.55,'#05041000');gradient.addColorStop(1,'#08061245');ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
 renderer?.setBackdrop(scene);backdropDirty=false;
}
function pixels(rect){
 const s=stage.getBoundingClientRect(),sx=scene.width/s.width,sy=scene.height/s.height;
 return {x:(rect.left-s.left)*sx,y:scene.height-(rect.bottom-s.top)*sy,w:rect.width*sx,h:rect.height*sy,sx,sy};
}
function railFor(el,rect){
 const state=sliderState.get(el),r=pixels(el.getBoundingClientRect()),left=r.x+9*r.sx,right=r.x+r.w-9*r.sx,cy=r.y+r.h/2,t=(+el.value-+el.min)/(+el.max-+el.min);
 return {rail:[left,right,cy,r.sy],thumb:[left+(right-left)*t,state.w.x*r.sx,state.h.x*r.sy,1],lift:state.lift.x*r.sy};
}
function morphRect(el,rect){
 if(el.id!=='popover')return rect;
 return morphBounds(anchor.getBoundingClientRect(),rect,popup.x);
}
function draw(){
 if(!renderer?.begin())return;
 // Parent lenses render before descendants, nested surfaces sample the previously composed parent.
 for(const el of stage.querySelectorAll('[data-glass]')){
  if(el.closest('[hidden]'))continue;
  const pop=el.closest('#popover');
  if(pop&&el!==pop&&popup.x<.90)continue;
  let rect=el.getBoundingClientRect(),p=pixels(morphRect(el,rect));
  if(!p.w||!p.h)continue;
  const hover=springs.get(el)?.x||0, base=(+$('#strength').value/100)*.70+.30, opacity=(pop?Math.max(0,Math.min(1,popup.x)):1)*base;
  let corner=(+el.dataset.corner||24)*p.sy;
  const optics=preset==='Polished'?{refraction:1.55,blur:.35}:preset==='Soft'?{refraction:.48,blur:2.1}:{refraction:1,blur:1};
  const style={...p,corner,opacity,tone,...optics,button:Math.max(0,hover)*.34};
  if(el.classList.contains('primary')||el.classList.contains('active')&&tone===2)style.button=Math.max(style.button,.48);
  const range=el.querySelector(':scope > .slider-wrap input,:scope > label input');
  if(range)Object.assign(style,railFor(range,p));
  renderer.lens(style);
 }
}
function wake(){dirty=true;if(!frame)frame=requestAnimationFrame(tick);}
function tick(t){
 frame=0;let dt=last?Math.min((t-last)/1000,.05):1/60;last=t;let active=false;
 resize();if(backdropDirty)drawScene();
 for(const s of springs.values())active=s.step(dt,reduced.matches)||active;
 for(const [el,s] of sliderState){s.stretch*=Math.max(0,1-14*dt);s.w.target=s.down?38+s.stretch:s.hot?29:21;s.h.target=s.down?24-.23*s.stretch:s.hot?23:19;s.lift.target=s.down?5:0;active=s.w.step(dt,reduced.matches)||active;active=s.h.step(dt,reduced.matches)||active;active=s.lift.step(dt,reduced.matches)||active;}
 active=popup.step(dt,reduced.matches)||active;
 const pop=$('#popover');
 if(!popupOpen&&popup.x===0)pop.hidden=true;
 if(!pop.hidden){pop.style.setProperty('--content-opacity',Math.max(0,(popup.x-.72)/.28));}
 if(playing){seconds=(seconds+dt*speed)%60;$('#seek').value=String(seconds);updateTime();active=true;}
 if(dirty||active){draw();dirty=false;}
 if(active){frame=requestAnimationFrame(tick);}else last=0;
}
function openPopup(open,trigger=anchor){
 popupOpen=open;anchor=trigger;popup.target=open?1:0;
 if(open)$('#popover').hidden=false;
 $('#settings').setAttribute('aria-expanded',String(open&&trigger.id==='settings'));
 $('#choice').setAttribute('aria-expanded',String(open&&trigger.id==='choice'));
 wake();
}
function updateTime(){const s=Math.floor(seconds);$('#time').textContent='00:'+String(s).padStart(2,'0')+' / 01:00';}
for(const el of stage.querySelectorAll('button[data-glass]')){
 const s=new Spring(0);springs.set(el,s);
 for(const [ev,target] of [['pointerenter',1],['pointerleave',0],['pointerdown',-.8],['pointerup',1],['focus',1],['blur',0]])el.addEventListener(ev,()=>{s.target=target;wake();});
}
for(const [el,s] of sliderState){
 el.addEventListener('pointerenter',()=>{s.hot=true;wake();});el.addEventListener('pointerleave',()=>{s.hot=false;wake();});
 el.addEventListener('pointerdown',e=>{s.down=true;s.lastX=e.clientX;wake();});
 el.addEventListener('pointermove',e=>{if(s.down){s.stretch=Math.min(13,Math.abs(e.clientX-s.lastX)*.8);s.lastX=e.clientX;wake();}});
 el.addEventListener('input',wake);
}
window.addEventListener('pointerup',()=>{for(const s of sliderState.values())s.down=false;wake();});
window.addEventListener('pointercancel',()=>{for(const s of sliderState.values())s.down=false;wake();});
$('#settings').onclick=()=>openPopup(!popupOpen,$('#settings'));$('#choice').onclick=()=>openPopup(!popupOpen,$('#choice'));$('#close').onclick=()=>openPopup(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape')openPopup(false);});stage.addEventListener('click',e=>{if(popupOpen&&!e.target.closest('#popover,#settings,#choice'))openPopup(false);});
for(const el of stage.querySelectorAll('[data-option]'))el.onclick=()=>{preset=el.dataset.option;$('#surface-value').textContent=preset+' ⌄';openPopup(false);};
for(const el of stage.querySelectorAll('[data-tone]'))el.onclick=()=>{tone=+el.dataset.tone;for(const x of stage.querySelectorAll('[data-tone]'))x.classList.toggle('active',x===el);wasmTone=tone;renderWasm();wake();};
$('#strength').oninput=()=>{$('#strength-label').textContent=$('#strength').value+'%';wake();};
$('#seek').oninput=()=>{seconds=+$('#seek').value;updateTime();wake();};
$('#play').onclick=()=>{playing=!playing;$('#play').textContent=playing?'Ⅱ':'▶';$('#play').setAttribute('aria-label',playing?'Pause':'Play');wake();};
$('#prev').onclick=()=>{seconds=Math.max(0,seconds-5);$('#seek').value=seconds;updateTime();wake();};$('#next').onclick=()=>{seconds=Math.min(60,seconds+5);$('#seek').value=seconds;updateTime();wake();};
$('#speed').onclick=()=>{speed=speed===2?.5:speed===.5?1:2;$('#speed').textContent=speed+'×';wake();};
$('#star').onclick=()=>{$('#star').textContent=$('#star').textContent==='☆'?'★':'☆';wake();};
function changePage(delta){page=(page+delta+3)%3;theme=page;$('#page').textContent=String(page+1).padStart(2,'0')+' / 03';backdropDirty=true;wake();}
$('#back-page').onclick=()=>changePage(-1);$('#next-page').onclick=()=>changePage(1);$('#theme').onclick=()=>changePage(1);
const cap=$('#wasm-demo'),capctx=cap.getContext('2d');
function renderWasm(){
 if(!wasm)return;const w=cap.width,h=cap.height;const bg=document.createElement('canvas');bg.width=w;bg.height=h;const c=bg.getContext('2d');const g=c.createLinearGradient(0,0,w,h);['#1857de','#f46f9c','#ffbe65','#883ae7'].forEach((v,i)=>g.addColorStop(i/3,v));c.fillStyle=g;c.fillRect(0,0,w,h);
 c.fillStyle='#fffd';for(let i=0;i<w;i+=28)c.fillRect(i,0,3,h);
 const start=performance.now(),data=wasm.render(c.getImageData(0,0,w,h).data,w,h,wasmTone);capctx.putImageData(new ImageData(data,w,h),0,0);$('#wasm-status').textContent=(performance.now()-start).toFixed(2)+' ms · Blood WASM';cap.dataset.ready='true';
}
$('#wasm-tone').onclick=()=>{wasmTone=(wasmTone+1)%3;renderWasm();};
try {renderer=new GlassRenderer(canvas);stage.classList.add('gpu-ready');$('#status').textContent='WebGL2 · Glimpse shader';stage.dataset.gpu='ready';}
catch(e){$('#status').textContent='GPU unavailable';stage.dataset.gpu='error';console.error(e);}
loadBloodGlass().then(x=>{wasm=x;renderWasm();}).catch(e=>{$('#wasm-status').textContent='WASM unavailable';console.error(e);});
new ResizeObserver(wake).observe(stage);document.addEventListener('visibilitychange',wake);wake();
