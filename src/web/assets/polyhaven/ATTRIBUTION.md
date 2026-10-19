# Poly Haven assets

Photographic skies (2026-09-30): [Kloofendal 48d Partly Cloudy PureSky](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky), [Industrial Sunset 02 PureSky](https://polyhaven.com/a/industrial_sunset_02_puresky), and [Rogland Clear Night](https://polyhaven.com/a/rogland_clear_night). Original 2K HDR downloads are stored in `assets/skies` under CC0. Their manifest records source URLs, bytes and SHA-256 digests. Re-fetch with `python scripts/fetch-photo-skies.py`.

`modular_urban_apartments_facade` by Poly Haven is licensed CC0. Source: https://polyhaven.com/a/modular_urban_apartments_facade . The complete 1K glTF package is stored locally with file URLs and SHA-256 hashes in its manifest. `apartment-2.gltf` and `apartment-4.gltf` are local assemblies made from the original wall, window, door, cornice and crown modules, plus roof panels. Rebuild with `node scripts/assemble-polyhaven-buildings.mjs`. These are illustrative assembled buildings, not surveyed city buildings.

`tree_small_02` is distributed under CC0 and was downloaded from [Poly Haven](https://polyhaven.com/a/tree_small_02) in the 1K glTF texture variant on 2026-09-15. The active viewer uses locally simplified near/mid/far derivatives under `assets/lod`, preserving UVs, alpha and PBR textures. Original source files remain archived. Far models load first; visible instances request finer meshes on demand. No bounding-box proxies are used.

Surface textures [Asphalt 02](https://polyhaven.com/a/asphalt_02) and [Grass Path 2](https://polyhaven.com/a/grass_path_2), by Rob Tuytel, are CC0. Local 1K diffuse, OpenGL normal and roughness maps and checksums are in `assets/surfaces/manifest.json`. These textures and the environment presets are illustrative, not surveyed materials or land use.

The local 1K glTF catalog also contains [shrub_02](https://polyhaven.com/a/shrub_02), [street_lamp_01](https://polyhaven.com/a/street_lamp_01), and [concrete_road_barrier](https://polyhaven.com/a/concrete_road_barrier), all from Poly Haven under CC0. Individual manifests preserve download URLs and hashes. The concrete barrier never substitutes for a metal W-beam guardrail.

The manifest records each local file size and SHA-256 digest. The 1K texture choice keeps the local bundle usable while retaining the original detailed mesh and normal/roughness maps.

## Environment expansion (2026-09-29)

- [Modular Factory Facade](https://polyhaven.com/a/modular_factory_facade): source 1K glTF and PBR textures, verified against API MD5 values; per-file SHA-256 records in `modular_factory_facade/manifest.json`.
- [Painted Wooden Bench](https://polyhaven.com/a/painted_wooden_bench) and [Exterior Aircon Unit](https://polyhaven.com/a/exterior_aircon_unit): original local 1K glTF packages with source URLs and checksums in their manifests.
- All three are distributed under [Poly Haven CC0](https://polyhaven.com/license). They are loaded locally; the running viewer does not call the Poly Haven API.
- `assets/lod/polyhaven-buildings` contains three locally assembled derivatives: factory hall, brick offices and generic campus wing. These reuse the authored brick walls, window frames, entrance doors, garage door, cornices and parapets. Roofs reuse authored wall panels. They are illustrative compositions, not original complete Poly Haven buildings, and do not assert that a model is a real school or hospital.
- Near/mid/far variants preserve UVs and PBR material maps; textures are encoded as WebP at 1024/512/256 pixels and geometry is simplified with meshoptimizer. Derivative hashes and rendered triangle counts are in `assets/lod/polyhaven-buildings/manifest.json`.
- Rebuild with `node scripts/assemble-polyhaven-environment.mjs <node_modules directory>` containing `@gltf-transform/core`, `@gltf-transform/functions`, `@gltf-transform/extensions`, `meshoptimizer` and `sharp`. Sources are obtained by `python scripts/fetch-polyhaven-environment.py`.

## Additional groundcover (2026-10-06)
- Fern 02: https://polyhaven.com/a/fern_02 — Rico Cilliers / Rob Tuytel, CC0.
- Shrub Sorrel 01: https://polyhaven.com/a/shrub_sorrel_01 — Rico Cilliers, CC0.
- Downloaded glTF 1K files are retained with source URL, size and SHA256 manifests in each asset directory; original API MD5 was verified. Used as illustrative undergrowth, not a surveyed local plant inventory.
