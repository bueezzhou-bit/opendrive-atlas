# Scenario library

For the source-backed Chinese label display, English JSON keys, complete per-case sidecars and bundle export workflow, see [场景标签、中英对照与导出说明](scenario-tagging-20261124.md).

For the approved engineering trait scores, generic simulation/physical recommendations, automatic assessment and JSON export, see [三性与测试方式评估](scenario-assessment-20261125-results.md).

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

## 持久补算统一入口（2026-11-01）

模板具体场景页将“继续适配与评估”和“提交持久补算任务”合并为一个按钮，默认保存输入快照并提交持久任务，不再在本页启动临时补算。范围仍为当前模板、类型与搜索条件的全部分页；完成项跳过，已记录配置优先、缺失配置使用明确填写的补算设置。提交期间禁用重复点击；没有待补算项时禁用入口，参数无效时不提交。

提交成功后显示任务编号及任务中心入口，关闭列表页不影响后台执行。快照保存和提交期间需等待成功提示；进度、暂停/继续、失败重试与结果同步在任务中心操作。页面不将尚未确认提交的任务显示为已执行。

验证：8项相关后台回归通过。隔离浏览器与真实esmini流程验证单按钮、筛选、校验、重复点击保护、设置传递，以及提交后关闭列表页仍完成选中范围的适配和双制动评估、生成结果版本。证据：D:/Atlas-runtime/database-20261101/single-recovery-evidence.json、single-recovery-ui.log、single-recovery-regression.log、single-persistent-recovery.png。

## 具体场景删除

具体场景表格的每行操作提供“删除”。确认后，该记录从有效场景列表、模板数量、批次统计和积累趋势中移除；取消则保持不变。操作列固定在右侧，窄屏仍可使用预览、导出和删除。

删除通过本机数据库的版本校验和事务提交，保留删除标记及原始资源，不等于释放磁盘空间。源模板、地图和已保存项目版本保留。过期补算、任务结果同步和自动归档不能重新收录同一已删除记录；其他未删除场景可继续保存。此入口暂不提供撤销。

后台必须支持 `assetDeletion` 能力，旧服务不会仅在浏览器中执行删除。需先保存当前工作，再更新后台服务。验证使用隔离数据，未删除用户现有场景：616项回归通过；浏览器检查覆盖确认/取消、统计更新、新浏览器同步、过期写回保护及窄屏操作列。证据：D:/Atlas-runtime/database-20261101/delete-full-tests.log、delete-ui.log、delete-ui-evidence.json。


## 四功能单元标准系列

2026-11-24完成隧道、掉头、环岛、匝道四份附件的50个模板和2500例具体场景入库，每模板标称30例、危险10例、边缘10例。标签筛选“四功能单元标准系列”，可在详情核对标准原参数表、配置采样域和本次实际取值；点“场景50”进入具体场景看板。三类为工程模型分类，不表示真实ADS符合性通过。

长回放的泛化参数改为分批展开，保留全部源维度；可点“继续展开参数”访问后续字段，恢复项目时会同时恢复首批之外的已保存配置。完整验证、模型边界、D盘分级场景包和使用步骤见[验收记录](functional-unit-standards-20261123-results.md)。

## 功能单元与多轮自动泛化

2026-11-24完成其余234个功能模板复核，为94个模板补齐940例危险场景；当前284个有效功能模板逐个达到至少标称30例、危险10例、边缘10例，合格具体场景共16345例。保留原有记录和模板标识，5个道闸源场景通过补充运行入口修复。数量、原生执行、可视化、数据保全及模型边界见[本轮检查记录](functional-review-20261124-results.md)。

### 分类分层管理

“管理”窗口先选择自定义、功能场景或道路通行规定场景。自定义选择模板子类；功能场景先选功能大类，再选已建立的模板子类；交规场景先选机动车或无人配送车，再选大类及子类，也可在子类选择器中选择“管理当前大类”。窗口显示完整分类路径及受影响模板数量。

重命名和删除迁移按完整分支匹配，同名分类在不同板块、适用对象或上级分类下互不影响。迁移目标限于同一层级、同一分支；删除仅移除分类并迁移模板，保留原始场景文件、测试项编号、条文依据及归档。功能模板的分类操作不改变主功能单元标识。分类修改通过本地数据库同步，并保留已有分类设置的兼容性。

