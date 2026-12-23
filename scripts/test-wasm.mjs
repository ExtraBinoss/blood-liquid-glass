#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, open, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [wasmFlag] = process.argv.slice(2);
assert(process.argv.length <= 3 && (!wasmFlag || wasmFlag === '--wasm-only'),
  'Usage: node scripts/test-wasm.mjs [--wasm-only]');
const wasm = await WebAssembly.compile(
  await readFile(new URL('../web/liquid-glass.wasm', import.meta.url)),
);
assert.deepEqual(WebAssembly.Module.imports(wasm), [], 'Standalone WASM imports');
const e = (await WebAssembly.instantiate(wasm, {})).exports;
e.__wasm_call_ctors?.();

function render(fixture) {
  const { w, h, accent, backdrop, len } = fixture;
  const dst = e.blood_alloc(len, 16) >>> 0;
  let src = 0;
  assert(dst !== 0, 'WASM output allocation');
  try {
    if (backdrop.length) {
      src = e.blood_alloc(backdrop.length, 16) >>> 0;
      assert(src !== 0, 'WASM backdrop allocation');
    }
    const before = new Uint8Array(e.memory.buffer);
    if (src) before.set(backdrop, src);
    before.fill(123, dst, dst + len);
    const ok = e.glass_render(dst, len, src, backdrop.length, BigInt(w), BigInt(h), accent);
    const after = new Uint8Array(e.memory.buffer);
    if (src) assert(Buffer.from(after.subarray(src, src + backdrop.length)).equals(backdrop),
      'Renderer changed a read-only backdrop');
    return { ok, pixels: Buffer.from(after.subarray(dst, dst + len)) };
  } finally {
    if (src) e.blood_free(src, backdrop.length);
    e.blood_free(dst, len);
  }
}

// Fixed xorshift sequence; this is just a reproducible high-contrast color fixture.
let seed = 0x137bae5;
function bytes(n) {
  const pixels = Buffer.alloc(n);
  for (let i = 0; i < n; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    pixels[i] = seed & 255;
  }
  return pixels;
}

const cases = [];
for (const [w, h, inputLength, outputLength, valid] of [
  [2, 2, 16, 16, true],
  [33, 33, 33 * 33 * 4, 33 * 33 * 4, true],
  [80, 36, 80 * 36 * 4, 80 * 36 * 4, true],
  [360, 62, 360 * 62 * 4, 360 * 62 * 4, true],
  [512, 300, 512 * 300 * 4, 512 * 300 * 4, true],
  [4, 7, 4 * 7 * 4, 4 * 7 * 4, false], // narrower than a capsule
  [80, 36, 20, 80 * 36 * 4, true], // short backdrop uses overlay path
  [80, 36, 0, 80 * 36 * 4, true], // absent backdrop, same overlay
]) {
  for (const accent of [0, 1, 2]) {
    const fixture = { w, h, accent, backdrop: bytes(inputLength), len: outputLength };
    const first = render(fixture);
    const second = render(fixture);
    const label = `${w}×${h}, backdrop ${inputLength}, accent ${accent}`;
    assert.equal(first.ok, Number(valid), label);
    assert.deepEqual(second, first, `Nondeterministic output for ${label}`);
    if (valid) {
      const px = first.pixels;
      assert(px.some((value, i) => i % 4 === 3 && value > 0),
        `No nontransparent pixel for ${label}`);
      for (let i = 0; i < px.length; i += 4) {
        if (Math.max(px[i], px[i + 1], px[i + 2]) > px[i + 3]) {
          throw new Error(`Not premultiplied at pixel ${i / 4} for ${label}`);
        }
      }
    } else {
      assert(first.pixels.every(value => value === 123), 'Invalid render wrote to output');
    }
    cases.push({ fixture, first, label });
  }
}
for (const accent of [0, 1, 2]) {
  const short = cases.find(({fixture: f}) => f.accent === accent && f.backdrop.length === 20);
  const none = cases.find(({fixture: f}) => f.accent === accent && f.backdrop.length === 0);
  assert.deepEqual(short.first, none.first, 'A short backdrop should be treated as absent');
}

if (!wasmFlag) {
  // Standard-library ctypes, no native test dependencies or fixture files.
  const runner = String.raw`
import base64, ctypes as C, json, sys

lib = C.CDLL(sys.argv[1])
buf = C.POINTER(C.c_uint8)
lib.glass_render.argtypes = [buf, C.c_size_t, buf, C.c_size_t, C.c_uint64, C.c_uint64, C.c_int32]
lib.glass_render.restype = C.c_int32
lib.blood_thread_enter()
try:
    result = []
    for w, h, accent, length, encoded in json.load(sys.stdin):
        data = base64.b64decode(encoded)
        src = (C.c_uint8 * len(data)).from_buffer_copy(data) if data else None
        dst = (C.c_uint8 * length).from_buffer_copy(bytes([123]) * length)
        ok = lib.glass_render(dst, length, src, len(data), w, h, accent)
        if lib.blood_last_trap_code():
            raise RuntimeError(f"Native render trapped for {w}x{h}, tone {accent}")
        result.append([ok, base64.b64encode(dst).decode('ascii')])
    json.dump(result, sys.stdout)
finally:
    lib.blood_thread_leave()
`;
  const nativePath = fileURLToPath(new URL('../build/libliquid-glass.so', import.meta.url));
  // Real file descriptors also work where the desktop sandbox restricts IPC sockets.
  const temp = await mkdtemp(join(tmpdir(), 'glass-parity-'));
  let native;
  try {
    const inputPath = join(temp, 'input.json');
    const outputPath = join(temp, 'output.json');
    await writeFile(inputPath, JSON.stringify(cases.map(({ fixture: f }) =>
      [f.w, f.h, f.accent, f.len, f.backdrop.toString('base64')])));
    const input = await open(inputPath, 'r');
    try {
      const output = await open(outputPath, 'w');
      try {
        const result = spawnSync('python3', ['-c', runner, nativePath], {
          stdio: [input.fd, output.fd, 'inherit'],
          timeout: 15_000,
        });
        if (result.error) throw result.error;
        assert.equal(result.status, 0, 'Native parity helper failed');
      } finally {
        await output.close();
      }
    } finally {
      await input.close();
    }
    native = JSON.parse(await readFile(outputPath, 'utf8'));
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
  assert.equal(native.length, cases.length);
  cases.forEach(({ first, label }, i) => {
    const [ok, encoded] = native[i];
    assert.equal(ok, first.ok, `Native status mismatch for ${label}`);
    assert(Buffer.from(encoded, 'base64').equals(first.pixels),
      `Native/WASM pixels differ for ${label}`);
  });
}

const n = cases.reduce((total, { first }) => total + first.pixels.length, 0);
console.log(`WASM: ${cases.length} deterministic cases, ${n} bytes${wasmFlag ? '' : ', byte-identical to native'}.`);
