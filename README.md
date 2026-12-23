# Blood Liquid Glass

Reusable optical UI materials extracted from **[Glimpse](https://github.com/ExtraBinoss/Glimpse)** at `021c0a3`: one pure Blood lens, the original GTK/OpenGL adapters and an interactive browser gallery. Standalone local repository; Glimpse is not modified.

## Try it

Run from the root (the local compiler from Glimpse is used by default):

```sh
scripts/build
scripts/serve
# http://127.0.0.1:8765/
scripts/native-run
```

The demo includes glass buttons, transport, track-centred elastic slider thumbs, segmented choices, nested surfaces, pager, expanding popovers and reduced-motion support. Switch the backdrop using the top-right button. The coastal wallpaper is original generated demo art; the Dusk wallpaper and its source come from Glimpse.

### Architecture

| Path | Role |
|---|---|
| `pkg/liquid-glass` | Unchanged Glimpse pure Blood `liquid.glass.render`, with lens tests and benchmarks. No dependencies or FFI. |
| `pkg/liquid-glass-abi` | Narrow exported ABI for native `.so` and WebAssembly; no browser-specific code. |
| `pkg/liquid-glass/gtk`, `gpu` | Glimpse GTK widgets, OpenGL shader, optical cap, track-centred slider and spring material adapters. |
| `web/renderer.js` | Reusable WebGL2 renderer with per-lens framebuffer sampling. Shader generated from the original C GLSL, with optional tone/refraction/blur uniforms for the web gallery. |
| `web/wasm.js` | Buffer bridge for the actual Blood WASM optical lens (BGRA premultiplied → Canvas RGBA). |
| `web/motion.js` | Reusable analytic spring and horizontal-first popover morph from GTK motion. |
| `web/demo.js` | Interactive showcase using accessible native HTML controls over the GPU-rendered lenses. |
| `native/gallery.c` | GTK/OpenGL native showcase, shares the original widgets; native CPU optically rendered lens demonstrates the shared Blood ABI. |

The full gallery uses the original GPU optics through WebGL2, while its dedicated WASM lens uses the same Blood rendering function as the native CPU library. No claim that GTK itself runs in the browser or GPU and CPU materials match pixel-for-pixel; the CPU native/WASM outputs are tested to be identical.

### Build prerequisites

Pinned Blood source revision: `blood.rev`. By default `scripts/blood` uses Glimpse's existing sibling `../toolchain/glimpse-blood-dev` and standard library store; alternatively set `BLOOD_BIN` and `BLOOD_STD_STORE` to a matching compiler/store. Clang and GTK4/libepoxy development packages on Linux for native. A WebAssembly linker (LLVM lld / `wasm-ld`); the build auto-detects Rust's installed wasm-ld if available, or you can set `BLOOD_WASM_LD`. Python for shader generation and local server, Node for ABI tests, optional Playwright and local Chromium for browser tests. No npm dependencies for the browser demo.

### Test

```sh
scripts/blood test --release
scripts/blood check
scripts/blood lint
node scripts/test-wasm.mjs
scripts/native-test
scripts/native-smoke       # isolated Mutter session with private runtime
python3 scripts/test-web.py  # run scripts/serve first; set CHROME_BIN if needed
```

### Application integration

Blood: `Dep { name: "liquid.glass" }` in a workspace or point an external dependency at this package. Call `liquid.glass.render(mut output, background, width, height, accent)` for a packed BGRA8 premultiplied capsule. Native C: use generated `build/liquid-glass.h` and `build/libliquid-glass.so`. Web: use `loadBloodGlass()` from `web/wasm.js`, or instantiate `GlassRenderer` with a canvas for GPU material passes. Each lens takes device-pixel bounds in framebuffer coordinates and samples the actual existing framebuffer.

This extraction retains Glimpse's project provenance. No additional license is asserted for the original code; confirm licensing with the author before publishing or redistributing.
