# Scenario library

The library follows the Atlas editor's typography, brand glyph, colors and 62 px header. The former built-in-example select is now a library button. Following the user's density correction, the selector now controls actual card size (compact/standard/large), not page quantity. Compact is the default; columns adapt to viewport width. Cards reserve half their height for the schematic and half for description, tags and actions. Desktop compact/standard/large heights are 256/280/312 px, and narrow-screen heights are 264/288/320 px; the taller schematic means fewer complete rows fit at once. The sidebar is 150 px and the footer 38 px. Pagination is an independent 48-row rendering window, preserving all records and selections. Narrow windows adapt to one column.

The shell fills the viewport without document scrolling. Only the focusable card-results region, including its pagination, scrolls vertically; the header, category area, search/filter controls, result count and footer stay fixed in their layout tracks. Filtering and page changes reset only this region. Wheel scrolling is contained, and keyboard PageDown works when the region is focused.

Free-text search intersects category/readiness filters and comma-combined tag queries. Generated descriptive facets are road environment, participants, Ego behavior, target behavior and other elements. Source configurations are evidence: a signal controller is not blindly called green, and conditional speed actions are not proof of safe yielding. Curated descriptions for inspected examples remain source bounded. Details let the user persist edited descriptions, structured tags and category assignments independently of original XML; custom categories can be added.

The first snapshot contains 43 supplied esmini v3.3.1 scenarios plus the retained ASAM signalized T intersection. Twenty-four entries pass the current source/dependency import gate. This is an import-readiness gate, not execution certification. No custom controller restriction is bypassed to inflate the available count. Original XML is unchanged; files and hashes are listed in `src/web/assets/scenario-library/index.json`. See the scenario attribution file for licenses.

The library sends only a template ID to its originating editor using same-origin `postMessage`, a per-opening random session and the exact popup window identity. The editor re-reads its own index or local template record, fetches and inspects the source before replacement, supplies original XODR/catalogs, enters parameter editing, and retains the current target map. Busy/pending edits reject imports. Replacing an existing scene asks for confirmation; cancellation leaves the scene intact. A standalone library page explains how to open from an editor before importing. No durable task session or cross-device behavior is implied.

Thumbnails use actual map surfaces, lane markings, traffic-light locations and resolvable Init positions/heading arrows. Details asynchronously run supported builtin sources with the existing local native service, then animate sampled states, executed trajectories and signal colors. Saved adapted templates replay their stored states directly, without executing the original source again. Playback has pause and seek controls, is cancelled on dialog close, and caches only a small number of runs. Map meshing occurs in a disposable worker; static geometry/trajectories are cached per canvas so animation does not rebuild them every frame. Canvas coordinates track card aspect ratio without distortion. Unsupported/failed native sources keep explicit status and source schematics instead of invented motion. The ImageGen design illustrations are not scenario evidence.

The editor's Save as Scenario Template button is enabled only for a current applied run without pending edits/conflicting work. A named template stores the adapted dense timed XOSC (including exported signal timing), linked current map, descriptive metadata, road preview and a smaller replay copy. Preview sampling retains jumps, signal changes and visibility transitions; exported XML retains dense samples. Export/meshing runs in a worker. Source files and the target map stay unchanged. Saving succeeds only after the IndexedDB transaction commits. Local templates, custom categories and metadata overrides use a separate `atlas-scenario-library` database and update other library pages through BroadcastChannel. They belong to the current browser and exact site origin; they are not filesystem-installed builtin assets or cross-browser synchronization. Browser/site-data removal removes this local library data; existing package export remains the portable backup mechanism.

