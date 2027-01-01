# Real-GPU browser development (gpu mode) and the headless software path

The default development workflow attaches both MCP servers to a **real-GPU Chrome or Edge** that is already running, over the Chrome DevTools Protocol (CDP). Headless software rendering (SwiftShader) stays a fully supported, first-class path for CI and for machines without a GPU. Docker packages the toolchain; it does not decide which GPU renders. The browser that opens the page does.

| Path | Commands | Browser | Use it for |
| --- | --- | --- | --- |
| **gpu mode (default for development)** | `npm run mcp:gpu`, `npm run mcp:three:gpu`, `npm run gpu:check` | An existing Chrome/Edge with a real GPU, local or reached through an SSH tunnel | Visual review, lighting/material/shader iteration, screenshots, FPS and performance |
| **Headless software path** | `npm run mcp`, `npm run mcp:three`, `npm run check`, `npm run check:ci` | A headless browser launched by the MCP/test runner, SwiftShader when `SOFTWARE_GPU=1` | Tests, CI, functional checks, and development on machines with no GPU |

When work is judged on the software path, say so: state clearly that visual-quality or FPS judgements were made on software rendering.

## How gpu mode works

- **Playwright MCP 0.0.88** supports `--cdp-endpoint`. `tests/e2e/mcp.mjs` passes it when gpu mode is on, instead of `--headless --isolated`.
- **Three.js DevTools MCP 0.5.0** does not attach to an existing browser. Its `CDP_PORT` makes the server *launch* its own Chrome with a debugging port (so Playwright can share it), and `PUPPETEER`/`HEADLESS` also launch a browser. In gpu mode `tests/e2e/three-mcp.mjs` sets `BROWSER=none` so no browser is launched, runs the bridge proxy on `GPU_BRIDGE_PORT` (default **9333**, because the bridge default 9222 collides with the CDP port), points it at `DEV_URL`, and opens the bridge URL (`http://127.0.0.1:9333`) as a tab in the attached browser over CDP. The bridge injects the devtools bridge script and forwards Vite HMR.
- gpu mode turns on when `GPU_MODE=1`, when `GPU_CDP_URL` or `CDP_ENDPOINT` is set, or when the npm script name ends in `:gpu`.
- Neither launcher closes the attached browser when the MCP client disconnects. `mcp:three:gpu` leaves its tab open.

| Variable | Meaning | Default |
| --- | --- | --- |
| `GPU_CDP_URL` / `CDP_ENDPOINT` | CDP endpoint of the running Chrome/Edge | `http://127.0.0.1:9222` |
| `DEV_URL` | Vite dev server as seen from where the MCP runs | `http://127.0.0.1:5173` |
| `GPU_DEV_URL` | Vite dev server as seen from the attached browser (used by `gpu:check`) | `DEV_URL` |
| `GPU_BRIDGE_PORT` | Port of the Three.js DevTools bridge proxy | `9333` |
| `GPU_BRIDGE_URL` | Bridge proxy as seen from the attached browser | `http://127.0.0.1:<GPU_BRIDGE_PORT>` |
| `GPU_OPEN_TAB=0` | Do not open the bridge tab automatically | unset |
| `REQUIRE_GPU=1` | Strict `gpu:check`: fail on a software adapter | unset |

## 1. Start a debuggable real-GPU browser

Use a separate profile directory. Chrome 136 and later ignore `--remote-debugging-port` on the default profile, and a separate profile keeps the debugging browser apart from normal browsing. Close other instances of that profile first. Do not add SwiftShader flags (`--use-angle=swiftshader`, `--use-webgpu-adapter=swiftshader`).

**Windows (PowerShell)**

```powershell
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222 --user-data-dir="$env:LOCALAPPDATA\webgpu-gpu-profile" --no-first-run --no-default-browser-check
# Edge:
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --remote-debugging-port=9222 --user-data-dir="$env:LOCALAPPDATA\webgpu-gpu-profile" --no-first-run
```

**Windows, repo and agent in WSL2**: start Chrome on Windows as above. With the default NAT networking, Windows `localhost` is reachable from WSL as `localhost` only when mirrored networking is on (`networkingMode=mirrored` in `.wslconfig`). Otherwise use the Windows host address from WSL (`ip route show default`) and an SSH tunnel, or run the MCP servers on Windows. Check with `curl http://127.0.0.1:9222/json/version` inside WSL.

**macOS**

```sh
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --remote-debugging-port=9222 --user-data-dir="$HOME/.webgpu-gpu-profile" --no-first-run --no-default-browser-check
```

**Linux**

```sh
google-chrome --remote-debugging-port=9222 --user-data-dir="$HOME/.webgpu-gpu-profile" --no-first-run --no-default-browser-check
```

Confirm it is listening: `curl http://127.0.0.1:9222/json/version`.

## 2. Check the GPU

```sh
npm run gpu:check              # attach to GPU_CDP_URL / CDP_ENDPOINT (default http://127.0.0.1:9222)
npm run gpu:check -- --require # strict: exit 1 on a software/fallback adapter (or REQUIRE_GPU=1)
npm run gpu:check -- --launch  # launch this machine's browser instead of attaching
```

