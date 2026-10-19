# Dynamic scene actor assets

The original downloaded GLBs are preserved as `*-source.glb`. Innerscene explicitly publishes the six source pages below under CC0-1.0. The pedestrian source identifies a MakeHuman-based character; MakeHuman assets are CC0. These are display replacements, not claims that their geometry matches every XOSC bounding box.

| Display model | Original asset and publisher |
| --- | --- |
| SUV | [Sage five-door crossover SUV — Innerscene](https://www.innerscene.com/tools/library/3d-parts/sage-five-door-crossover-suv-1db314ad) |
| Box truck | [7.5 t class box truck — Innerscene](https://www.innerscene.com/tools/library/3d-parts/7-5-t-class-box-truck-with-roll-up-door-12baea66) |
| City bus | [12 m low-floor city bus — Innerscene](https://www.innerscene.com/tools/library/3d-parts/12-m-low-floor-city-bus-8e3c7229) |
| Bicycle | [City bicycle — Innerscene](https://www.innerscene.com/tools/library/3d-parts/city-bicycle-58a2a324) |
| Motorcycle | [Sport motorcycle — Innerscene](https://www.innerscene.com/tools/library/3d-parts/sport-motorcycle-e21e8303) |
| Legacy pedestrian and riders (preserved) | [Relaxed walk Jordan — Innerscene](https://www.innerscene.com/tools/library/3d-parts/relaxed-walk-jordan-3d-person-animated-7ab9479d) |
| Current v3 pedestrian and rider body (v2 preserved) | [Sam locomotion collection — Innerscene](https://www.innerscene.com/tools/library/3d-parts/locomotion-collection-sam-3d-person-animated-dc23800f) |
| Current v3 walk, jog and idle motion | [Universal Animation Library Standard — Quaternius, CC0](https://quaternius.com/packs/universalanimationlibrary.html), downloaded from the [author's itch.io page](https://quaternius.itch.io/universal-animation-library). Original GLB and supplied license retained under `quaternius-sources/`. |
| Current v3 Asian facial geometry and UV skin | [MakeHuman CC0 system assets](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html), Asian/Caucasian male head macros and base mesh from the [official MakeHuman repository](https://github.com/makehumancommunity/makehuman) |

The cyclist and motorcyclist combine the licensed bike and human sources. Atlas authored the analytic seated rig, full-face motorcycle helmet, hand/foot contact pose and pedal cycle; these are illustrative animations rather than recorded riding motions. The cyclist has no helmet or eyewear. No externally downloaded helmet or complete cyclist/rider model is claimed. Derivatives normalize the forward axis to glTF +Z, retain metre proportions, center the footprint, place the base on the ground, group wheel assemblies, batch static meshes by material while retaining animated pedals, and resize large textures to 1024 pixels. The bicycle's adjustable saddle/post are fitted lower by 0.11 m for the rider. Legacy preparation files are preserved; current preparation is `scripts/prepare-scenario-actors-v3.py`, importing V2 helpers. Original/derived hashes are in `sources.json` and `manifest.json`.

The current fictional Asian-appearance character is an Atlas derivative, not a declared identity of the original Sam model. It applies actual MakeHuman CC0 lateral/depth facial-shape offsets and the official Asian male UV skin. Original source GLBs, macro targets and skin files are preserved; only prepared copies are changed. V3 Walk/Run contain one full cycle, using Quaternius motion; V2's preserved clips contain two repeated cycles. Atlas display cadence is 1.2/0.8 seconds at reference speeds 1.3/3.2 m/s. These are engineering animation assumptions, not publisher or measured physiological calibration. See `README.md` for the complete runtime contract.

The sedan uses the existing [Tesla Model 3 by Ameer Studio, CC BY 4.0](../route-car/MODEL3-SOURCE.md), with its original attribution and preserved source. Source XOSC control-point offsets are retained for scene actors. Vehicle dimensions and collision semantics remain those of the scenario; a substitute display mesh does not establish collision accuracy.

[CC0 1.0 legal code](https://creativecommons.org/publicdomain/zero/1.0/legalcode).
