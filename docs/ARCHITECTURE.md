# Architecture and rationale

## Purpose
Enable a coding agent to produce a lightweight, realistic browser game, modify any visual asset, inspect the result in a live browser and refine it without a heavyweight engine. Preserve ordinary source files and open formats. No dependency on one AI vendor or commercial model generator.

| Decision | Rationale and constraints |
|---|---|
| Vanilla TypeScript + Vite | Simple dependency graph; fast file feedback and static build |
| Three.js WebGPU + TSL | One renderer, interoperable node materials and compute; inspect actual backend |
| GT-VBAO (`three-gtvbao`) | Visibility-bitmask AO with depth-aware upsample and denoiser on high/ultra; SSAO fallback retained |
| Fixed game state and visual child | A model update cannot reset gameplay or physics |
| GLB/glTF and editable generation scripts | Standard delivery, UV/PBR/animation metadata; source reproducibility |
| Browser visual feedback | Screenshots, input tests, structured scene metrics and errors are complementary |
| Three.js DevTools MCP, Playwright MCP and gameLab | General cross-agent access, no mandatory vendor-specific editor |
| Blender (optional) | Useful specialized DCC authoring when topology, UVs or rigging require it |
| Docker + bind mounts | Isolated Linux browser/toolchain and fast local changes; match browser version |
| Host browser GPU | Native presentation and device benchmark independent of container diagnostics |
| Optional Rapier | Lazy-loaded WASM rigid bodies when CPU-authoritative gameplay physics is needed |
| Optional `three-avbd` | Lazy-loaded WebGPU AVBD solver for jointed chains, ropes, breakable welds and many-body rigid dynamics; complements Rapier |
| GitHub template | Canonical versioned project, selective upstream upgrades rather than replacing existing games |
| Static deployment | Ship only build output; no Docker, AI or MCP required to play. Vite uses relative asset paths; `.github/workflows/pages.yml` publishes `dist` to GitHub Pages as a build artifact |

## Runtime boundaries

`src/main.ts` owns application bootstrap, input, game tick and render loop. `src/visual.ts` loads and replaces the player visual. `src/render/post.ts` builds the r188 `RenderPipeline` stack with `three-gtvbao` (default on high/ultra) and SSAO fallback. `src/sheets.ts` demonstrates GPU heightfield waves and a simpler membrane. `src/simulation/cloth.ts` uses XYZ position/velocity buffers, springs, pinned vertices and wind; no self-collision or arbitrary collision. `src/simulation/rigid.ts` is optional CPU/WASM rigid-body simulation loaded with a dynamic import (`?physics`). `src/simulation/avbd.ts` is optional GPU AVBD rigid-body and joint simulation loaded with a dynamic import (`?avbd`), drawn straight from solver buffers via `BodyMesh` with on-demand readback only. `src/debug/scene.ts` contains dev-only inspect and bounded preview actions. Keep new components in modules with explicit create, update and disposal lifecycles. Introduce core asset registry, worlds, physics components and effect managers only as the game actually needs them.

## Data flow
AI changes source or asset script → Vite file watcher → dependency HMR → load replacement → swap visual child → inspect live frame/state → tests → static build. Material uniforms and camera can be previewed but the approved values belong in source. Source/shader edits outside explicit accepted boundaries may reload; preserve gameplay where practical. Do not imply HMR is a universal state transfer mechanism.

## Dev architecture
The Docker conventions are inspired by [hi-time-live's E2E Dockerfile](https://github.com/gtsteffaniak/hi-time-live/blob/main/_docker/Dockerfile.playwright-e2e) and [fixture-managed server](https://github.com/gtsteffaniak/hi-time-live/blob/main/tests/e2e/playwright.config.ts). Reuse the image, keep source and tests mounted read-only for the test job, run a disposable Vite instance on an ephemeral port, keep the art job writable. The Playwright test browser uses a software adapter for deterministic diagnostics and can lack native canvas presentation. Host browser is the authority for on-screen appearance and benchmarking.
