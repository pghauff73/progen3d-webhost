# Paper Studio Web 0.85

## Try it

1. Open the site editor and choose **{ }** next to the project name. In **Linux library**, search for **OpenMeshWarning**. Confirm replacement of the draft, then choose **Build draft**. Opening a reference leaves the original library file untouched.
2. Reopen **{ } → Engineering → Check design**. Select the SIC001 finding to locate the missing caps. Compare ContactPass and ContactWarn to see how available contact area changes the result.
3. Open **OffsetFan**, build, then choose **Engineering → Physics replay → Sample motion**. Download the 21-point CSV. The trace records grammar time, solver time, part count, the centre of the geometry bounds and available net airflow forces. The centre of the bounds is not a centre of mass. For a time-dependent grammar choose **Grammar time** instead. Live playback, step, reset and seek remain in **Simulate**.
4. Open **PoweredMotor** and choose **Check design** to examine the declared power path independently of mesh generation. This sample currently fails geometry compilation. Remove the MotorFeed connection to see EPG001. The calculator implements ten independent SI equations, including capacitor and flywheel steps.
5. Use **Source inspector** to edit arguments, **Shape editor** for cylinder and sphere domains, **Design record** for accepted object interfaces and parts, and **Runtime status** for an exportable compatibility report. Public previews remain read-only.

## Sources and limits

- Linux target [56fa6c9](https://github.com/pghauff73/progen3d/tree/56fa6c9e2e959e7a2b73a27c0ed0b85d9cdd3410). All 352 source files in the Android 0.85 reference catalog were compared with the upstream Git blobs. The language index covers 65 parser entries. Keep source bytes and line endings unchanged so SHA-256 verification works. Serve the site over HTTPS or localhost for Web Crypto.
- Grammar tools adapted from Paper Studio Android development revision 546ffed. Web keeps the existing native WebAssembly scene compiler and the legacy site grammar adapter. Android Java execution is not bundled. Geometry builds, physics and analysis are separate results.
- The independent analysis worker calls the Linux C++17 EnergyGraph, EnergyCatalog and SolidIntegrity headers compiled to WebAssembly. It checks literal Object, Interface and Connect declarations and recognized catalog classes, including electrical motor aliases. Dynamic expansion, all taxonomy overrides and runtime switch states are outside this projection. Connectivity alone cannot establish power capacity. Mesh checks use accepted float32 triangle positions, with part object IDs indicating assignment. Errors appear in the report and do not discard the rendered scene. The desktop compiler can reject a model earlier.
- Analysis runs on request, is cancellable and times out after 30 seconds. Above 150,000 triangles or 1,500 parts, only energy checks run. The panel limits displayed rows and exports the full report. Simulations use the current seed and switches and sample up to 60 seconds. No physical qualification is implied.
- [Engineering build audit](linux-engineering-web.csv) repeated for 0.85 at seed 73 and time 0. The direct native worker built 47 of 77 inputs, rejected 29 and could not resolve one dependency. Gaps include electrical-machine declarations, some contact and mechanism rules, generated meshes and the energy examples’ small profile geometry. Individual failures may require dependencies or an upstream fix. The Linux desktop application was not executed for comparison.

## Rebuild and verify

From the webhost repository root, run the following with Zig 0.15.2 on PATH and an absolute path to a Linux checkout containing the pinned commit.

```sh
sh tools/engineering/build.sh /absolute/path/to/progen3d
npm run test:engineering
```

The build reads the three pinned headers through Git and needs no Android SDK. The test loads the actual worker and WASM, checks the 352 source digests, exercises EPG001–005 and SIC001–003, and verifies all ten equations. The contact and replay examples above provide additional browser checks.
