# WebGPU starter dev template

A small original playable browser game and reusable AI-friendly development foundation. Vanilla TypeScript, Three.js WebGPU and TSL, Vite, GLB/glTF, optional Rapier, Playwright and Docker. Runtime is a static website; no external service or game engine is required.

## Start

```sh
docker compose build dev
docker compose run --rm art
docker compose up -d dev
docker compose run --rm e2e
```

Open http://127.0.0.1:5173 in a WebGPU-capable desktop browser. For AI-assisted development, the default is to attach both MCP servers to a real-GPU browser with gpu mode; the headless software path remains supported for tests, CI and machines without a GPU. See [Real-GPU browser development](docs/GPU.md). Steer the buoy with arrows or drag through gold rings. Add `?physics` to enable the separately loaded rigid-body demonstration. For native setup, MCP clients, shipping and tests see [DEVELOPMENT.md](DEVELOPMENT.md).

## Agent handoff

Read [AGENTS.md](AGENTS.md) first. Claude Code uses [CLAUDE.md](CLAUDE.md). The portable skill is [.agents/skills/build-webgpu-games/SKILL.md](.agents/skills/build-webgpu-games/SKILL.md). The repository is the canonical implementation. Pin a commit or tag for new games; use targeted diffs to upgrade existing ones.

- [Architecture and decision record](docs/ARCHITECTURE.md)
- [Implementation plan and acceptance criteria](docs/IMPLEMENTATION-PLAN.md)
- [Asset pipeline](docs/ASSET-PIPELINE.md)
- [Performance and verification](docs/VERIFICATION.md)
- [MCP integration and compatibility](docs/MCP.md)
- [Real-GPU browser development and gpu mode](docs/GPU.md)
- [Vanilla Three.js AAA-style pipeline](docs/VANILLA-AAA.md) (no Blender or Unreal required)

Source archives are available from GitHub by commit or tag. CI produces a static build and test artifacts; the tag workflow creates exportable release archives if CI passes. Use the native browser to judge appearance and GPU performance. No promise of cross-device FPS is made.
