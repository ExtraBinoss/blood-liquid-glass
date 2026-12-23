<div align="center">

# Blood Liquid Glass

**Refractive glass materials for native and web interfaces.**

A small optics engine written in [Blood](https://blood-lang.org/), extracted from [Glimpse](https://github.com/ExtraBinoss/Glimpse) and packaged with native GTK/OpenGL and browser/WebGL2 adapters.

[Play with the live demo](https://extrabinoss.github.io/blood-liquid-glass/) · [Get started](#get-started) · [Architecture](#architecture)

![Liquid Glass interactive gallery over a coastal wallpaper](docs/demo.png)

</div>

## Features

- Physically inspired edge refraction, chromatic dispersion, Fresnel reflections and soft glass tinting.
- Glass buttons, elastic track-centred sliders, segmented controls, pagers and animated morphing popovers.
- An analytic spring with velocity-preserving retargeting and reduced-motion support.
- A dependency-free Blood optical core with a C ABI, compiled to both a native library and a **7.1 KiB standalone WebAssembly module** (pinned compiler build).
- Native GTK/OpenGL and browser WebGL2 adapters with real backdrop sampling. No CSS blur pretending to be refraction.
- A zero-npm-dependency interactive demo with three backdrops.

## Get started

Install [Blood v0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19), Clang, LLVM's `wasm-ld`, Python 3, Node.js, and (for the native gallery) GTK4 and libepoxy development packages. The project was tested on Fedora 44 x86-64.

```sh
git clone https://github.com/ExtraBinoss/blood-liquid-glass.git
cd blood-liquid-glass
./scripts/build
./scripts/serve
```

Open **http://127.0.0.1:8765/**. No npm install is required. To run the native GTK showcase:

```sh
./scripts/native-run
```

If your Blood compiler is installed somewhere else, set `BLOOD_BIN` to its executable and, if necessary, `BLOOD_STD_STORE` to its matching standard library store. Existing Glimpse developers can use their pinned sibling toolchain automatically. The build supports `BLOOD_WASM_LD` as an explicit linker path and auto-detects either LLVM's `wasm-ld` or Rust's bundled wasm linker.

## Use the material

### Blood

Import the `liquid.glass` package (path `pkg/liquid-glass`) and render directly into a packed, premultiplied BGRA8 destination.

```blood
namespace example

pub fn glass() -> Vec<u8> {
    let output = Vec.zeroed_u8(160 * 36 * 4)
    liquid.glass.render(mut output, [], 160, 36, 0)
    output
}
```

Pass a matching opaque BGRA8 backdrop instead of the empty slice for refraction. Accents: `0` smoke, `1` ruby, `2` pearl. For capsules, dimensions must satisfy `2 ≤ h ≤ 512` and `h ≤ w ≤ 4096`.

### Web

The original Blood renderer is available as a small standalone WASM module. The browser bridge takes regular RGBA pixels and returns straight RGBA ready for Canvas2D.

```js
import { loadBloodGlass } from './wasm.js';

const glass = await loadBloodGlass();
const pixels = glass.render(backdropRGBA, width, height, 0);
ctx.putImageData(new ImageData(pixels, width, height), x, y);
glass.dispose();
```

For GPU-rendered surfaces, use `GlassRenderer` from `web/renderer.js`. It accepts device-pixel bounds in framebuffer coordinates and samples the actual existing framebuffer, including nested lenses. Reusable spring and popover geometry helpers live in `web/motion.js`.

### Native

Use the generated `build/liquid-glass.h` and `build/libliquid-glass.so` for direct C ABI integration. The GTK/OpenGL adapters in `pkg/liquid-glass/gtk` and `gpu` supply native interaction and rendering.

## Architecture

| Layer | Implementation |
| --- | --- |
| Optical core | `pkg/liquid-glass` — pure Blood, no dependencies or FFI |
| Native / WASM ABI | `pkg/liquid-glass-abi` — narrow exported Blood function |
| Native controls and renderer | GTK4, C and OpenGL/GLSL adapters extracted from Glimpse |
| Browser renderer | WebGL2/GLSL with reusable JavaScript host and motion utilities |
| Browser CPU renderer | The same Blood lens compiled to WASM |

The native and WebAssembly CPU renderers share the same Blood function. The full interactive web gallery uses the GPU material through WebGL2; its CPU comparison lens really runs in WebAssembly. This is intentionally a mixed-language library with a Blood optics core, not a pure-Blood implementation of GTK or WebGL.

## Validation

On Linux x86-64 with the pinned Blood compiler, eight Blood tests, 24 deterministic native/WASM parity cases (2,228,172 identical BGRA bytes), native GTK smoke tests and Playwright interaction tests passed. The official v0.0.19 release compiler also passed all eight Blood tests and built both targets.

```sh
./scripts/blood test --release
./scripts/blood check
./scripts/blood lint
node scripts/test-wasm.mjs
./scripts/native-test
./scripts/native-smoke        # headless Mutter session
python3 scripts/test-web.py  # server running; optional CHROME_BIN
```

## Credits

The optical source and native adapters originate in [Glimpse](https://github.com/ExtraBinoss/Glimpse/tree/021c0a3/pkg/liquid-glass). The coastal demo wallpaper is original generated artwork; the Dusk wallpaper and its Blood source were created for Glimpse. Neither is an Apple wallpaper.

The compiler revision used for the pinned build is recorded in [blood.rev](blood.rev). This repository retains the original project provenance; no separate reuse license is asserted yet.
