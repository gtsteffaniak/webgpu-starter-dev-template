# WebGPU starter dev template

A small original playable browser game and reusable AI-friendly development foundation. Vanilla TypeScript, Three.js WebGPU and TSL, Vite, GLB/glTF, GT-VBAO, optional Rapier and `three-avbd` GPU physics, Playwright and Docker. Runtime is a static website; no external service or game engine is required.

## Live demo

**[Play Tide Run in your browser](https://gtsteffaniak.github.io/webgpu-starter-dev-template/)** — no installation required.

- [Ultra quality](https://gtsteffaniak.github.io/webgpu-starter-dev-template/?quality=ultra)
- [Rapier and three-avbd physics together](https://gtsteffaniak.github.io/webgpu-starter-dev-template/?avbd&physics)
- [SSAO fallback](https://gtsteffaniak.github.io/webgpu-starter-dev-template/?ao=ssao)
- [Low quality](https://gtsteffaniak.github.io/webgpu-starter-dev-template/?quality=low) for slower devices
- [Rapier physics](https://gtsteffaniak.github.io/webgpu-starter-dev-template/?physics) · [three-avbd mooring chain](https://gtsteffaniak.github.io/webgpu-starter-dev-template/?avbd)

Requires a WebGPU-capable browser, such as recent desktop Chrome or Edge, with hardware acceleration enabled.

## Start

```sh
docker compose build dev
docker compose run --rm art
docker compose up -d dev
docker compose run --rm e2e
```

Open http://127.0.0.1:5173 in a WebGPU-capable desktop browser. For AI-assisted development, the default is to attach both MCP servers to a real-GPU browser with gpu mode; the headless software path remains supported for tests, CI and machines without a GPU. See [Real-GPU browser development](docs/GPU.md). Steer the buoy with arrows or drag through gold rings. Useful URL flags:

- `?quality=low|medium|high|ultra` — RenderPipeline quality tier (`high` and `ultra` default to GT-VBAO via `three-gtvbao`)
- `?ao=gtvbao|ssao|none` — override the active ambient occlusion mode (also live via `gameLab.aoMode()`)
- `?physics` — enable the lazy-loaded Rapier CPU/WASM rigid-body demo
- `?avbd` — enable the lazy-loaded `three-avbd` GPU mooring-chain physics demo (coexists with `?physics`)

For native setup, MCP clients, shipping and tests see [DEVELOPMENT.md](DEVELOPMENT.md).

## Agent handoff

Read [AGENTS.md](AGENTS.md) first. Claude Code uses [CLAUDE.md](CLAUDE.md). The portable skill is [.agents/skills/build-webgpu-games/SKILL.md](.agents/skills/build-webgpu-games/SKILL.md). The repository is the canonical implementation. Pin a commit or tag for new games; use targeted diffs to upgrade existing ones.

- [Architecture and decision record](docs/ARCHITECTURE.md)
- [Implementation plan and acceptance criteria](docs/IMPLEMENTATION-PLAN.md)
- [Asset pipeline](docs/ASSET-PIPELINE.md)
- [Performance and verification](docs/VERIFICATION.md)
- [MCP integration and compatibility](docs/MCP.md)
- [Real-GPU browser development and gpu mode](docs/GPU.md)
- [Vanilla Three.js AAA-style pipeline](docs/VANILLA-AAA.md) (no Blender or Unreal required; includes GT-VBAO, `three-avbd` and external example skills reference)

Source archives are available from GitHub by commit or tag. Every push to `main` builds the demo and publishes it to [GitHub Pages](https://gtsteffaniak.github.io/webgpu-starter-dev-template/) as a build artifact through [the Pages workflow](.github/workflows/pages.yml). CI produces a static build and test artifacts; the tag workflow creates exportable release archives if CI passes. Use the native browser to judge appearance and GPU performance. No promise of cross-device FPS is made.
