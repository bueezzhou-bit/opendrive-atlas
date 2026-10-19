# Scenario display actor assets

The active pedestrian/rider derivatives are `pedestrian-v3.glb`,
`cyclist-v3.glb` and `motorcyclist-v3.glb`. V2 derivatives, all original `*-source.glb` files and
the MakeHuman source inputs remain unchanged. See `sources.json`, `manifest.json`,
`ATTRIBUTION.md` and `CC0-1.0.txt` for provenance and hashes.

The repository includes the active `*-v3.glb` derivatives. The six historical
`pedestrian.glb`, `pedestrian-v2.glb`, `cyclist.glb`, `cyclist-v2.glb`,
`motorcyclist.glb` and `motorcyclist-v2.glb` exports remain in the local archive
and are excluded from Git; runtime loading and V3 rebuilding do not require them.

## Runtime contract

- glTF coordinates: metres, +Y up, +Z forward, X across the actor.
- Ground origin: actual shoe soles for the standing pedestrian and tyre contact
  plane for the two-wheel riders. No auxiliary sphere, ground mesh or
  unmaterialled helper mesh is exported; named transform roots remain intentional.
- Pedestrian clips are `Idle` (6 s), `Walk` (1.2 s) and `Run` (0.8 s), in place.
  V3 Walk and Run each contain **one complete gait cycle** (`cycleCount: 1`),
  retargeted from Quaternius CC0 Walk_Loop and Jog_Fwd_Loop. At reference speed
  the local playback rate is 1.0, giving complete two-step gait periods of
  1.2 s and 0.8 s. V2 remains preserved and contains two repeated cycles; its
  previous 0.5 playback compensation must not be applied to V3.
  Atlas reference speeds are 1.3 and 3.2 m/s; these are engineering display
  animation settings, not measured gait or dynamic calibration.
- Pedestrian skeleton: `pelvis`, `head`, `hand_l`, `hand_r`, `foot_l`, `foot_r`,
  `ball_l`, `ball_r`. The shoe mesh is `shoes01`. The MakeHuman feet are independent
  skeleton roots, so rider preparation explicitly positions them at the ankles.
- Cyclist clip: `Ride`, 1.2 s, including leg motion, pedals and crank. Mechanical
  and body channels are merged into this single clip. The world pose remains in
  place; host code controls trajectory translation and wheel rolling.
- Motorcyclist clip: `Ride`, 1/30 s, a stable held riding pose. It is not a
  locomotion cycle and must not be selected as pedestrian walking.
- Wheel roots: `WheelFrontL` and `WheelRearL`; local +X is the axle axis. Their
  centers are computed from actual tyre geometry, not accessory bounds.
- The cyclist has no helmet or eyewear. The motorcyclist
  has an Atlas-authored full-face shell, eye opening, flush curved visor, chin
  guard/vent, hinges and neck edging; these replace the V2 ellipsoid shells.
  All these pieces follow the head with dimensions baked into geometry.
- PBR materials distinguish blue pedestrian/grey rider clothing, dark trousers, skin, painted vehicle
  surfaces, rubber, saddle leather and metal. Texture data is embedded; prepared
  images are at most 1024 px along either dimension.

## Character appearance and source limitations

The pedestrian is a fictional Asian-appearance derivative of Innerscene's Sam
character. Sam's publisher does not declare an ethnic identity. Atlas uses the
official MakeHuman CC0 `asian-male-young` versus `caucasian-male-young` lateral
and depth head-shape offsets, interpolated onto the rigged character, together
with the official `young_asian_male` UV skin. This changes actual facial geometry;
it is not a skin-color-only relabel. Head/neck height is retained so the macro
target cannot move the chin into the collar. This character does not represent
any named or scanned person.

V3 retains the licensed Sam mesh, rather than claiming to replace it with a
newly downloaded scanned person. It replaces the walk/run motions with the
downloaded Quaternius Standard library, maps anatomical world directions between
the source T-pose and Sam A-pose, positions independent foot roots at the mapped
ankles, and normalizes the stance against actual deformed shoe soles.

The riders combine the licensed Sam body and source bicycle/motorcycle with
Atlas-authored analytic limb poses, gripping hands, full-face motorcycle helmet
and bicycle pedal motion. Animated meshes retain independent transforms during
material batching: `PedalLeft`/`PedalRight` translate while `PedalCrank` rotates.
The bicycle saddle/post are lowered 0.11 m to fit the retained rider's leg reach;
the preparation refuses an unreachable ankle instead of displaying a clamped,
floating shoe. Knees bend in their hip/pedal sagittal planes, palms
use an anatomical basis instead of the oblique wrist-bone axis, and each finger
has a three-part grip. A single hip hinge retains a neutral spine. The supplied
cyclist image is a posture/colour reference: the retained bicycle has straight
handlebars and the grey top is not an exact copy of its hoodie or road bicycle.
These are illustrative display derivatives, not recorded riding biomechanics.
XOSC dimensions, positions, speeds and actions remain the scenario's data;
substitute meshes do not establish collision or anthropometric accuracy.

## Rebuild

Use Blender 5.2 in background mode with automatic file scripts disabled:

```text
blender --background --disable-autoexec --python scripts/prepare-scenario-actors-v3.py
```

`-- --pedestrian-only` or `-- --riders-only` rebuilds the requested subset.
Optionally set `ATLAS_ACTOR_REVIEW_DIRECTORY` to a separate evidence directory to
save intermediate `.blend` files for visual inspection. The process reads local
sources and never downloads or executes third-party scripts. Keep the V2
preparation file: V3 imports its source-reading/material/export helpers.

Official source pages and license statements:

- [Sam locomotion collection, Innerscene CC0](https://www.innerscene.com/tools/library/3d-parts/locomotion-collection-sam-3d-person-animated-dc23800f)
- [MakeHuman system assets, CC0](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html)
- [MakeHuman asset license explanation](https://static.makehumancommunity.org/makehuman/faq/are_makehuman_files_free.html)
- [MakeHuman Asian head macro source](https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/targets/macrodetails/asian-male-young.target)
- [Quaternius Universal Animation Library, CC0](https://quaternius.com/packs/universalanimationlibrary.html)
- [Author's free Standard download](https://quaternius.itch.io/universal-animation-library); the original GLB and included license are preserved in `quaternius-sources/`.

Asset-selection evidence and rejected/blocked alternatives are recorded in
`docs/actor-asset-research.md`. Visual review is not motion-capture or dynamics
validation.
