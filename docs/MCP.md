# AI browser and scene inspection

Default integration is Playwright MCP (pinned inside dependencies), with stdio transport and a development-only gameLab API. Start Vite, configure the client for docker compose -f /absolute/path/compose.yaml exec -T dev node tests/e2e/mcp.mjs. Native: node tests/e2e/mcp.mjs from project. Browser uses installed Chromium explicitly. No public MCP listener. Navigate to http://127.0.0.1:5173/?offscreen inside Docker. Use trusted local pages only.

gameLab.inspect() reports state, gameLab.scene() returns named object tree and stable session UUIDs, gameLab.metrics() returns last rendered frame counters and memory counts, gameLab.camera([x,y,z],[x,y,z]) previews camera, gameLab.transform(uuid,[x,y,z]) previews explicitly editable props, gameLab.pause(true), steer(x), advance(n) enable repeatable inspection. Keep live edits transient until persisted in source. Production has no gameLab. Capture actual pixels plus game state and console.

## Third-party Three.js DevTools MCP evaluation

[Upstream project](https://github.com/DmitriyGolub/threejs-devtools-mcp) documents WebGPU support and Playwright attachDevtools. Pinned 0.5.0 as a dev dependency for optional investigation. Run DEVTOOLS_PROBE=1 npm run check -- --grep 'render and steer' with compatible Chromium. Probe injects its bridge before navigation and asks for player-buoy object details. In the local Three.js 0.182.0 / software Chromium 141 test the bridge called getContext before the WebGPU backend had a canvas target (TypeError reading getCanvasTarget). Object details assertion failed. Therefore it is not enabled by default; do not promise compatibility. Re-evaluate with updated versions and real hardware; retain the built-in scene API even if third-party tooling works. Do not add its runtime bridge to production.

This integration is agent-neutral. A client may use direct Playwright, an MCP client, or other authorized browser tooling. Do not require Claude-specific plugins or expose arbitrary shell commands through a webpage.
