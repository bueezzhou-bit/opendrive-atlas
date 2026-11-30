# Controller recording templates

The original `esmini-swarm` template contains a `TrafficSwarmAction`, which dynamically creates and removes vehicles driven by controllers. The editable import/road adaptation pipeline deliberately rejects this controller-driven source. Its retained native recording is independently replayable and does not enable the original controller in the editor. Missing maps or Catalog files are not the cause of this restriction.

## User workflow

1. Open the template details and expand **实录转轨迹副本**.
2. Select the actors to retain. The default is the Ego plus the closest actors by minimum observed XY distance, up to 32 actors. The existing editor limit is 64, including Ego. The panel explicitly reports selected and total actors; unselected vehicles are excluded from the copy.
3. Click **另存可导入轨迹副本**. The original remains unchanged; a local source template is saved with the original map and inline entity definitions. It records the source template ID, recording file, selected names, total actor count, duration and `liveController: false`.
4. Select the new **实录轨迹副本**. The original editor must have a loaded map and a planned route before importing. Check that the route is long enough for the recorded motion and inspect any road adaptation warnings.

The copy uses standard timed `FollowTrajectoryAction` and visibility events, including late creation and disappearance. Missing actor poses are represented only as invisible retained poses. It contains neither `TrafficSwarmAction` nor external controller code. It does not regenerate traffic, retain controller responsiveness or reproduce reactions to changes in the Ego path. These limitations also apply if the user subsequently generalizes the frozen trajectory.

## Verification, 2026-11-12

- Original swarm recording: 204 distinct actor records across its lifetime, not 204 simultaneously present vehicles.
- Default copy: 32 actors, 60.01 s; native esmini 3.9.0 replay naturally ended with 1,202 frames.
- Compared 13,566 visible poses against the source recording: maximum positional error 0.01994 m. All 24,898 checked absent-actor samples remained hidden.
- Browser validation exercised subset selection, conversion, local template save, library reload, native execution and historical replay; import was enabled for the generated template. This check did not replace the user's current editor or run the original live controller.
- Isolated evidence: `D:/Atlas-runtime/swarm-template-Sl92Gh/report.json`, `snapshot.xosc`, `native.json`, `conversion.png`, `snapshot-replay.png`. The final browser check also asserts the actor list has a usable multiline height.
- The production D-drive database was not populated with test copies.
