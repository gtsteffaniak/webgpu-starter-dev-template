# Agent development contract

This repository is the canonical code and documentation for the starter. Preserve the user's existing project architecture, unrelated changes and work. Use vanilla TypeScript, Three.js WebGPU and TSL; no full game engine. WebGPU must actually initialize; offer a visible compatibility message. Do not silently add WebGL or CPU simulation if the user requires GPU-only.

- Read README.md, DEVELOPMENT.md, docs/ARCHITECTURE.md and the portable skill. Inspect the current source, lockfile and project rules first. Select a measurable target and keep changes scoped. Document durable user decisions.
- Keep entity identity, body, transform, score and game state separate from visual assets. Validate and stage replacement assets before committing them. Persist approved live edits as source. Use GLB/glTF, semantic names, metres and Y-up. Keep materials, maps, clips and colliders independently configurable.
- Use a fixed simulation timestep with bounded catch-up, ping-pong GPU state, and no routine GPU readback. Add effects as modules on demand. Never hide a performance regression with lower gameplay quality.
- Docker is the portable development and test toolchain. Prefer the host browser for real GPU assessment. Mount code/tests only, keep dependencies inside the image, pin versions and preserve lockfiles. Rebuild after dependency changes. Keep tests isolated from working assets.
- Run the app, inspect scene and screenshot with MCP or Playwright, compare state and errors, fix and repeat. Verify a cold run and production build. Use software offscreen only as a diagnostic and state what remains unverified. The third-party scene bridge is experimental; use gameLab by default.
- Keep developer APIs and credentials out of production. Serve only dist. No unrequested publishing or secrets. For template updates, revise the canonical repository, update docs/tests, then refresh installed skill guidance using a verified commit.
