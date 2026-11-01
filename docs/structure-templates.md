# Source structure templates

The template panel reads `source-catalog.json`: 38 planar junctions, 18 elevated/interchange networks, two ring/underpass assemblies and 13 other structures. The 71 templates comprise 64 Chongqing networks and seven complete CARLA Town01–Town07 parser-test maps. The 2026-10-20 expansion adds 26 source junctions while retaining all 45 earlier template payloads and thumbnails unchanged. Ordinary three-/four-arm roundabouts remain in the custom editor without duplicate library presets.

Cards show source-geometry thumbnails and names. Hovering or keyboard-focusing a card opens a floating enlarged preview; it does not change the selected template or consume parameter-panel space. The popup stays within the viewport, avoids the card on narrow windows, and dismisses on Escape, scrolling, outside interaction or panel deactivation. Top-right delete stores hidden IDs under `atlas.sourceTemplates.hidden.v1` in localStorage. Restore brings them back. Card deletion never removes source files or imported instances. Choose placement, stage, apply and export. After applying, select any member road before Move to transform the whole instance.

## Expanded classification

The full Chongqing scan contains 35,570 roads and 2,833 junction records. Source approach headings infer 854 T, 23 Y, 130 orthogonal four-arm and 49 skew four-arm junction candidates; the remaining 1,777 are not assigned to those four families. These counts describe geometric classification, not certified intersection engineering or driving permissions.

Six planar filters distinguish T, Y, cross, skew, five-or-more approaches, and merge/acute access structures. The added representatives comprise four examples of each of the first five types and six merge/acute access examples. Filtering also separates existing ring/underpass assemblies, elevated/interchange networks, other Chongqing networks and CARLA source maps. `categoryDefinitions` supplies the menu labels/parents, and template `tags` supplies filter membership. Canonical `category` remains unchanged for parameterization and import compatibility; the seven CARLA records retain their independent provenance and license.

Each new template records its source junction ID, complete member roads, the source SHA256, classification evidence and individually listed outer boundary cuts. The source file is read only. Selection audits all 876 eligible candidates with the actual lane route graph: each accepted example has no error diagnostics and one weakly connected component of routable roads. Open outer ports are allowed. The resulting pools contain 279 T, 10 Y, 90 cross, 19 skew, five multi-approach and 138 merge/acute-access examples; diversity, overlap and size checks select the 26 library additions. This does not establish every permitted turn, vehicle clearance or simulator acceptance.

## Source fidelity

Source: `chongqing_10km_repaired.xodr`, 325,106,716 bytes, SHA256 `3330baefe2607ed35c2753345ce8b93ca4c228c9edcfa63e296e561c640c283b`.

Extraction clusters actual looping ramps and complete junctions, adds all members and referenced approaches for each included junction, and retains whole roads. Ring candidates use circular geometry and visual review. Classification combines source names, bridge semantics and reviewed geometry; it is not engineering certification or exact geolocation of every supplied screenshot.

Default templates preserve all original road geometry, lane sections/counts/widths/links, elevations, objects and signals. Included junction records remain unchanged. Only outward road/junction links and corresponding lane endpoint links are removed, recorded individually in `boundaryPorts`. Ports do not connect automatically on placement. Source IDs/audit hashes accompany templates. Import namespaces IDs and writes file/template/road provenance to `atlas.template.source` userData.

The current audit compares complete road XML trees with the original after replaying only listed boundary cuts, and checks every included junction unchanged: 4,498 distinct Chongqing roads and 457 distinct junctions. Existing source imperfections in the earlier templates are retained rather than silently redesigned; the additions reject candidates with route-graph errors or disconnected routable roads.

## Junction parameters

Default values return source XML unchanged. Lane count subdivides each existing driving lane by a factor of 1–4, retaining the original road-to-road movements. Lane identities, section references, road connections and junction laneLink mappings expand together. Accessory lanes retain types and ordering.

Width is a baseline: the median positive source driving-lane width. Width variation and ratios remain proportional. Changing count/width scales plan geometry and longitudinal stations uniformly to preserve relative lane placement. Elevation values are retained with rescaled station coefficients. This changes horizontal extents and grades, as explained in the UI. Independent per-arm counts, lane removal and turn restriction redesign are not provided by this control.

## Reproduction and verification

Run from the project directory:

```powershell
$review = 'output/template-review'
node scripts/index-source-features.mjs chongqing_10km_repaired.xodr "$review/source-index.json"
python -X utf8 scripts/analyze-template-features.py --all --output "$review/full-feature-analysis.json"
python -X utf8 scripts/expand-source-templates.py --work "$review" --candidate-report "$review/all-candidates.json"
node scripts/audit-source-template-candidates.mjs chongqing_10km_repaired.xodr "$review/all-candidates.json" "$review/candidate-quality.json"
python -X utf8 scripts/expand-source-templates.py --work "$review" --quality "$review/candidate-quality.json" --write
python -X utf8 scripts/audit-source-templates.py --report "$review/source-audit.json"
npm.cmd test
```

