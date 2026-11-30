# Project versions and persistent tasks

## User workflow

The editor header opens **项目版本** and **任务中心**. Save after applying or cancelling scene/trajectory changes. Map drafts are included. Versions are immutable snapshots with a project ID, version ID, parent version, name, label and timestamp. **另存新项目** creates an independent project.

Snapshots include working/draft XODR, draft catalog and history descriptions, route/stops, applied XOSC, source XODR and Catalogs, participant/signal settings, dimensions/constraints, confirmed source evidence, generated entries, compressed replays and associated template archives. Custom glTF/GLB original files, companions and GIS feature bindings are included. Stock application models and the native engine remain installation dependencies; online tiles and GeoTIFF caches are not bundled. Previous undo states and browser folder permissions are not portable.

**导出项目包** downloads a self-contained ZIP. **导入项目包** verifies it and creates a new project identity without replacing existing versions. **恢复** replaces editor contents only after confirmation. Templates, contexts and concrete assets restore under a fresh namespace, retaining the existing library. Failed library writes roll back only the new namespace. Historical human admission decisions are not automatically renewed. The editor's existing replay cache budget still applies to restored collections.

## Persistent execution

After source adaptation and boundary confirmation, **提交到持久任务中心** saves the input version and submits the selected nominal/danger/edge operation. The template concrete-scene page also offers **提交持久补算任务**, which snapshots its filtered archive inputs, maps, routes and settings. Existing page-owned calculation controls remain available.

Stages are preparation, native execution, adaptation, dual-braking evaluation and persistence. Native and adapted runs are durable checkpoints. Pause/cancel abort active work while retaining completed items/artifacts; continue/retry skips successful stages. Failed/unqualified attempts remain in the execution ledger. Closing the browser does not stop execution. After an abrupt server restart, jobs show `interrupted` and require explicit **继续**. One batch is scheduled at a time. Independent nominal/recovery items use 1–4 lanes bounded by native capacity. Danger/edge search remains sequential because each proposal depends on prior evaluation feedback.

Automatic **重试失败项** processes the persisted set of failed item IDs only, including when cumulative goals have already been reached. It does not sample new candidates to fill the remaining round budget. Use **追加轮数** for further generation. **仅重试结果发布** retries missing qualified SQLite archives and the result version, reusing saved execution/evaluation outputs. Recovery durably normalizes each running item checkpoint before waiting for explicit continuation, so a second restart does not strand old running items. See [the lifecycle audit](task-lifecycle-audit-2026-11-13.md) for real-engine and browser evidence.

Completion creates a new result project version. **打开结果版本** highlights it in the version picker. **同步到场景库** transfers completed outputs to this browser's library. Recovery uses optimistic archive-version checks: changed/deleted local records are reported and preserved. Stable generated IDs make repeat synchronization idempotent. Only qualified danger/edge outputs enter the final list; all other attempts stay in the ledger. Execution completion and admission qualification are distinct counts.

A result project ZIP includes archived outputs and an execution-ledger snapshot. It does not migrate an in-flight native process or live scheduler checkpoints. Restore the project on another installation and submit further work there.

## Storage and interfaces

Production startup uses `ATLAS_DATA_DIRECTORY`, defaulting to `%LOCALAPPDATA%/OpenDRIVE-Atlas/data`. This server-side directory survives browser storage clearing. Keep it for installation backup, or export project ZIPs for portable versions. Browser archives remain origin-specific until synchronized/restored.

`createAtlasServer({dataDirectory:null})` disables these APIs for existing isolated tests. Integration tests supply an owned temporary directory and never start user jobs. The production CLI enables the APIs; `/api/health` reports `projectVersions` and `persistentTasks`.

- `GET /api/projects`: small version metadata sidecars.
- `POST /api/projects/blob`, `POST /api/projects/versions`: streamed resource upload and immutable manifest publication.
- `GET /api/projects/:project/:version`: encoded manifest.
- `GET /api/projects/:project/:version/export`, `POST /api/projects/import`: project ZIP.
- `POST /api/tasks`, `GET /api/tasks`, `GET /api/tasks/:id`: dispatch/list/stage details.
- `POST /api/tasks/:id/pause|cancel|resume|retry`: lifecycle.
- `GET /api/tasks/:id/results`, `GET /api/tasks/:id/ledger`: synchronization payloads and NDJSON attempt history.

SHA-256 blobs deduplicate content. Each changed task item writes an atomic checkpoint rather than rewriting the whole batch; events append to an NDJSON ledger. Worker threads handle sampling, adaptation and evaluation, sharing the existing bounded native service. Resource hashes are checked before use. ZIP import rejects traversal, duplicates, symlinks, overlapping ranges, encryption, ZIP64 and unsupported methods. CRC, expanded size, declared file set and SHA-256 must agree. Invalid imports cannot publish a partial version; validated but unreferenced blobs may remain for reuse.

Budgets: 512 MiB/resource, 128 MiB manifest/artifact metadata, 10,000 referenced resources and 2 GiB/project snapshot, 2.2 GiB incoming ZIP, 30,000 associated archive records and up to 10,000 candidates/task subject to existing domain budgets. These protect resources, rather than recommending batch sizes. Versions/checkpoints are not automatically deleted.

## Editor adjustments

Per-lane edits modify only the selected raw laneSection/side/lane opening-tag `type` and `level`, preserving IDs, links, width polynomials, markings and extension bytes. Raw singleSide definitions remain explicit. `walking`, `shared` and `slipLane` require OpenDRIVE 1.8; earlier maps are not silently upgraded. `stop` means an emergency stopping lane, not a stop-line marking. A map update invalidates route-dependent state through the existing workflow. Original files are preserved; XSD conformity is not certified by this editor.

Waypoints scroll within a 220 px list; focus buttons reuse the existing map-origin coordinate transform. Generalization result containers occupy their full available width.

## Verification boundary

Regression tests, isolated browser checks and pinned esmini smoke runs validate application behavior. They do not prove physical collision accuracy, real-road safety, XSD compliance or interoperability with untested simulators. See the dated test report for evidence.
