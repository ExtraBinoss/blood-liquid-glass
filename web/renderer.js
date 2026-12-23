import { vertex, fragment } from './shaders.js';

const SCREEN = `#version 300 es
precision highp float;
uniform sampler2D image;
uniform vec2 size;
out vec4 color;
void main(){color=texture(image,gl_FragCoord.xy/size);}`;
export class GlassRenderer {
  constructor(canvas) {
    this.canvas=canvas;
    const gl=canvas.getContext('webgl2',{alpha:true, premultipliedAlpha:false, antialias:false, depth:false, stencil:false, preserveDrawingBuffer:false});
    if(!gl) throw Error('WebGL2 unavailable');
    this.gl=gl;
    this.screen=this.program(SCREEN);
    this.material=this.program(fragment);
    this.vao=gl.createVertexArray(); gl.bindVertexArray(this.vao);
    this.backdrop=this.texture(); this.patch=this.texture();
    this.patchWidth=0; this.patchHeight=0; this.ready=false;
  }
  program(fragmentSource) {
    const gl=this.gl, p=gl.createProgram();
    for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragmentSource]]) {
      const s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(p,s); gl.deleteShader(s);
    }
    gl.linkProgram(p); if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const u={}; for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){const info=gl.getActiveUniform(p,i);u[info.name]=gl.getUniformLocation(p,info.name);}
    return {p,u};
  }
  texture() {
    const gl=this.gl,t=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    return t;
  }
  resize(w,h) {
    if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;this.ready=false;}
    this.gl.viewport(0,0,w,h);
  }
  setBackdrop(source) {
    const gl=this.gl;gl.bindTexture(gl.TEXTURE_2D,this.backdrop);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);this.ready=true;
  }
  begin() {
    if(!this.ready)return false;
    const gl=this.gl,{width:w,height:h}=this.canvas,p=this.screen;
    gl.disable(gl.SCISSOR_TEST);gl.disable(gl.BLEND);gl.useProgram(p.p);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.backdrop);
    gl.uniform1i(p.u.image,0);gl.uniform2f(p.u.size,w,h);gl.drawArrays(gl.TRIANGLES,0,3);
    return true;
  }
  /** Device-pixel bounds in bottom-left framebuffer space. Each lens samples its existing backdrop. */
  lens({x,y,w,h,corner=Math.min(w,h)/2,opacity=1,button=0,buttonBase=0,railValue=0,rail=[0,0,0,0],thumb=[0,0,0,1],lift=0,detail=1,tone=0,refraction=1,blur=1}) {
    const gl=this.gl,W=this.canvas.width,H=this.canvas.height;
    if(w<2||h<2||opacity<=0)return;
    const left=Math.max(0,Math.floor(x)),bottom=Math.max(0,Math.floor(y));
    const width=Math.min(W,Math.ceil(x+w))-left,height=Math.min(H,Math.ceil(y+h))-bottom;
    if(width<1||height<1)return;
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.patch);
    if(width>this.patchWidth||height>this.patchHeight){
      this.patchWidth=Math.max(this.patchWidth,width);this.patchHeight=Math.max(this.patchHeight,height);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,this.patchWidth,this.patchHeight,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    }
    gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,left,bottom,width,height);
    const {p,u}=this.material;gl.useProgram(p);
    gl.uniform1i(u.backdrop,0);gl.uniform4f(u.bounds,x,y,w,h);gl.uniform4f(u.region,left,bottom,width,height);
    gl.uniform1i(u.materialTone,tone);gl.uniform1f(u.refractionScale,refraction);gl.uniform1f(u.blurScale,blur);gl.uniform1f(u.corner,corner);gl.uniform1f(u.opacity,opacity);gl.uniform1f(u.button,button);gl.uniform1f(u.buttonBase,buttonBase);gl.uniform1f(u.railValue,railValue);gl.uniform1f(u.detail,detail);
    gl.uniform4fv(u.rail,rail);gl.uniform4fv(u.thumb,thumb);gl.uniform1f(u.lift,lift);
    gl.enable(gl.SCISSOR_TEST);gl.scissor(left,bottom,width,height);gl.drawArrays(gl.TRIANGLES,0,3);gl.disable(gl.SCISSOR_TEST);
  }
  dispose() {
    const g=this.gl;g.deleteTexture(this.backdrop);g.deleteTexture(this.patch);g.deleteProgram(this.screen.p);g.deleteProgram(this.material.p);g.deleteVertexArray(this.vao);
  }
}
