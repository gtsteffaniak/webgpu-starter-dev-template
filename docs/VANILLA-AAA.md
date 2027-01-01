# Vanilla Three.js AAA-style pipeline

This template authors higher-end models, materials, lighting, animation and review captures with **vanilla Three.js only**: `three`, `three/webgpu`, `three/tsl` and `three/addons`, plus two focused MIT WebGPU libraries (`three-gtvbao` and lazy-loaded `three-avbd`) and small Node build tools (`@gltf-transform/*`, `pngjs`) pinned in the lockfile. **Blender and Unreal Engine are not required and are not used** by the default pipeline, tests or CI. No paid or generative asset APIs are used. Three.js is pinned at `0.188.0` (r188).

## Commands

| Command | Purpose |
| --- | --- |
| `node art.mjs` | Regenerate buoy, gull, texture sets, KTX2 variants and meshopt-optimized GLBs |
| `npm run art:optimize -- in.glb --out out.glb` | meshopt compression via @gltf-transform (`--draco` is intentionally unsupported for encoding; runtime Draco decoding still works) |
| `npm run capture -- --out captures/run` | Deterministic review cameras (hero, hero-low, front, side, back, top, wide, turntable-0..7) to PNG + manifest |
| `npm run capture:sequence -- --out captures/seq` | Paused, deterministic frame sequence for animation review |
| `npm run compare -- a.png b.png --diff d.png` | Pixel difference and SSIM in Node |

## Modeling (tools/art/modeling.mjs)

Named primitives (box, rounded box, sphere, cylinder, capsule, torus, cone), lathe, extrude, tube, parametric surfaces, subdivision (TessellateModifier), displacement, mirror, radial arrays, merge-by-material, instancing and kitbash composition. Every object gets a semantic name. Export GLB in Node with `exportGLB` (FileReader polyfill) and embed generated maps with `embedMaps`. Three.js addons have no CSG; use lathe/extrude/boolean-like composition instead, or the optional Blender path below.

Demo assets: `src/art/buoy.glb` (lathed hull, fender, collar, bolts, cage, lamp, antenna, morph target `dent`, clips `float` and `dent-pulse`) and `src/art/gull.glb` (skinned rig, clips `fly`, `glide`, `idle`, morph `puff`).

## Materials and textures (tools/art/textures.mjs)

Tileable noise/fbm/worley, height-to-normal Sobel baking, ORM packing, PNG and uncompressed KTX2 output. Recipes: paintedMetal, brushedMetal, wovenFabric, rock, lampGlass. Runtime recipes live in `src/render/materials.ts`. `src/visual.ts` keeps authored GLB PBR maps instead of replacing them with paint.png.

## Lighting (src/render/lighting.ts)

- `SunLight` + `SunLightNode` (registered with `SunLight.registerNode`) with built-in cascaded shadow maps. SunLight suits large scenes; this small scene still looks acceptable.
- Hemisphere fill, procedural RoomEnvironment PMREM (intensity 0.45), flat background colour.
- `LightProbeGrid` (6x3x6 probes) baked on demand: `gameLab.bakeProbes(2)`, `gameLab.probes()`. Intensity is 0 until baked.
- `SkyMesh` (built on r188 `SkyNode`) is created but hidden: as a visible background or PMREM source it washed the scene out. A `SkyNode` background also rendered black in the software path, so the flat background stays.
- Experimental baked lightmaps: `gameLab.bakeLightmap()` uses `ProgressiveLightMapGPU`. It warns about a missing `uv1` and the result is faint; treat it as experimental.

## Post stack and GT-VBAO (src/render/post.ts)

r188 `RenderPipeline` (formerly PostProcessing). Quality via `?quality=low|medium|high|ultra` or `gameLab.quality(level)`; default medium. Override AO via `?ao=gtvbao|ssao|none` or `gameLab.aoMode(mode)`.

| Level | Features |
| --- | --- |
| low | no shadows, no post |
| medium | shadows, bloom, FXAA |
| high | + GT-VBAO (`three-gtvbao`, `No Temporal Low` preset with depth-aware upsample + denoiser) through `builtinAOContext`; SSAO fallback available |
| ultra | + opaque pre-pass + `reprojectedBeauty`, GT-VBAO, SSGI multi-bounce through `builtinIndirectDiffuseContext`, SSR through `builtinIndirectSpecularContext`, TAAU + FSR1, cascaded shadows |

GT-VBAO (`three-gtvbao@0.4.0`, MIT, verified on Three.js r188) runs off the opaque pre-pass (`prePass.transparent = false`, `createPassthroughAoContext()`, `renderPassAfter()`) and applies its denoised, depth-aware upsampled occlusion through `builtinAOContext`. Unlike r188's built-in GTAO (which produced dark streaks on the water), GT-VBAO renders cleanly on both `high` and `ultra`. Known issues on the software WebGPU path: SSR with `reflectNonMetals: true` drew orange streaks on the water, so it reflects metals only. Ultra needs several seconds before the first frames appear on software WebGPU. MSAA is off (`antialias: false`) because it conflicted with the post stack.