`gpu:check` requests a WebGPU adapter and prints vendor, architecture, device, description and `isFallbackAdapter`. An adapter is treated as software when `isFallbackAdapter` is true or vendor/architecture/device/description mentions SwiftShader, llvmpipe, lavapipe, Microsoft Basic Render or "software".

- Real GPU: prints `PASS`, exit 0.
- Software adapter: prints a `WARNING`, exit 0. With `--require` or `REQUIRE_GPU=1` it exits 1, unless `SOFTWARE_GPU=1` marks an explicit software test run, which downgrades it to a warning.
- Browser unreachable: exit 2 with setup hints.

The app reports the same thing in dev: the HUD shows `GPU: <adapter> (real GPU|software)`, `gameLab.inspect().gpu` returns the adapter report and `gameLab.inspect().realGpu` is a boolean. In dev, a software adapter shows a dismissible warning banner at the top of the page.

## 3. Connect the MCP clients

Native, from the project:

```sh
GPU_CDP_URL=http://127.0.0.1:9222 npm run mcp:gpu
GPU_CDP_URL=http://127.0.0.1:9222 npm run mcp:three:gpu
```

Or copy the servers from [mcp.gpu.example.json](mcp.gpu.example.json) (also at `.cursor/mcp.gpu.example.json`) into your MCP client config. `.mcp.json` and `.cursor/mcp.json` keep the headless launchers.

## Remote setups

**Repo, agent and Docker on a remote headless server; GPU browser on your own machine.** Run this on your machine (the one with the GPU):

```sh
ssh -N \
  -L 5173:127.0.0.1:5173 \
  -L 9333:127.0.0.1:9333 \
  -R 9222:127.0.0.1:9222 \
  user@server
```

- `-L 5173` brings the Vite dev server to your browser, `-L 9333` brings the Three.js DevTools bridge proxy to your browser.
- `-R 9222` exposes your local Chrome CDP port on the server's loopback, so the MCP servers on the server can attach to it.
- Then open nothing manually: `mcp:three:gpu` opens `http://127.0.0.1:9333` in your browser. You can also open `http://127.0.0.1:5173` directly to look at the game.

**GPU browser on a remote GPU workstation, agent on your machine.** From the agent machine:

```sh
ssh -N -L 9222:127.0.0.1:9222 gpu-workstation
ssh -N -R 5173:127.0.0.1:5173 -R 9333:127.0.0.1:9333 gpu-workstation
```

The first tunnel brings the workstation's CDP port to your loopback. The second lets the workstation browser reach your dev server and bridge on its own `localhost:5173` and `localhost:9333`.

## Docker

The `dev` service publishes `127.0.0.1:5173` (Vite) and `127.0.0.1:9333` (DevTools bridge, same port inside and outside the container, because the bridge script connects back to the port it was served from) on the host, so a host browser, or a remote browser through the SSH `-L` tunnels above, can open them.

Chrome only listens for CDP on `127.0.0.1` and rejects requests whose `Host` header is not localhost, so a container cannot use `host.docker.internal:9222` directly. Run the forwarder on the host:

```sh
npm run gpu:cdp-forward   # listens on the Docker bridge gateway (e.g. 172.17.0.1:9223), forwards to 127.0.0.1:9222, rewrites Host
docker compose exec -T -e GPU_CDP_URL=http://host.docker.internal:9223 dev npm run gpu:check
docker compose exec -T -e GPU_CDP_URL=http://host.docker.internal:9223 dev npm run mcp:gpu
docker compose exec -T -e GPU_CDP_URL=http://host.docker.internal:9223 dev npm run mcp:three:gpu
```

The forwarder refuses to listen on `0.0.0.0`. The dev container maps `host.docker.internal` to the host gateway. The launchers resolve that name to IPv4 first, because Playwright's combined IPv4/IPv6 lookup can hang on `host.docker.internal` inside containers (`GPU_CDP_RESOLVE=0` disables this). When the bridge runs in Docker, the host port must equal the container port: set `GAME_BRIDGE_PORT` and `GPU_BRIDGE_PORT` to the same value, and set `GPU_BRIDGE_URL=http://127.0.0.1:<port>`. The container sets `SOFTWARE_GPU=1`; that only affects the headless launchers and lets strict `gpu:check` pass on software, so unset it (`-e SOFTWARE_GPU=0`) when you want strict mode inside the container.

## Security

A CDP port gives full control of that browser profile: every tab, cookies and logged-in sessions. Keep it on loopback (`--remote-debugging-port` binds to 127.0.0.1 by default; do not change `--remote-debugging-address`), reach remote ports only through SSH tunnels, and never publish 9222 or the forwarder on a public or LAN interface. Use a separate browser profile for development. The bridge proxy port (9333) serves the dev app with the devtools bridge injected; it is published on localhost only.

## Headless software path

`npm run mcp` and `npm run mcp:three` keep launching their own headless browser, with SwiftShader flags when `SOFTWARE_GPU=1` (set in Docker and CI). Use it for tests, CI, functional checks and on machines without a GPU. It is valid for behavior, errors and scene structure, but not a reliable basis for visual quality or FPS.
