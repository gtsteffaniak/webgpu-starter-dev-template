# AI browser and scene inspection

This starter requires and ships **two** pinned stdio MCP servers configured in `.mcp.json` and `.cursor/mcp.json`, paired with the development-only `window.gameLab` API:

1. **Three.js DevTools MCP** (`threejs-devtools-mcp@0.5.0`) — 69 Three.js-native tools (`scene_tree`, `object_details`, `material_list`, `renderer_info`, `set_object_transform`, `pending_changes`, `revert_changes`, `performance_snapshot`, `take_screenshot`, etc.).
   - Native stdio command: `npm run mcp:three` (runs `node tests/e2e/three-mcp.mjs`).
   - Docker stdio command: `docker compose -f /absolute/path/compose.yaml exec -T dev node tests/e2e/three-mcp.mjs`.
   - **WebGPU init guard**: In `three@0.182.0` and still in `three@0.188.0` (re-checked: without the guard, r188 throws `TypeError: Cannot read properties of null (reading 'getCanvasTarget')`), `new WebGPURenderer()` dispatches `__THREE_DEVTOOLS__` `observe` before `await renderer.init()` completes. `src/main.ts` installs a dev-only `WebGPURenderer.prototype.getContext` try/catch guard so the bridge hooks cleanly with zero uncaught errors. In `?offscreen` diagnostic mode, `src/main.ts` also forwards `renderer.domElement.toDataURL` to the visible 2D offscreen canvas so `take_screenshot` returns real rendered pixels.
   - **Automated verification**: `npm run probe:devtools` (and `npm run check:ci` in CI) runs `DEVTOOLS_PROBE=1` and verifies `scene_tree`, `object_details`, `material_list`, `renderer_info` (`WebGPURenderer` / `webgpu`), live `set_object_transform` + `pending_changes` + `revert_changes`, and non-blank `take_screenshot` pixels with zero console/page errors.
   - Never ship the devtools runtime bridge or guard into production (both are `import.meta.env.DEV`-only).

2. **Playwright MCP** (`@playwright/mcp@0.0.88`) — 25 general browser automation tools for navigation, DOM/HUD inspection, console messages, input, and viewport screenshots.
   - Native stdio command: `npm run mcp` (runs `node tests/e2e/mcp.mjs`).
   - Docker stdio command: `docker compose -f /absolute/path/compose.yaml exec -T dev node tests/e2e/mcp.mjs`.
   - Uses the installed Chromium explicitly, no public MCP listener. Navigate to `http://127.0.0.1:5173/?offscreen` inside Docker or headless software GPU environments. Use trusted local pages only.

## Built-in `window.gameLab` API (dev-only)

`gameLab.inspect()` reports game state, `gameLab.scene()` returns the named object tree and stable session UUIDs, `gameLab.metrics()` returns last rendered frame counters and memory counts, `gameLab.camera([x,y,z],[x,y,z])` previews camera, `gameLab.transform(uuid,[x,y,z])` previews explicitly editable props, and `gameLab.pause(true)`, `steer(x)`, `advance(n)` enable repeatable deterministic inspection. Keep live edits transient until persisted in source. Production has no `gameLab`.

This integration is agent-neutral. A client may use `.mcp.json`, `.cursor/mcp.json`, direct Playwright, or other authorized browser tooling. Do not require vendor-specific plugins or expose arbitrary shell commands through a webpage.

## Optional Blender MCP (disabled by default)

`docs/mcp.blender.optional.json` holds an optional, disabled-by-default [ahujasid/blender-mcp](https://github.com/ahujasid/blender-mcp) entry. It is not part of `.mcp.json` or `.cursor/mcp.json`, and no test or CI step uses Blender. See [VANILLA-AAA.md](VANILLA-AAA.md).
