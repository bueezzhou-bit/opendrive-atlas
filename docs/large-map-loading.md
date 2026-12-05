# Large-map loading diagnosis

2026-10-07, `chongqing_10km_repaired.xodr`: 325,106,716 bytes, 35,570 roads.

- Parsing and unchanged 5 m sampling completed with 6,110,856 surface vertices (below the existing 12 million safety limit), producing 244.6 MiB of typed geometry buffers.
- The search list compared each draft road against the entire loaded road array, twice at completion. Replaced the quadratic membership checks with a Set and removed the duplicate refresh.
- Mesh production now waits for a receiver acknowledgment. Batches are limited to 200 roads or approximately 100,000 surface vertices (a single road remains atomic). Rendering during loading is capped at five frames per second; normal rendering resumes afterward.
- Skip building ground-search grids and outline reference samples when no source furniture needs them. Source geometry, sampling distance, source file and export data are unchanged.
- Mesh-consumer failures now reach the loading error handler, and stale batches cannot update a newer import.

Isolated Edge/SwiftShader browser, same 1242 × 760 viewport:

| Metric | Before | After |
| --- | ---: | ---: |
| App-reported load time | 148.6 s | 87.4 s |
| Longest observed main-thread task | 45,473 ms | 1,497 ms |
| Loaded roads | 35,570 | 35,570 |
| Uncaught page errors | 0 | 0 |

Evidence: `output/playwright/large-map-{baseline,optimized}.json` and screenshots; runner `large-map-check.mjs`. This is a single software-rendered comparison, not hardware FPS certification or a guarantee for all larger files. Original intermittent load failure was not independently reproduced; the completion freeze was reproduced. Safety limits remain, and single unusually complex roads can still cause a long task.

## Georeference calibration

Each dialog session retains one worker, the parsed input roads and native plan geometry. Opening the point picker and running refinement reuse that data. After refinement, the worker projects and transfers the changed layer. The overview batches road outlines when detail falls below screen resolution. Zooming in restores road surfaces, lane lines and objects. Pickable lines reuse their canvas paths and retain their original snapping coordinates. All fitting and export operations use the original input geometry.

A controlled run with two real OpenDRIVE inputs of 24.23 MiB each, 1,200 roads per input, used the default 1,000 m search range. The editable copy's projection origin was deliberately shifted. Node timings from one run per version were 56.82 → 29.98 s for parse, fit and plan generation, 15.68 → 1.51 s to prepare pickable lines and 46.62 → 4.12 s for point refinement and its overlay. Both versions produced identical fits, residuals and exported bytes. Project import read back 1,200 roads, 122 junctions and 244 junction connections. The experiment verifies numerical parity for the tested geometry and controlled shift.
