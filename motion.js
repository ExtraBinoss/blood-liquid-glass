// Analytic underdamped spring ported from Glimpse gtk/spring.h.
/// A caller owns allocation, frame invalidation and reduced-motion preference.
export class Spring {
  constructor(x=0,response=.20,damping=.68){this.x=x;this.v=0;this.target=x;this.response=response;this.damping=damping;}
  step(dt, reducedMotion=false) {
    if(reducedMotion){this.x=this.target;this.v=0;return false;}
    const o=2*Math.PI/this.response,d=this.damping*o,f=o*Math.sqrt(1-this.damping**2),delta=this.x-this.target,envelope=Math.exp(-d*dt),c=Math.cos(f*dt),s=Math.sin(f*dt),b=(this.v+d*delta)/f,position=envelope*(delta*c+b*s);
    this.v=envelope*f*(b*c-delta*s)-d*position;this.x=this.target+position;
    if(Math.abs(position)>.0005||Math.abs(this.v)>.01)return true;
    this.x=this.target;this.v=0;return false;
  }
}

/// The same horizontal-first panel shape interpolation as Glimpse gpu/panel.h.
export function morphBounds(source,target,progress) {
 const t=Math.max(0,Math.min(1.025,progress)),u=t+.32*t*(1-t);
 const left=source.left+(target.left-source.left)*u,top=source.top+(target.top-source.top)*t;
 const width=source.width+(target.width-source.width)*u,height=source.height+(target.height-source.height)*t;
 return {left,top,width,height,bottom:top+height,right:left+width};
}
