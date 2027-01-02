# Develop and test Tide Run

## Docker Compose v2

Run in the generated project. The first build needs a registry connection. Build one local image with the browser, Node, Vite, TypeScript, Playwright Test, MCP and art tools. Only the final static dist directory belongs on the game host.

```sh
docker compose build dev
docker compose run --rm art
docker compose up -d dev
docker compose run --rm e2e
```

Open http://127.0.0.1:5173 in a WebGPU browser. Use drag or the arrow keys. Run docker compose down to stop. For a different port set GAME_PORT before starting. Set GAME_POLL=true and recreate dev only if Docker Desktop misses file changes.

The art job seeds both missing files, leaves existing pairs intact and refuses partial pairs. If Linux permissions differ, run docker compose run --rm --user "$(id -u):$(id -g)" art. To deliberately regenerate both demo outputs after editing art.mjs use docker compose run --rm art node art.mjs. Only this service mounts source writable. Avoid storing unique work at generated paths.

Edit src, index.html or tests/e2e on the host. Vite handles live updates. Rerun docker compose run --rm e2e after test edits. Filter with docker compose run --rm e2e npm run check:hmr. Source and tests are read-only inside the test service. Playwright runs a private Vite instance on loopback per test, mutating only disposable copies. The test network has no external access. Add new project paths to the Dockerfile, .dockerignore, mounts and test fixture as needed. The dev and e2e services mount `vite.config.ts`; rebuild the standalone Docker image to update its copy. Rebuild dev and recreate it when package manifests, the lockfile or image change. Rebuild to refresh the standalone image snapshot before sharing.

For screenshots and failure traces, keep the stopped test container temporarily. Use a unique container name. Copy results even if the test exits nonzero and preserve its status in CI.

```sh
docker compose run --name tide-check e2e
docker cp tide-check:/game/test-results ./test-results
docker rm tide-check
```

Build the current mounted game with docker compose exec -T dev npm run build and copy the output with docker compose cp dev:/game/dist/. ./dist. Use a fresh output directory. Keep the local tag project-specific. For CI without host mounts run docker build -t tide-check:local . then docker run --rm --init --network none --shm-size=1g tide-check:local. Inspect the resulting image before distribution because it includes game source. For disconnected development set GAME_IMAGE to the same explicit tag during build and use, transfer the image for the matching architecture with docker save and docker load, and keep the project files alongside it. No runtime package installation is needed.

## Native development

Use Node 24, npm ci, node art.mjs --init, npm run lint, npm run build and npm run dev. Install Chromium with npx playwright install chromium or set CHROME to a compatible executable. Run npm run check:ci (lint, typecheck, E2E + Three.js DevTools MCP probe) or npm run check separately. Set SOFTWARE_GPU=1 for trusted local diagnostics. Screenshots and traces go under test-results. Keep @playwright/test, the Dockerfile version check and Playwright image tag aligned. Regenerate the lockfile on dependency updates. Test both target architectures before claiming cross-platform coverage.

## GitHub Pages

Every push to `main`, or a manual dispatch of `.github/workflows/pages.yml`, installs dependencies with `npm ci` on Node 24, runs `npm run build`, uploads `dist` as a Pages artifact and deploys that artifact in a separate job to the `github-pages` environment. There is no `gh-pages` branch. In the repository settings, set Pages source to **GitHub Actions**. When using this template for another project, update or disable the workflow and replace the demo link in the README.

`vite.config.ts` sets `base: './'`, so the same build works at a host root or under a project path such as `/webgpu-starter-dev-template/`. Import or bundle assets through Vite rather than fetching root-absolute paths. The Playwright test `tests/e2e/pages.spec.mjs` builds the production site and checks it under a subpath, including the lazy physics chunks (software runs enable offscreen presentation only in that test build), as part of `npm run check:ci`.

## Real-GPU browser (gpu mode, default for development)

Attach both MCP servers to an already running Chrome/Edge with a real GPU instead of letting them launch a headless browser. Start the browser with `--remote-debugging-port=9222` and a separate `--user-data-dir`, run `npm run gpu:check`, then use `npm run mcp:gpu` and `npm run mcp:three:gpu` (example client config: `docs/mcp.gpu.example.json`). Remote servers use SSH tunnels for the CDP port, Vite (5173) and the DevTools bridge (9333). `gpu:check` warns on software adapters; `--require` or `REQUIRE_GPU=1` makes that a failure. Full setup for Windows, WSL, macOS, Linux, remote servers and Docker is in [docs/GPU.md](docs/GPU.md). The headless commands below stay supported for tests, CI and machines without a GPU.

## AI browser control (headless software path)

With dev running, configure the MCP client to execute the following stdio command in the project. Substitute the absolute path and pass each argument separately. No public MCP port is required.

```sh
docker compose -f /absolute/project/compose.yaml exec -T dev node tests/e2e/mcp.mjs
```

For native use run `npm run mcp` (Playwright MCP) and `npm run mcp:three` (Three.js DevTools MCP) from the project, or point your client at `.mcp.json` / `.cursor/mcp.json`. Verify the browser tool list and navigate to http://127.0.0.1:5173/?offscreen inside the container. Use only trusted project content with software GPU flags. Inspect window.gameLab.inspect(), pause, steer and advance through gameLab, then inspect pixels and browser errors. The MCP package can have its own Playwright version. The launcher selects the test installation's Chromium explicitly. Recheck navigation after version changes.

Software tests read a WebGPU target onto a 2D canvas and advance per frame. Use the regular URL in a host browser to check native canvas presentation, touch, pointer input and hardware frame time. The isolated MCP browser has its own game state. Source edits propagate to both browsers.

Optional rigid-body demo uses /?physics and loads Rapier lazily. Rapier runs CPU/WASM; water and cloth run as WebGPU compute shaders. See docs/MCP.md for Three.js DevTools MCP (`npm run mcp:three`, `npm run probe:devtools`) and Playwright MCP details. Source release includes the assets and generation scripts. If the project is obtained by source archive, it can be built without cloning.
