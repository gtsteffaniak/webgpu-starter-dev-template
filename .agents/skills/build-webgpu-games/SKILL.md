---
name: build-webgpu-games
description: Build, edit, optimize and playtest lightweight browser 3D games and interactive websites using Three.js WebGPU, TypeScript, Vite and TSL. Use for GLB/glTF model creation and editing, PBR textures, animation clips, hot swapping, shaders, water, cloth, physics and AI or MCP-assisted iteration, including individual asset tasks, Docker Compose toolchains, portable starters and Playwright E2E tests.
---

# Build WebGPU games

## Scope the edit

- Read the user's latest constraints, relevant AGENTS.md, project rules, package scripts, lockfile and current changes. Preserve unrelated work and project conventions. Translate the request into observable behavior, a visual target and a test. Keep durable user rules in the project's existing rule file when requested. Distinguish defaults from requirements.
- For an existing project, capture the baseline and patch the smallest relevant modules. Avoid replacing scaffolding or upgrading dependencies incidentally. For an asset alone, read [asset workflows](references/assets.md) and return the requested files without creating an unrelated game.
- For portable tooling, tests or new projects read [the starter runbook](../../../DEVELOPMENT.md). Prefer Docker Compose for a reproducible toolchain when available and a real-GPU browser attached through gpu mode for visual review (docs/GPU.md). Retain a native path. Check docker compose version and docker info before promising a container run. Distinguish a parsed config from a built image and a passed native test from a passed container test.
- For an existing project inventory its Dockerfiles, CI, test commands, package manager, asset loaders and custom Vite settings. Reuse its pinned base if compatible. Adapt mounts, test root, public files, aliases and startup to the actual app. Preserve the project's lockfile. Port only missing pieces. Use separate project names and loopback ports for concurrent games.
- New projects use the canonical repository https://github.com/gtsteffaniak/webgpu-starter-dev-template via GitHub template or a pinned checkout. Read AGENTS.md and docs/IMPLEMENTATION-PLAN.md. Copy only source and tracked files; never copy node_modules or build artifacts. For existing projects apply targeted changes.
- Keep app code, dependencies, tests and commands in the generated project. Keep the skill responsible for decisions and iterative work. If a shared template is adopted, version it and reference a pinned release, avoid editing two independent starter copies, and migrate existing games by targeted diffs.

Keep the lockfile. Run art only to generate or deliberately replace the demo pair. Adapt the sample into the requested game. Remove irrelevant demo systems, text and assets. Preserve a coherent objective, feedback, input, restart and appropriate touch controls. Serve through localhost or HTTPS. Keep production a static Vite dist unless requested otherwise.

## Choose systems

- Keep gameplay state in stable entities independent of meshes, materials, clips and GPU resources. Use one renderer and loop. Keep Three and its type declarations aligned. Use three/webgpu and three/tsl with node materials. Check the actual backend after initialization. Explain unavailable WebGPU visibly and keep strict WebGPU requirements unless the user wants a fallback.
- Read [simulation rules](references/simulation.md) for effects, physics, performance or GPU changes. Implement requested depth and label approximations. Keep optional libraries out of first load.
- Read [asset workflows](references/assets.md) for creation, import, animation, optimization and Vite replacement. Keep edits reproducible from source.
- Read [testing and MCP](references/iterate.md) for every interactive change. Use available browser tools or local Playwright. Keep automation development-only. Never require a specific AI provider.

## Iterate until verified

Reproduce at a known camera, viewport and tick. Modify one behavior or asset at a time. Rebuild, play, inspect pixels, console and state, compare with the target, correct regressions and repeat. Persist successful preview edits in project files. Repeat from a cold launch. Update tests for new behavior. Track persistent decisions and measured budgets with the project. Report changed files, how to run and control it, verified backend, actual tests and remaining limitations. Distinguish development-only behavior from what ships.

## Vanilla high-end art

- Author models, PBR textures, lighting, post and animation with vanilla Three.js r188 (three core, three/webgpu, three/tsl, three/addons) as described in [docs/VANILLA-AAA.md](../../../docs/VANILLA-AAA.md). Blender and Unreal Engine are not required. Use `npm run capture`, `npm run capture:sequence` and `npm run compare` for deterministic multi-angle review, and `npm run art:optimize` for meshopt compression.
- Blender MCP ([ahujasid/blender-mcp](https://github.com/ahujasid/blender-mcp)) is an optional integration, disabled by default; see `docs/mcp.blender.optional.json`. If used, export GLB from Blender and pass it through `art:optimize`. Do not add Blender to tests or CI.

## First-class graphics and physics libraries

- **GT-VBAO (`three-gtvbao`):** pinned MIT visibility-bitmask AO used by default on `high` and `ultra` in `src/render/post.ts` via `builtinAOContext`, with SSAO fallback selectable through `?ao=gtvbao|ssao|none` or `gameLab.aoMode()`. Keep `renderPassAfter` and `createPassthroughAoContext()` on the opaque pre-pass when editing the post stack.
- **`three-avbd`:** pinned MIT WebGPU AVBD physics solver (`src/simulation/avbd.ts`, `?avbd`) for GPU-simulated jointed chains, ropes, breakable welds and many-body rigid dynamics. Always load it via dynamic `import()` so it stays out of the default entry chunk, and use `world.read(subset)` on demand rather than every frame. See [simulation rules](references/simulation.md) for choosing Rapier vs `three-avbd` vs TSL compute.

## External example skills (reference only)

- Consult [scottstts/Threejs-Awesome-Graphics-Agent-Skills](https://github.com/scottstts/Threejs-Awesome-Graphics-Agent-Skills/tree/9cea4b6e810e08edff0d89968aa9a26b53f175da) at pinned commit `9cea4b6e810e08edff0d89968aa9a26b53f175da` online for WebGPU/TSL hygiene audits (`threejs-rendering-audit`), runtime profiling (`threejs-rendering-performance`), lighting/GI, procedural materials and example scenes.
- Do **not** clone, vendor or add it to `package.json`.
- **License note:** upstream declares `MIT AND GPL-3.0-only` because some example assets are GPL-3.0; never copy GPL-3.0 assets or code into this repository.