模板卡片和详情提供“自动泛化”；模板具体场景页提供功能归属、标准标签和最近任务的累计缺口。四步配置后提交持久任务，后台空闲自动执行设置的有限轮数。数量/时间预算均为单轮上限，目标达成提前结束，轮数用尽可追加轮数继续原任务。正式结果自动写入本机数据库，候选和失败项在任务明细中保留。标准化描述另存，原描述与自定义标签保留。功能单元统计入口在自动泛化页；可按主归属或包含关联单元统计、按功能过滤场景列表。详见[流程与实现说明](functional-generalization-design.md)。

## 原坐标预览与版本化交付

### 场景质量复核

在看板的隔离记录或修复版场景行点击「对比修复版」，可以并排查看原始归档和修复版，拖动共享时间轴并核对参数、三性分值、验证依据及归档版本。同一地图文件下可定位两份回放的最大采样位置差。回放缺失时仍可检查场景文件和归档证据。

在看板展开「模板覆盖与质量」，点击单行「质量复核」，或勾选多行后点击「复核所选模板」。在弹窗中选择模板源回放或生成批次，再点击「运行复核」。批次使用当前看板范围内的归档版本。需要复核脱机浏览器副本时，先同步到本机数据库。

通用检查包括场景与地图文件、Catalog 条目、回放完整性、时间戳和基本车辆运动。泊车专项复核检查车身轮廓、换挡时是否停稳，以及跨层样例中车辆高程与坡道、楼层是否匹配。没有适用专项判据的模板可获得通用检查结果。缺少判定输入的检查显示「证据不足」。

复核结果记录规则版本和输入文件摘要，可下载 JSON。打开问题帧时后台重新核对证据指纹。已有独立修订版的原模板会提供入口，场景定义、归档和覆盖口径仍按原版本保留。通过表示对应工程检查满足条件，仿真器兼容性与实车表现需各自验证。

已配对的 XOSC 与 XODR 可以在未手工规划路线时运行原坐标预览。原生执行优先使用 XOSC 中的 Route、轨迹和动作。编辑器参考路径优先取实际执行轨迹，静止时可读取单一声明 Route 的受支持路点。仅有 Init 且能定位行车道时，沿当前车道按主车朝向补一个最多约 50 m 的参考终点。参考终点只用于路线参考，保留 XOSC 原始动作和触发语义。如果当前位置无法可靠匹配行车道，继续按原坐标预览并保留现有坐标。

从「场景预览 → 导入场景包」打开单场景压缩包。支持 ZIP、7z、RAR、TAR、TAR.GZ、TAR.BZ2 和 TAR.XZ。ZIP 由浏览器读取，其他格式使用本机后台的 bsdtar（Windows 使用系统 tar.exe）。加密、分卷、链接以及不安全路径会拒绝导入。场景位置、XODR 和 Catalog 按包内相对路径校验。多个不同场景入口时使用根目录 `scenario.xosc`，否则要求包内只有一个场景入口。包需在 256 MiB 内。地图和 Catalog 通过验证且原生计算成功后载入并播放。跨地图沿路线适配仍使用目标路线。

「场景库总体看板 → 版本化交付」可选择模板范围及基线。基线来自已完成的交付版本，也可登记旧版 JSON 清单。旧清单缺少版本依据时，对同 ID 的场景按变更处理。预览列出新增、替换、保留和从新版移出的场景，再提交后台。每版固定归档与上下文版本和输入快照，持久记录逐例检查点。中断或失败后点「断点续作」，系统按摘要复用已完成的逐例包；最终 ZIP 成功写入后才开放下载。

预览逐例显示通过、失败或证据不足，展开可查看规则版本、输入指纹和检查详情。默认提示；开启「验收有失败项时阻止交付」后，后台在创建任务前拒绝存在失败项的交付。证据不足仍单独显示。新版交付包含验收证据清单，各场景包内附对应的验收 JSON，工程师清单记录同一状态、指纹和文件摘要。历史交付沿用原清单。

每版输出一个 ZIP，包含版本清单、可用 Excel 打开的工程师 CSV 和自包含逐例场景包。逐例包含 XODR、XOSC、必要 Catalog、标签和评估。工程师清单和版本清单来自同一次包校验。交付产物保存于本机数据目录 `deliveries`，与场景库及历史交付分开。交付归档使用 ZIP32，超过容量时可按模板范围拆批。
