/** Browser bridge for the original Glimpse capsule renderer, no DOM dependency. */
export async function loadBloodGlass(url=new URL('./liquid-glass.wasm',import.meta.url)) {
  const response=await fetch(url);if(!response.ok)throw Error('WASM fetch '+response.status);
  const bytes=await response.arrayBuffer();
  const {instance}=await WebAssembly.instantiate(bytes,{});
  const e=instance.exports;e.__wasm_call_ctors?.();
  let src=0,dst=0,capacity=0;
  function reserve(n) {
    if(n===capacity)return;
    if(src)e.blood_free(src,capacity);if(dst)e.blood_free(dst,capacity);src=dst=0;capacity=0;
    src=e.blood_alloc(n,16)>>>0;dst=e.blood_alloc(n,16)>>>0;
    if(!src||!dst){if(src)e.blood_free(src,n);if(dst)e.blood_free(dst,n);src=dst=0;throw Error('WASM allocation failed');}
    capacity=n;
  }
  return {
    byteLength:bytes.byteLength,
    render(rgba,w,h,accent=0) {
      if(!Number.isInteger(w)||!Number.isInteger(h)||h<2||h>512||w<h||w>4096)throw RangeError('Invalid capsule size');
      const n=w*h*4;if(rgba&&rgba.length!==n)throw RangeError('Invalid backdrop size');
      reserve(n);
      // Re-create memory view after allocation as the memory can grow.
      let mem=new Uint8Array(e.memory.buffer);
      if(rgba)for(let i=0;i<n;i+=4){mem[src+i]=rgba[i+2];mem[src+i+1]=rgba[i+1];mem[src+i+2]=rgba[i];mem[src+i+3]=rgba[i+3];}
      if(e.glass_render(dst,n,rgba?src:0,rgba?n:0,BigInt(w),BigInt(h),accent)!==1)throw Error('Blood renderer refused input');
      mem=new Uint8Array(e.memory.buffer);
      const straight=new Uint8ClampedArray(n);
      for(let i=0;i<n;i+=4) {const a=mem[dst+i+3];const factor=a?255/a:0;straight[i]=mem[dst+i+2]*factor;straight[i+1]=mem[dst+i+1]*factor;straight[i+2]=mem[dst+i]*factor;straight[i+3]=a;}
      return straight;
    },
    dispose(){if(src)e.blood_free(src,capacity);if(dst)e.blood_free(dst,capacity);src=dst=capacity=0;}
  };
}
