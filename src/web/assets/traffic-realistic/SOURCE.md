# Traffic light head

- Source: Traffic Light, donated by Needle for Khronos glTF testing.
- Repository and license declaration: https://github.com/KhronosGroup/glTF-Test-Assets-Interactivity/tree/main/Models/TrafficLight
- Download: https://raw.githubusercontent.com/KhronosGroup/glTF-Test-Assets-Interactivity/main/Models/TrafficLight/glTF-Binary/TrafficLight.glb
- License: CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ . Attribution: Needle. Local modifications remain credited; no endorsement is implied.
- Retrieved: 2026-10-13.
- Original: traffic-light-source.glb, 1,717,668 bytes, SHA-256 CA9D01A61C9511EBD5AF8F1FA1B823D22437C45BA515AE1E90D74176297E0B35.
- Display derivative: traffic-head.glb, 518,732 bytes, SHA-256 346314EDD1DD39590DCC8FC402029223F8E5D4096AC038205BEFD6EB0F1FB627.
- Changes: extract a single detailed housing and three dark lenses, remove unrelated scene elements and poles, compact embedded buffers/textures, and calibrate the visible face to +X. Source geometry and textures are retained for the extracted head; original GLB bytes are preserved.
- Placement: use the XODR mounting zOffset and head height, with the existing source-reference heading + hOffset + orientation handling. '+' faces oncoming increasing-s traffic; '-' faces the opposite traffic. Signal phases are not present in the road source, so no timed red/yellow/green state is invented.
- Traffic sign geometry and label textures are locally authored in viewer-traffic-signs.js. The resolver supports explicit semantic names, selected DE/US catalogs and the documented TAD Sim CN codes, https://github.com/tencent/TAD_Sim/blob/main/simapp/map-editor/src/config/signalBoard.ts . Unverified CN legacy codes (e.g. 200/205) remain neutral and display their source code. A speed value is never fabricated.
