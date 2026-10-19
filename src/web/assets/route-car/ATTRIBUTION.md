# Route preview vehicle

- Asset: **Car Concept**, Eric Chadwick / Darmstadt Graphics Group GmbH (2024).
- License: **CC BY 4.0 International**. Full license and upstream Khronos logo notice are adjacent files. Attribution is visible in the route-planning panel. No endorsement is implied.
- Source: https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept
- Download: https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CarConcept/glTF-Binary/CarConcept.glb
- Retrieved: 2026-10-12 (Asia/Shanghai).
- SHA-256: C272098089D78C5CD9FD9F24FF50EE8ACF8D932C55F2D55FC10ADB6C8998966B
- Local file: car-concept.glb, 11,778,688 bytes. All textures are embedded; no runtime remote download or account is required.
- Calibration: retain authored glTF metre units; measured length 4.357 m, straightened width 2.338 m, height 1.149 m. These are the concept asset's dimensions, not a claim about a production vehicle. Align front axle to local +Z using named front/rear wheel centers, place origin at axle midpoint and measured tire bottoms. Correct the author's posed front-wheel steering before animating wheel rotation. The source GLB remains unchanged; transforms are applied at runtime.
- Body/interior/glass geometry and texture maps are retained. Runtime optimization batches equal-material meshes; glass transmission is replaced with alpha glass to avoid rendering the entire road network a second time. Contact shadow is local and soft; coarse map-wide directional shadow casting is disabled for this car to avoid jagged shadow blocks on regional maps.
