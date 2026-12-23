import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [nativeBytes, wasmPath] = process.argv.slice(2);
if (!nativeBytes || !wasmPath) throw new Error("Usage: node tests/pixel-parity.mjs NATIVE_BYTES wasm");
const expected = await readFile(nativeBytes);
const module = await WebAssembly.compile(await readFile(wasmPath));
assert.deepEqual(WebAssembly.Module.imports(module), []);
const {exports:e} = await WebAssembly.instantiate(module);
e.__wasm_call_ctors?.();

const cases = [0,1,2].flatMap(a => [[160,44,a,1,1],[160,44,a,0,1]]);
cases.push([4,2,0,1,1],[42,42,2,2,1],[384,218,0,1,1],[80,36,0,1,0]);

let offset = 0;
for (const [w,h,accent,source,valid] of cases) {
    const n=w*h*4;
    const out=e.blood_alloc(n,16)>>>0;
    const input=source ? e.blood_alloc(n,16)>>>0 : 0;
    assert.ok(out && (!source || input));
    const dst=new Uint8Array(e.memory.buffer,out,n);
    dst.fill(0xa5);
    if (source) {
        const src=new Uint8Array(e.memory.buffer,input,n);
        for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
            const i=(y*w+x)*4;
            src[i]=13*x+7*y;
            src[i+1]=x^((y*29)&255);
            src[i+2]=((Math.floor(x/5)+Math.floor(y/3))%2)*255;
            src[i+3]=x+3*y;
        }
    }
    try {
        assert.equal(e.glass_render(out,valid?n:n-4,input,source===1?n:source===2?n-1:0,BigInt(w),BigInt(h),accent),valid);
        let diff=0, maximum=0;
        for (let i=0; i<n; i++) {
            const d=Math.abs(dst[i]-expected[offset+i]);
            if (d) diff++;
            maximum=Math.max(maximum,d);
            if (!valid) assert.equal(dst[i],0xa5);
        }
        assert.equal(diff,0,`native/WASM byte mismatch for ${[w,h,accent,source,valid]} (${diff} bytes, max delta ${maximum})`);
        if (valid) assert.ok(dst.some(x=>x!==0xa5));
        offset+=n;
    } finally {
        if (input) e.blood_free(input,n);
        e.blood_free(out,n);
    }
}
assert.equal(offset,expected.length);
console.log(`Native/WASM: ${cases.length} fixtures, ${offset.toLocaleString("en")} BGRA bytes identical; 0 WASM imports`);