Choose a review directory on a volume with enough free space. Normal expansion is append-only and idempotent: an already expanded catalog is left unchanged and a different source hash is rejected. To reproduce candidate selection for an already expanded catalog, add `--replace-expansion` to the quality-checked write command; replacement is limited to the explicitly registered additions and protects the original 45 template payloads. `extract-source-templates.py` is the historical baseline generator; do not run it as an update command for the expanded library because it rebuilds the older selection.

`output/template-review/source-audit.json` records source correspondence. Tests cover reference closure, lane counts/mappings after parameter changes, coherent XY/elevation transformation, import and real-interchange group movement. `output/template-review/browser-check.mjs` checks local deletion persistence/restoration, parameters, import/apply/export/move and wide/narrow layouts; evidence is saved beside it. Software-rendered browser checks are not XSD/simulator acceptance or hardware performance measurements.

The 2026-10-20 expansion uses a separate review directory at `output/template-expansion-20261020` (a local junction to D drive). Its candidate-quality/source-audit JSON, browser evidence and final tests are described in the local `test-report-2026-10-20-template-expansion.md`. The original 45 JSON payloads and SVG thumbnails are hash-pinned by a regression fixture.

Verification on 2026-10-08: 101 tests passed; the final import/group metadata changes passed five focused regression tests. The isolated browser workflow passed at 1280 x 850 and 728 x 676, including download of a 12-road parameterized/moved template and import of the 137-road source cloverleaf. The export retains all 12 group and source provenance markers. Source audit passed for all 38 templates.

## CARLA 完整路网资源（2026-10-17）

在“导入模板 → 模板分类：其他”中搜索 `CARLA`，可选择 Town01–Town07。沿用选择中心、加入草稿、更新地图、导出与模板整体移动流程。每个模板保留整个来源文件；未切成任意道路片段，未替换为示意几何。原来的 38 个模板继续保留。

来源是 [CARLA 官方 OpenDRIVE 解析器测试资源仓库](https://github.com/carla-simulator/opendrive-test-files)，固定提交 `5929b67cc414b611b701ad251fe1e6d30f465bba`（2019-06-19）。该仓库自身提供明确的 [MIT 许可](https://raw.githubusercontent.com/carla-simulator/opendrive-test-files/5929b67cc414b611b701ad251fe1e6d30f465bba/LICENSE)，版权归 CVC/UAB（2019）。此处依据该仓库的许可，不能把 CARLA 主仓库代码许可直接套用于其他地图或三维资产。

| 模板 | 道路 | 路口 | 原文件字节数 |
| --- | ---: | ---: | ---: |
| Town01 | 98 | 12 | 498,388 |
| Town02 | 68 | 8 | 616,712 |
| Town03 | 279 | 34 | 2,271,104 |
| Town04 | 242 | 27 | 2,083,394 |
| Town05 | 259 | 21 | 2,884,414 |
| Town06 | 167 | 24 | 2,086,305 |
| Town07 | 234 | 31 | 1,668,844 |

合计 1,347 条道路、157 个路口。原始 XML 合计 12,109,161 字节；模板 JSON 与 SVG 合计约 13.6 MB，不携带 CARLA 引擎、资源压缩包或三维场景。每个模板包含来源 URL、固定提交、原文件 SHA256、原始编号与完整 MIT 声明。默认 XML 与下载文件按字节哈希一致，`boundaryPorts` 为空。导入实例后，每条道路的 `atlas.template.source` 继续保留原始编号、来源、哈希与许可声明，随 XODR 导出保留。

限制：这是 2019 年的官方测试资源，不宣称是当前 CARLA 发布包中的最新地图。来源文件不含 `signal` 交通信号灯记录，也不包含建筑、路灯模型或其他 CARLA 三维资产。完整保留来源不等于来源符合所有工程规范；仍需运行平台路网检查。结构、导入和渲染验证不代表 CARLA/esmini 互操作验收或真实车辆验证。

复现下载与生成：

```powershell
node scripts/import-carla-templates.mjs
node --test tests/carla-templates.test.js tests/source-templates.test.js tests/structure-template.test.js
python -X utf8 scripts/audit-source-templates.py
```

导入脚本锁定提交与七个文件哈希，重复执行替换同 ID，不累加卡片。可用 `--source-dir DIRECTORY` 复用已下载的 `Town01.xodr`–`Town07.xodr` 与 `CARLA-LICENSE.txt`；哈希校验相同。重庆扩充脚本保留独立外部资源条目；当前审计分别核对 64 个重庆源结构与七个完整外部源文件。

本次验证：六项聚焦测试通过；源审计通过；实际 `127.0.0.1:3100` 的独立 Edge 会话验证七张卡片与缩略图、Town05 的加入草稿/更新地图/渲染/导出、259 条道路的 MIT 声明，以及 1440×940、728×676 布局，无页面脚本错误。只验证 Town05 完整 UI 导入，其余六张卡片的完整导入和引用闭合由结果测试验证。证据在 `D:/Atlas-runtime/template-resources-2026-10-17/`；未刷新或修改用户正在编辑的页面。
