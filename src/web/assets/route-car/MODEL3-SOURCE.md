# Tesla Model 3 preview asset

- Model: Tesla 2018 Model 3 by Ameer Studio.
- Original work: https://sketchfab.com/3d-models/tesla-2018-model-3-5ef9b845aaf44203b6d04e2c677e444f
- Author: https://sketchfab.com/uchiha.321abc
- License: Creative Commons Attribution 4.0 International, https://creativecommons.org/licenses/by/4.0/. Verified via the original creator's public Sketchfab model metadata on 2026-10-13; the source GLB also embeds the same author, license and source URI. No endorsement is implied.
- Public download mirror: https://github.com/jamesalmeida/tesla-infotainment/blob/5c11cbb81cf25484a8fef32c597e3be02e78b1fe/public/car-models/tesla-model-3-2018.glb . The repository README explicitly separates this CC BY model from its software license.
- Source file: model3-source.glb, 22,671,680 bytes. SHA-256: D6D78C9BD1BD9C7CA87A07509A2E7B6585995FCBDEC054F297167BA7C15CD878.
- Local derivative: model3-preview.glb, 6,993,588 bytes. SHA-256: 6C25553D59B5429BC19D9C67021F95B0FC3646AA1FA5131760DB0FCC4667040C.
- Changes: source mesh faces reduced from 684,315 to 174,110; textures limited to 1024 px; the two paired axle meshes split into four independent wheel groups. Runtime preserves authored shape proportions, batches compatible materials, normalizes forward to +Z, grounds the tire bottoms, uses front-wheel steering pivots and separate rolling pivots, and lights the existing rear/brake-light materials during braking. Brake hubs/calipers follow their wheel steering pivots without rolling. The original downloaded GLB is preserved byte-for-byte.
- Calibration: uniform length target 4.694 m from the 2017–2023 Model 3 manual, https://www.tesla.cn/ownersmanual/2017_2023_model3/en_cn/GUID-56562137-FC31-4110-A13C-9A9FC6657BF0.html . Measured preview bounds are approximately 4.694 m long × 2.186 m wide × 1.409 m high; these are the artist's mesh bounds after calibration, not certified factory geometry. Do not independently stretch width or height to factory figures.
- Preparation: scripts/prepare-route-model3.py, run with a separate background Blender process. No interactive Blender scene or source map is overwritten. The previous sedan and concept assets are retained as inactive resources.
- Repository contents: the active `model3-preview.glb` and its source model are included. The inactive `car-concept.glb` and `sedan.glb` binaries remain in the local archive and are excluded from Git; their attribution, license and source records are retained.
