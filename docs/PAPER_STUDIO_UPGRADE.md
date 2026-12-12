# Paper Studio Web upgrade plan

## Decision

Keep WebAssembly as the default compiler and keep WebGL 2 as the portable renderer. Make Linux compatibility measurable before adding more rendering modes. Keep rendering settings separate from engineering inputs. A display material must never silently change mass, friction or electrical properties.

## Baseline and evidence

- [Web d12f547a](https://github.com/pghauff73/progen3d-webhost/tree/d12f547a/assets/paper-studio) embeds 0.82. The active renderer is makeViewport in workshop.html. It already supports GGX, roughness, metallic response, patterned relief, authored lights, a 2D reflection atlas, projected ground shadows, conditional RGBA16F and exposure. HDR here means internal scene range with display mapping. HDR monitor output is unverified.
- [Android development 0.84](https://github.com/pghauff73/ProGen3d-Paper-Studio/tree/ff3c97a) adds grammar tools, a searchable 352-file reference library, a design record and optional Java compilation. The Java backend is a subset. The native WASM binary is unchanged from 0.82. The Web patch shares the exact Android ink animation implementation between the host and viewer. It exposes existing live settings in a Render sheet and shows the actual output path. It does not import the Java runtime or the reference library.
- [Linux 56fa6c9](https://github.com/pghauff73/progen3d/tree/56fa6c9) is the Android reference target and Linux main inspected for this audit. The [engineering notes](https://github.com/pghauff73/progen3d/blob/56fa6c9/docs/engineering-validation/README.md) mark energy and solid checks experimental. Source availability alone does not establish a validated solver.

### Engineering audit

[Per-file results](linux-engineering-web.csv) cover all 77 .p3d and .grammar files under Linux grammar/engineering. Each imported source matched its Linux Git blob hash. Two runs returned 47 builds, 29 compiler rejections and one missing Ender 3 database dependency. A build means the worker returned ok. These are direct compiler observations, with no claim that every input is a valid standalone Linux program. The legacy website adapter, Linux executable, dynamic trajectories and hardware GPU behavior were outside this test.

| Family | Built / tested | Next investigation |
|---|---:|---|
| Additive manufacturing | 16 / 19 | Resolve versioned reuse entries and compare parser errors |
| Automotive | 10 / 14 | Verify registered mesh dependencies, joint transforms and closure limits |
| Electrical machines | 0 / 9 | Resolve MagnetWire and dependent declarations |
| Energy and power | 0 / 3 | Compare Profile2D collinear vertex handling before testing graph diagnostics |
| Contact mechanics and mechanisms | 0 / 4 | Check ContactShaft, ElasticModulus, imports and rule resolution |
| Solid integrity | 3 / 3 | OpenMeshWarning built without SIC001. Check contact warnings too |
| Fluid dynamics, flexible bodies, materials and tolerances | 7 / 7 | Compare forces, deflections and units over time |
| Exported studies | 11 / 15 | Reproduce failures with original dependencies |
| Surface relief and devices | 0 / 3 | Separate generator inputs from standalone programs |

To repeat, serve Web at the root of a local HTTP origin. In Chromium create a fresh Worker for assets/paper-studio/modules/native-worker.js per file. Post an object with id 1, source text, seed 73 and time 0. Allow seven seconds, capture result.ok, parts.length, issues, warnings and worker errors, then terminate. Restore referenced databases in a separate run. Compare the same inputs with the pinned Linux CLI before assigning a failure to Web.

## Implementation order and release gates

### 1. Compiler and engineering evidence

1. Pin compiler source, build flags, WASM digest, catalogs, mesh registry and dependency versions. Build the Linux reference in CI. Classify each file as standalone, dependency-bound, negative test or unsupported. Compare the full 352-file Android collection after the 77 engineering files.
2. Route engineering syntax explicitly to the native worker. Keep the legacy website grammar path for older files. Preserve warnings, source spans and the last accepted scene on errors. Add a compiler badge and a source-linked diagnostics panel.
3. Port the shared parser and geometry services to WASM. Start with the profile and electrical cases above. Add EPG001–005 and SIC001–005 fixtures including a deliberately open sweep, invalid winding, incomplete contact search and unavailable power. Keep warnings distinct from blocking errors. Graph reachability cannot certify power capacity.
4. Bring the Android grammar browser, expression tools and Design record to Web. List required dependencies, tested backends and latest result per example. Require explicit Build for imported files. Expose Java only after a browser-compatible implementation passes the advertised subset.

**Gate** — Reproducible classification for every input. Compare diagnostics, hierarchy, topology, bounds, materials, ports and transforms against Linux. Require source-linked SIC001 on OpenMeshWarning while retaining the drawable mesh. Document numeric tolerances per quantity.

### 2. Simulation and inspection

Keep grammar-time sampling separate from stateful physics. Inventory Web playback, assemblies, joint damage and airflow against Linux time controls, collision placement, vehicle closures and contacts. Verify which tools Linux actually executes before promising an equivalent. Use a fixed simulation step, deterministic seeds, checkpoints, pause, single step, reset and seek. Run simulation in a cancellable worker. Tag requests with document revision and discard stale results.

Add a Simulate drawer with units, active solver, timestep, force and contact overlays, joint limits and downloadable traces. Label visual motion and approximate models clearly. Compare transforms, contact pairs, limit events and force histories at fixed times, including after a reset and seek. Test at multiple display refresh rates.

**Gate** — Identical replay within agreed tolerances for each validated fixture. Flag unsupported physics explicitly. Preserve saved grammar and STL coordinates.

### 3. Lighting and shadows

Split the viewport into capability detection, GPU resource ownership, lighting, shadow, scene and display passes. Keep the existing SDR and classic paths. Decode color textures to linear space, keep data maps linear, accumulate into a supported floating-point target, apply exposure and one output transform. Start with neutral and ACES-style tone mapping.

Import licensed HDR panoramas or six faces, validate dimensions and memory, convert to a cubemap, prefilter GGX mip levels, compute diffuse irradiance and cache a BRDF lookup table. Offer rotation, intensity and independent background visibility. Combine environment and authored lighting with shadows instead of exclusive presets.

Implement a fitted directional depth map with slope bias, filtered sampling and stable texel alignment. Add cascades for large scenes, spot shadows and budgeted point-light cube shadows. Cache static maps and invalidate when lights, casters, pose or visibility change. Keep projected ground shadows as a low-cost fallback.

**Gate** — Photograph fixed chrome, rough metal, neutral dielectric and moving occluder test scenes. Check cube seams, exposure, self-shadowing, detached shadows, transparency, context restoration and SDR fallback. Match gallery covers to the viewport under the same camera and settings.

### 4. Advanced surfaces and image quality

Version the material schema. Support base color, normal, metallic, roughness, occlusion, emission, opacity, UV transforms and procedural detail. Add clearcoat, anisotropy, sheen, transmission, IOR, thickness and absorption as separate tested extensions. Use tangent validation, compressed textures, mipmaps and explicit color-space metadata. Preserve unknown fields on save. Provide glTF material export where representable and warn about STL limitations.

Add ambient occlusion, contact shadows, reflection probes, screen-space reflections with environment fallback, bloom and optional depth of field. Evaluate temporal anti-aliasing with motion vectors and history reset on rebuild. Introduce instancing, visibility culling, level of detail and adaptive resolution before enabling costly effects. Prototype WebGPU compute, denoised path-traced stills and indirect illumination only after WebGL benchmarks. Cancel accumulation on camera, lighting, pose or material changes.

**Gate** — Profile on physical Android hardware, integrated graphics and desktop GPUs. Proposed starting goals are 30 fps mobile and 60 fps desktop during orbit. Record frame-time percentiles, peak memory and fallback reasons. Treat these as targets until measured.

### 5. Animated interface and rollout

Extend Render into Lighting, Environment, Shadows, Materials and Output sections. Keep Android Model, Grammar and Simulate navigation, ink feedback, orbit tools, quiet mode and keyboard access. Show effective quality and unavailable features. Offer Auto, Battery, Studio and Capture presets with reversible overrides. Keep public previews read-only and avoid storing lighting preferences in source unless explicitly requested.

Ship behind independent compiler and rendering switches. Replay old projects and shared links, test touch, keyboard, reduced motion, resize, fullscreen, undo, save and export. Keep previous schema readers and a rollback build. Publish a capability matrix with each release, including known gaps and reference hashes.
