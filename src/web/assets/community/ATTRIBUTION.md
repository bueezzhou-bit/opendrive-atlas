# Community environment models

Reviewed: 2026-10-05. These are illustrative environment assets, not surveyed buildings.

| Model | Publisher / author | Source | License declaration |
| --- | --- | --- | --- |
| Residential building lowpoly apartment block | Mixazzz | https://opengameart.org/content/residential-building-lowpoly-apartment-block | CC0 explicitly stated on the asset page; Russian source building, user-selected illustrative residential model |
| Old Chinese Roof House | Freepoly; individual author not listed | https://freepoly.org/library | Publisher describes the library as CC0; no separate per-file license found |
| Chinese Wood Building Store | Freepoly; individual author not listed | https://freepoly.org/library | Publisher describes the library as CC0; no separate per-file license found |
| Old Chinese Restaurant | Freepoly; individual author not listed | https://freepoly.org/library | Publisher describes the library as CC0; no separate per-file license found |
| Chinese four corner pavilion | VVayToyek | https://vvaytoyek.itch.io/chinese-four-corner-pavilion-free | CC0 explicitly stated on the asset page |

Freepoly models retain the downloaded 1K base color, normal and roughness maps. The pavilion has material colors and geometry, but no photographic PBR textures. Illustrative heights are 6 m, 4.5 m, 7 m and 5.5 m respectively; proportions are preserved. These are not measured dimensions.

Original downloads are retained under `output/asset-review/freepoly` and `output/chinese-pavilion.zip` in the local workspace. Geometry LODs and WebP textures are generated with the scripts in `scripts/`. SHA-256, triangle counts and derived file sizes are recorded in `manifest.json`. Publisher declarations are recorded as given, not presented as an independent chain-of-title audit.

Traditional buildings are only placed in the explicitly selected Traditional district environment. They do not replace contemporary housing, schools or hospitals. The pavilion belongs to park scenery.

The user-selected apartment block is placed in residential areas (including residential sites in mixed city districts), uniformly scaled to an illustrative 48 m height. It is not identified as a surveyed Chinese building.

`road-lamps/urban.glb`, `highway.glb` and `residential.glb` are original models generated locally by `scripts/build-road-lamps.py`, not downloaded Poly Haven assets. They include tapered poles, curved arms, anchor bolts, service covers, LED housings, lenses and cooling fins. Their 8 / 12 / 5 m display heights are illustrative, not a lighting engineering specification. Highway uses two arms; city and residential use a single arm. Original Poly Haven lantern files are retained but no longer used as the universal road lamp.
