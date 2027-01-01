# WebGPU simulations

Keep authoritative input, scoring and small deterministic game rules separate from GPU visual state. Use bounded fixed substeps, clamp time after backgrounding, interpolate presentation and reset accumulated debt on restart. Avoid per-frame readback. Use stable seeds and compare tolerances across GPUs.

## Water

Start with the two-pass TSL stencil in src/sheets.ts. Each invocation reads four neighbours from a previous grid, integrates damped velocity and height, and writes one new record. Two dispatches return state to the render buffer. Vary normals from height gradients and derive wake impulses from world-to-grid coordinates. For a free surface check the Courant limit for grid spacing and timestep, absorb edges and test an isolated impulse decays. Add depth tint, Fresnel, environment reflection, shallow foam and reduced-resolution refraction incrementally. Use a shared analytic wave approximation for cheap buoyancy or delayed sampled heights for coupling. Identify one-way visual coupling. Do not claim full fluid dynamics for a heightfield.

## Cloth

The simple sheet example is a pinned scalar membrane; src/simulation/cloth.ts supplies an XYZ spring mesh. For draping, replace its scalar displacement with previous and current xyz positions and inverse mass. Set pinned mass weights to zero. Predict damped Verlet positions with gravity and wind. Dispatch separate Jacobi iterations for structural, shear and bend distance constraints. For each vertex gather incident corrections weighted by inverse mass and guarded against zero length. Alternate read and write buffers. Project against collision primitives and reapply anchors each iteration. Reconstruct normals in a final pass, expand culling bounds and test pinned drift, maximum stretch, clipping and recovery from a pause. Add self-collision only when required.

## Physics and cost

For strict GPU physics integrate bodies in storage buffers, resolve static contacts by projecting penetration then removing inward normal velocity with restitution and tangent damping. Use spatial bins and a separate gather pass for many-body contacts. Distinguish simulated collisions from overlap scoring. For complex CPU-authoritative rigid bodies when allowed, load Rapier WASM on demand, use simple colliders, enable CCD selectively, step at fixed dt and synchronize transforms. Explain the CPU tradeoff before changing a GPU-only requirement.

Measure warm p50 and p95 frame time over repeatable motion, initial compressed bytes, visible draws, triangles and texture memory estimates. Start with 16.7 ms for 60 fps or 33.3 ms for 30 fps as targets. Lower pixel ratio, reflection resolution, shadows and grid sizes in measured order. Keep game rules independent of quality. Batch repeated meshes and stream distant content. Dispose buffers, targets and listeners on teardown. Test low limits, device loss and clean reinitialization.

## Choosing Rapier vs three-avbd vs TSL compute

- **Rapier (`@dimforge/rapier3d-compat`, `src/simulation/rigid.ts`, `?physics`):** use for CPU-authoritative gameplay collisions, triggers and deterministic scoring where synchronous CPU poses are needed. Load lazily with dynamic `import()`.
- **`three-avbd` (`src/simulation/avbd.ts`, `?avbd`):** use for GPU-simulated jointed chains, ropes, springs, breakable/plastic welds and many-body rigid dynamics drawn directly from solver buffers via `BodyMesh`. Share `WebGPURenderer` via `World.create({ renderer, maxBodies })`, load lazily via dynamic `import()` so the default bundle does not grow, and call `await world.read(subset)` only on demand (never every frame). Coexists with Rapier and TSL compute.
- **TSL compute (`src/sheets.ts`, `src/simulation/cloth.ts`):** use for lightweight custom vertex/grid effects (water heightfields, simple cloth membranes) with zero extra dependencies.