The filter toolbar also has Add Scenario Template for external XOSC files. The addition dialog collects category/name/description and the five structured tag facets. It first tries the existing local dependency matcher, then allows explicit source-XODR/catalog picks or a user-selected dependency directory. Existing scoped/transitive catalog resolution validates selected entries on an XML copy; original scenario/catalog bytes remain stored unchanged. XML/catalogs are bounded at 8 MiB each and 16 catalogs. Catalog documents cannot be submitted as scenarios; DTD, external entities and include are rejected. Source scenes without complete dependencies can be retained as visibly ineligible records, while ready ones can be imported into the originating editor with their stored catalogs. The preview worker builds source-map geometry, initial placements and explicitly declared world-coordinate polylines; this is not execution evidence. Ready source-template details use the normal native replay path. Automatic dependency/preview updates preserve metadata already typed by the user. The dialog's body scrolls independently with save/close controls kept visible.

Rebuild: `node scripts/import-scenario-library.mjs <esmini resources directory>`.

Validation: `npm.cmd test`; isolated real-browser pagination/filter/layout/detail/import/cancel checks. Screenshots and the execution report are documented in `docs/test-report-2026-10-28-scenario-library.md`.

## 模板下的具体场景与统计

- 新生成的最终结果自动归档到来源模板；手动导入的源场景会建立本机模板。源场景本身不计入具体测试场景。
- 场景卡片的“场景 N”进入模板下的列表，可按标称、危险、边缘筛选、查看关键参数并导出单个场景包。
- “模板统计看板”复用泛化结果详情的参数覆盖、分布、联合分布和风险统计，仅分析该模板的归档记录；“总体看板”汇总所有模板及各类型场景数量。
- 归档保存源/目标地图上下文、配置后的 XOSC、适配 XOSC、压缩回放及分析证据。不同模板、地图和源版本分别记录，重复归档按稳定资产 ID 更新。
- 历史页面结果可点击“归档到场景库”补存。归档不删除现有记录，主页面删除结果也不删除场景库档案。
- 数据在当前浏览器、当前站点的 IndexedDB 中；localhost 与 127.0.0.1 属于不同站点。清除站点数据会丢失归档，重要场景请导出。尚未实现跨机器项目包、后台断点续跑及归档条目直接返回编辑器。
- 单模板详情沿用现有单次分析 10000 项边界，超出时明确报错，不截断；总体数量仍可汇总。


## Inventory summary and accumulation timeline (2026-10-29)

The overall dashboard separates functional templates from concrete test scenes. Only the two totals receive large numerals; templates with results, adapted scenes, the nominal/danger/edge split and pending/failed statuses use compact inline text. The template-scoped page uses the same layout and limits both counts and the chart to that template. At 1242 by 676, the summary is about 78 px high and the complete trend panel is visible above the table controls; narrow screens stack the groups. Table search/type filters affect the table only and do not redraw or re-scope inventory totals or timeline selection.

Five independently toggleable step curves show functional templates, concrete scenes, nominal scenes, dangerous scenes and edge scenes. The time selector supports record time, days and months; daily/monthly buckets and displayed dates use UTC+8. Hover and keyboard Left/Right/Home/End inspect counts at a time point. Source rows are excluded and stable archive IDs are deduplicated consistently with the summary. Re-adaptation changes status without adding a scene or changing its generation time.

Local template save dates and concrete scene generation dates are used where present. Builtin templates have no historical library-entry date. Their first actual observation is persisted atomically under the `timeline-observations-v1` setting in the existing library IndexedDB; later observations do not retimestamp them. Historical counts before that baseline remain unknown, rather than fabricated zeroes. The source XOSC FileHeader date and filesystem timestamps are not used as library-entry dates. Subsequent undated additions receive their actual first-observed time. The note exposes this distinction, with full methodology on hover. A first observation is shown as a point rather than a manufactured growth curve. If the observation ledger cannot be saved, summary/list functions remain available while the curve reports the error.

The timeline groups the currently retained records by creation or first-observation time; it is not a historical record of deletions. Adding or archiving templates refreshes open dashboards through the existing library/asset BroadcastChannels. Observation writes do not broadcast, avoiding a refresh loop.

Validation uses isolated browser storage and explicitly synthetic archived scenes, not the user's results. Evidence and screenshots are under `D:/Atlas-runtime/library-dashboard-20261029/`; domain tests cover time semantics, deduplication, source exclusion and UTC+8 boundaries. These checks do not validate simulator or scientific scenario outcomes.


