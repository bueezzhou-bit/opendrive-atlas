# Curated traffic assets

The current traffic supplement contains a three-lens signal head (1488 triangles), an explicit US STOP panel (28), a neutral rectangular panel (60), and a W-beam guardrail segment (348). PBR normals and metallic/roughness maps remain active. Six shared 1024-pixel PNG textures and four GLBs total 6,376,567 bytes; GLBs require their adjacent `pbr/` directory. File hashes and pinned mirror commit are recorded in `src/web/assets/traffic-assets.manifest.json`.

VR.Space's Street and City Props pack was retrieved from the attributed public AI-Simulation-Unity mirror under CC BY 4.0. Selected components were extracted from serialized mesh data, converted to right-handed Y-up coordinates, and given corrected winding. The original poles were removed to avoid adding poles above signal installation offsets. Neutral sign albedo does not retain the original invented street name. It keeps normal/roughness maps. Explicit US/USA STOP or R1-1 metadata chooses the STOP panel; other signs remain neutral. Signals use static unlit lenses, not an invented runtime phase.

flavio's Guardrail was downloaded from OpenGameArt under the offered CC BY-SA 4.0 option. Adapted GLB and textures carry that same license. The original source files remain available. The thin rail surface renders double-sided. Placements follow supported repeat/local-outline segments, subdividing at 3 m, preserving the source mounting offset and ground endpoints while leaving posts vertical. Unknown and unsupported source objects retain the no-obstructing-placeholder behavior.

Model categories are instanced independently in object/signal groups. Visibility is tested per placement, with a 768-instance/350 m guardrail budget and a 256-instance budget for each traffic model. This is culling and instancing, not mesh-decimated multi-level LOD. Source XODR files are not changed.

Rebuild: `node scripts/fetch-street-assets.mjs`, then `node scripts/convert-street-assets.mjs`. Keep the OpenGameArt source archive extracted under `output/asset-downloads/guardrail/guardrail/` and copy its glTF/bin/textures to `src/web/assets/opengameart/guardrail/`. With the local server running and `CODEX_PLAYWRIGHT_PATH` set, run `node scripts/prepare-street-assets.mjs`, then `node scripts/catalog-street-assets.mjs`. The preparation step uses browser canvas resizing; it does not execute downloaded code. Candidate files are temporary and are not catalog entries.

Validation: `tests/furniture-assets.test.js`, `scripts/verify-traffic-assets.mjs`, and `scripts/verify-viewer-furniture.mjs`. The traffic scene verifies four distinct model files, active normal/roughness maps, independent layers, installation height, slope endpoints and off-screen culling. Desktop artifacts are under `output/playwright/traffic-assets.*` and `furniture-*`. Software-rendered smoke tests do not establish large-map interactive FPS.

## 2026-10-06 object rendering update
- Explicit traffic-light/support-pole names resolve as supports before signal heads; unknown numeric codes remain unresolved.
- Supports use a locally authored 704-triangle GLB with cap, base, anchor nuts and access hatch. This is illustrative geometry, not a Poly Haven scan.
- Traffic cones use the 3dmodelscc0 City Environment Pack CC0 source, with 1K base-color and roughness textures, 656 triangles. Source: https://3dmodelscc0.itch.io/city-environment-pack (verified 2026-10-06). Original source files are retained.
- Source dimensions, heading and mounting offset remain authoritative. New categories use existing instancing/culling. No XODR edits.
- Signal/sign assets now load separate 2K texture variants; original GLBs and 1K textures remain intact. Original downloaded source SHA256 was checked before resizing. New hashes: assets/traffic-update.manifest.json. License remains VR.Space CC BY 4.0.
