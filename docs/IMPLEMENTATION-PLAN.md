# Implementation plan and acceptance criteria

This defines an incremental implementation for any coding agent. Read existing project rules, baseline, and target device before changes. Each milestone should work independently.

| Milestone | Delivered here | Acceptance / expansion |
|---|---|---|
| 1. Portable starter | Node lockfile, Docker, Compose, native commands, skill | Build on clean checkout; verify Docker on target architecture |
| 2. Playable vertical slice | Buoy, score, keyboard/drag, ring loop | Responsive controls, restart, coherent success/failure; repeat from cold start |
| 3. Assets | Procedural GLB, texture PNG, named loop animation, HMR | Modify model, texture, animation; preserve session/tick/score/entity; corrupt asset retains last good (tested) |
| 4. Rendering | PBR lighting, GPU waves and cloth, optional Rapier | Test collision, fixed dt, bounded grid, finite state, pinned drift; extend as requested |
| 5. Agent inspection | gameLab object tree, camera preview, metrics; Playwright MCP | Capture screenshot, steer, inspect state, persist edits; optional third-party bridge needs compatibility fix |
| 6. Verification | Playwright isolated tests, CI configuration, release workflow | Run CI and inspect reports; use real GPU browser for FPS/input |
| 7. Richer game | Extension point | Add actual gameplay, audio/particles, lighting, shadows, HDR/PBR asset art, camera, effects and UI as required |

Do not make every advanced technique mandatory for a small game. For shader work verify current Three.js APIs, use TSL node materials and passes. For more detailed water use depth, Fresnel, foam, reflections/refractions and a physical surface/velocity model as warranted. For cloth add shear/bend constraints or XPBD, collisions, self-collision and validation of maximum stretch. For strict GPU physics implement bounded compute contact solver; Rapier is a CPU optional module. Test no readback in production. Use LOD, instancing, texture compression, streaming and quality tiers from measurements.

## Updating projects

Use this repository as a GitHub template (or clone and copy a versioned snapshot into a fresh repository). Record the upstream SHA/tag. For existing projects compare changed files and selectively migrate the relevant architecture, tests and instructions. Treat lockfile changes as a dependency upgrade and verify on the original project's scenes. Keep the canonical template and its portable skill synchronized. Never replace project-specific gameplay just to match the starter.

## Release checklist

- Verify clean npm ci, build, render and HMR tests, optional physics path, MCP navigation.
- Check CI Docker build and runtime; inspect artifacts. Run native WebGPU on actual hardware.
- Update verification record with versions/results and limitations.
- Tag a verified commit with vMAJOR.MINOR.PATCH; tag workflow creates source and dist archives. Download or save the separately built Docker image when offline tooling is required.