## GPU physics with three-avbd (src/simulation/avbd.ts)

`three-avbd@0.3.0` (MIT) is a first-class, lazy-loaded WebGPU physics solver (Augmented Vertex Block Descent) that shares `WebGPURenderer`'s GPU device and renders directly from solver buffers through `BodyMesh`. Enable the demo mooring chain with `?avbd` (it coexists with `?physics` Rapier and the TSL compute cloth flag).

### Choosing Rapier vs three-avbd vs TSL compute

| Need | Recommended backend | Module / flag | Notes |
| --- | --- | --- | --- |
| CPU-authoritative gameplay collisions, triggers, deterministic scoring | **Rapier** (`@dimforge/rapier3d-compat`) | `src/simulation/rigid.ts` (`?physics`) | Lazy-loaded WASM; instant synchronous CPU readback |
| GPU jointed chains, ropes, breakable welds, large piles, many-body rigid dynamics | **three-avbd** (`three-avbd`) | `src/simulation/avbd.ts` (`?avbd`) | Lazy-loaded WebGPU compute + `BodyMesh`; use `world.read(subset)` on demand only, never every frame |
| Lightweight custom vertex/grid effects (water heightfield, simple flag membrane) | **TSL compute** | `src/sheets.ts`, `src/simulation/cloth.ts` | Zero extra dependency; ping-pong storage buffers |

### Minimal `three-avbd` recipe

```ts
const { World, BodyMesh } = await import('three-avbd') // dynamic import keeps default bundle lean
const world = await World.create({ renderer, maxBodies: 64, dt: 1 / 60, iterations: 16 })
const anchor = world.addBox({ size: [0.24, 1.6, 0.24], position: [2.4, 0.55, 1.6], fixed: true })!
const link = world.addBox({ size: [0.3, 0.09, 0.09], position: [2.0, 1.2, 1.6], density: 4 })!
world.addJoint(anchor, link, { type: 'ball', anchorA: [0, 0.78, 0], anchorB: [0.15, 0, 0] })
scene.add(new BodyMesh(world, { bodies: 'box', material: new T.MeshStandardNodeMaterial() }))
// Each fixed tick: world.update(1 / 30). Only call await world.read([link]) on demand.
```

## Animation

`src/animation/state-machine.ts` crossfades clips. The gull uses a skinned rig and CCDIKSolver for head/neck look-at. `gameLab.gullState(name)` switches state; the automatic fly/glide alternation yields until the next phase.

## Performance

`src/perf/lod.ts`: LOD with r188 dithered transitions (`lod.transition = true`, `material.maskNode = lodDither()`), InstancedMesh and BatchedMesh helpers. Loaders support meshopt, Draco and KTX2. `gameLab.metrics().budget` reports draw call, triangle and texture budgets.

## Review loop

Use `gameLab.view(name)` and `gameLab.views()`, then capture and compare. Judge final appearance on a real GPU: by default attach to a real-GPU browser with gpu mode (`npm run gpu:check`, `npm run mcp:gpu`, `npm run mcp:three:gpu`; see [GPU.md](GPU.md)). `npm run capture` launches its own browser, which is software rendering when `SOFTWARE_GPU=1`. If only software rendering is available, use it, and state clearly that visual-quality or FPS judgements were made on software rendering.

## Optional Blender MCP (disabled by default)

The vanilla pipeline does not need Blender. If a project wants Blender for sculpting or complex retopology, copy the optional entry from [`docs/mcp.blender.optional.json`](mcp.blender.optional.json) ([ahujasid/blender-mcp](https://github.com/ahujasid/blender-mcp)) into a local MCP config. It is not in the default `.mcp.json`. Export GLB from Blender, then run `npm run art:optimize -- export.glb --out src/art/export.glb` and load it like the generated assets. Nothing in tests or CI depends on Blender.

## External example skills (reference only)

For focused Three.js graphics recipes, WebGPU/TSL hygiene checks and example scenes, consult [scottstts/Threejs-Awesome-Graphics-Agent-Skills](https://github.com/scottstts/Threejs-Awesome-Graphics-Agent-Skills/tree/9cea4b6e810e08edff0d89968aa9a26b53f175da) at pinned commit `9cea4b6e810e08edff0d89968aa9a26b53f175da`:

- **Useful for:** `threejs-rendering-audit` (WGSL `NaN`/bloom-flash guards, normal/material traps, pass-order hygiene), `threejs-rendering-performance` (WebGPU profiling, pass attribution), `threejs-lighting-and-gi`, `threejs-procedural-materials`, `threejs-spectral-ocean`, `threejs-volumetric-clouds` and the example gallery.
- **How to use:** read the relevant skill or example online at the pinned commit as reference when designing or auditing a scene. Do **not** clone, vendor or add it to `package.json`.
- **License note:** the repository declares `MIT AND GPL-3.0-only` because some example assets are GPL-3.0. **Do not copy GPL-3.0 assets or code into this repository.**