## 模板与大类的手动管理（2026-10-29）

- 侧栏“管理”打开大类管理：可以重命名，或选择迁移目标后删除大类。包括已删除模板在内的原组成员同步迁移，描述、标签和源文件保留；不允许与已有大类重名或将“全部模板”作为实际大类。
- 卡片右上角和详情底部提供“删除”按钮。只有用户点击并确认后才从本机列表移除；依赖不完整或示意图不可解析不会触发自动删除。
- 列表上方的“已删除”入口可以恢复模板。内置资源、本机导入记录及已归档的具体测试场景都保留，删除不是清理磁盘文件或清除归档。原始 XML / XODR / Catalog 文件不受影响。
- 有归档结果的已删除模板在看板中标为历史模板，仍可查阅场景列表和统计；功能总数明确区分在库与历史。恢复后回到当前所属大类，不复活已经删除或改名的大类。
- 管理数据仍在当前浏览器、当前站点的 IndexedDB。一次大类迁移在同一事务中读取最新分组并提交，成功提交后才通知其他页面。失败回滚，不留下部分迁移；旧页面不能写回已删除的大类。
- 删除当前所选模板会同步清空选择并禁用导入。编辑器在异步读取模板后再次检查该模板仍在库中，避免旧页面把已删除模板导入。
# 归档场景继续适配与评估

在模板的“具体场景”页面，右上角提供“继续适配与评估（数量）”；窄屏缩写为“补算”。按钮针对当前类型和名称/批次搜索筛选的全部分页，不局限于当前100行。总体看板不直接启动跨模板补算。

- 已适配且保存了当前双制动证据的项跳过；已适配、有可读轨迹但缺评估的项只补双制动。轨迹损坏或缺失时，使用归档源XOSC、目录、原地图、目标地图及原路线重新执行、适配和评估。
- 场景自身制动配置优先，其次使用同一归档上下文和批次内一致的已记录配置。旧归档确实缺失时使用页面“补算设置”中的显式默认值：全力8 m/s²、反应延迟0秒、沿路线、不缩放、自动识别主车、XOSC时长（未知时30秒），均可在启动前调整。3 m/s²对照固定。新归档保存执行设置，未开始计算的标称项也保存制动模型。
- 后台并行受实际capacity接口限制，默认2路，可选1–4路。地图上传及执行遇到后台占用时等待重试，最多约180秒；可取消，不把短暂占用直接当作场景错误。
- 成功结果逐项原子写回原资产ID和批次，更新列表与统计；失败保留原输入和错误，可再次点击继续。适配/评估完成不代表危险或边缘指标达标；按原目标重新检查，并明确显示“指标未达标”。旧人工确认保留为历史，不自动继承到新证据。
- 更新前重新读取版本；若编辑器或其他页面已经修改记录，不覆盖新内容。旧页面未写版本号时还会比较输入、已有适配XML及其他场景元数据。浏览器Web Lock阻止多个场景库页面重复开启补算。
- 补算属于当前页面的异步任务，不是持久后台任务中心。关闭页面会中止未完成项，已写回项保留；之后重新进入列表可再次继续。不会自动启动用户真实归档的补算或刷新其他页面。

- 2026-10-30 新增“提交持久补算任务”：保存模板归档快照后交由服务端执行，关闭页面仍继续。任务中心支持暂停、继续、重试、执行台账和结果同步；原“继续适配与评估”仍是页面任务。详见 [项目版本与任务中心](project-versions-and-tasks.md)。


### 场景库导入前置条件（2026-10-31）

从场景库向主页导入模板时，主页须已加载目标道路地图并完成主车路线规划。缺少地图或已规划路线时，场景库弹出对应提示，保持选中模板和主页原场景不变。异步读取模板后、替换源场景前再次核对目标地图和路线；目标发生变化则拒绝本次导入。此条件适用于场景库底部及详情中的导入入口，不改变手动导入本地 XOSC 的既有流程。
