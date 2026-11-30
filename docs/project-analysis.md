# OpenDRIVE Atlas 项目全景解析

解析日期：2026-11-16。基准为本机当前工作目录，包括已修改及未提交文件，不等同于 Git 已发布版本。本文整理产品、架构、代码职责、执行链路、数据契约及维护重点；没有移动业务文件、重构源码或操作用户任务。

## 1. 项目是什么

Atlas 是面向自动驾驶仿真场景工程的本地单用户工作台。核心价值是把道路数据、车道路线、动态场景、参数泛化、风险证据和可恢复任务接成一条工作链，而不是只提供 XODR 三维查看。

目前可以按三个工作层理解：

- 环境构建层：读取和编辑 OpenDRIVE、转换 OSM、道路与路口结构模板、GIS 配准及三维检查。
- 场景生产层：导入 OpenSCENARIO 及依赖，调用 esmini 计算源动作，将轨迹适配到目标路线，编辑和导出。
- 数据积累层：按功能、能力和自动化等级配置自动泛化，保存运行与风险证据、正式归档、项目版本及任务检查点。

它具备场景工程和模型评估能力；几何碰撞、双制动分类、本地 HMI/V2X 状态输入不能直接证明真实自动驾驶系统能力或法规符合性。

## 2. 当前规模与统计口径

本次自动盘点见 [机器可读清单](project-inventory-2026-11-16.json)，逐文件导航见 [模块索引](project-module-index.md)。统计范围为 `src/domain`、`src/server`、`src/web`、`scripts`、`tests` 的 JS/MJS/Python/HTML/CSS，以及 `src/server.js`；排除资源库、vendor、输出及缓存。行数按物理行计算，代码中存在较长的压缩行，不能据此判断复杂度或质量。

| 分区 | 文件数 | 物理行数 | 主要职责 |
| --- | ---: | ---: | --- |
| 领域模块 `src/domain` | 131 | 7,958 | XML、路网、几何、路线、场景、泛化及风险规则 |
| 后端及入口 | 25 | 1,155 | HTTP、原生计算、持久化、任务调度与本机运维 |
| 页面及浏览器模块 | 152 | 8,370 | 九个页面、交互、Three.js、Worker 和浏览器存储 |
| 工程脚本 | 86 | 5,810 | 启动、资源加工、模板生产、发布与校验 |
| 测试 | 164 | 7,244 | 领域、服务、资源、安全边界与恢复回归 |
| 合计 | 558 | 30,537 | 快照数量，不包含第三方库和素材源码 |

最初盘点时已有 108 个受 Git 跟踪文件发生修改，另有大量未跟踪文件。这意味着本机工作状态与现有提交存在明显差距；当前能力不能直接以旧提交、旧发布包或旧文档为准。

### 场景库不能只看一个 index.json

`src/web/scenario-library-data.js` 将基础索引、五类补充索引和本机模板合并，再叠加本机元数据与删除标记。本次仅针对随工作目录保存的六份静态索引读取，得到：

| 静态来源 | 条目数 |
| --- | ---: |
| 基础场景 `index.json` | 44 |
| 道路规则 `road-rules/index.json` | 111 |
| 标准功能 `functional-standards/index.json` | 44 |
| 功能扩展 `functional-expansion/index.json` | 6 |
| 功能矩阵 `functional-matrix/index.json` | 131 |
| 专项能力 `functional-capabilities/index.json` | 24 |
| 总条目／唯一 ID | 360／360 |

这 360 项是静态输入模板，不包含 SQLite/IndexedDB 中的新增本机模板，也未扣除用户删除或隐藏项，更不是正式具体场景数量。旧材料中的 205、336 等数字属于各自时点与范围；不能用它们代表当前运行界面。16,800 例是既有汇报中的计算规划量，不能当作当前数据库实测结果。

当前 `src/domain/data/functional-framework.json` 保存 43 项功能单元、231 条能力来源记录、18 个产品和 774 条产品关系；旧 `functional-units.json` 的 41 项继续承担历史兼容。`scenario-tags.json` 有 816 条标签记录。这里只报告文件记录数，不声称这些能力均有完整测试输入或均已通过验证。

## 3. 技术方案与运行边界

| 部分 | 当前实现 | 对维护和使用的影响 |
| --- | --- | --- |
| 前端 | 原生 ES Modules、HTML、CSS、Three.js | 无 React/Vue 构建链；模块可由本地服务直接加载 |
| 后端 | Node.js 原生 HTTP、文件系统、Worker Threads | 路由与业务边界由工程自身实现 |
| 数据库 | Node 内置 SQLite，WAL 与显式事务 | 本机目录是长期数据资产，浏览器缓存不能替代备份 |
| 几何和格式 | 自有 XML/路网/轨迹领域模块 | 保留源结构、坐标和引用关系是重要契约 |
| 原生动作 | Python ctypes 调用 esmini 3.9.0 DLL | 当前执行链依赖 Windows x64 与 64 位 Python |
| 地理与栅格 | proj4 2.22.0、geotiff 2.1.3 | 地理转换与外部影像有独立依赖和网络边界 |
| 三维 | Three.js 0.179.1、本地模型及 LOD | 模型、纹理与许可证随部署保存 |
| 测试 | `node --test` | 无需额外测试框架；部分测试涉及真实原生内核 |

版本依据为 `package.json`、`vendor/VERSIONS.json` 和 `vendor/scenario/manifest.json`，没有查询最新上游版本。`package.json` 没有 npm dependencies/devDependencies，所需静态库随工程提供；这不代表工程没有第三方运行依赖。

默认运行 Node.js 24+，本机端口 3100；启动器运行监督进程，服务默认监听 IPv4/IPv6 回环。Dockerfile 仅提供基础 Node 服务形态，不能据此推断 Linux 容器支持当前 esmini Windows 执行链。

## 4. 总体架构

```mermaid
flowchart TD
  UI[浏览器页面与 Three.js] --> BW[浏览器 Worker]
  UI --> DBW[本地数据库同步 Worker]
  BW --> D[共享领域模块 src/domain]
  UI --> HTTP[Node HTTP 服务 src/server.js]
  DBW --> API[项目 / 存储 / 任务 API]
  HTTP --> API
  HTTP --> N[场景服务 scenario-service]
  API --> STORE[SQLite / SHA-256 资源 / 项目版本]
  API --> TASK[持久任务服务与自动执行器]
  TASK --> NW[Node Worker Threads]
  NW --> D
  TASK --> N
  N --> PY[独立 Python 进程]
  PY --> ES[esmini Windows DLL]
  TASK --> CP[检查点与追加式执行台账]
  HTTP --> GIS[GIS 与受限栅格代理]
```

`src/domain` 负责业务计算，尽可能被浏览器和 Node 共享；`src/web` 承担交互、可视化和浏览器状态；`src/server` 管理进程、持久数据和服务边界。实际存在后端 Worker 复用 `src/web/viewer-generalization-run-cache.js` 的依赖，说明分层并非完全隔离，后续抽取公共运行数据结构时应关注这一处。

### 入口与九个页面

| 页面 | 用途 | 主要实现 |
| --- | --- | --- |
| `/` 或 `viewer.html` | 地图、路网和动态场景主工作台 | `viewer.js`、`viewer-scene.js`、`viewer-*-ui.js` |
| `scenario-library.html` | 模板、具体场景、管理及预览 | `scenario-library.js`、storage/data/management 模块 |
| `scenario-library-dashboard.html` | 场景库统计与分布 | `scenario-library-dashboard.js` |
| `automatic-generalization.html` | 配置自动泛化与查看执行过程 | `automatic-generalization.js`、`automatic-flow.js` |
| `task-center.html` | 持久任务、阶段、重试与结果 | `task-center.js`、任务详情模块 |
| `generalization-results.html` | 泛化结果与分析 | `generalization-results.js`、analysis/scatter 模块 |
| `functional-framework.html` | 功能、产品与能力关系 | `functional-framework.js` |
| `functional-units.html` | 功能单元相关浏览 | `functional-units.js` |
| `risk-replay.html` | 风险诊断回放 | `risk-replay.js` |

## 5. 地图与路线子系统

### 读取、显示与大地图

`xml-lite.js`、`viewer-map.js` 和 `geometry.js` 是底层枢纽。`viewer-worker.js` 读取地图流，解析和采样道路，再分批向主线程传输几何缓冲。ACK 背压限制待消费批次；`viewer-road-index.js` 支持道路索引和按范围读取，`viewer-indexed-worker.js` 封装相关交互。大地图仍受顶点、采样、内存和文件容量限制，不保证任意规模。

OpenDRIVE 世界坐标与三维坐标的转换、地图原点重定位、s/t、车道方向及高程不可混用。渲染采用 `[X, Z, -Y]` 并减去地图原点；屏幕左右不等同于车道行驶方向。

### 编辑状态

地图通常按“原始文件 → 草稿 → 已应用地图 → 导出副本”推进。道路绘制、线形、连接、移动、删除、车道属性、环岛和模板实例分别由 `viewer-design`、`viewer-shape`、`viewer-connect`、`viewer-delete`、`viewer-lane-properties`、`viewer-roundabout`、`viewer-structure-template` 等模块实现。应用地图变更后，路线和动态场景等派生状态必须按既有流程失效，不能继续使用旧证据。

GIS、OSM 和地理定位由 `gis-*`、`osm-*`、`map-geolocation.js` 等实现。定义地理参考与移动局部道路属于不同操作；配准显示或在线瓦片也不自动成为 XODR 内的可移植资产。

### 车道级路线

`viewer-route.js` 基于有向车道段、roadLink、laneLink、junction connection 和 contactPoint 建图，使用优先队列按累计距离搜索。连接诊断与修复见 `viewer-route-repair.js`。换道受到方向、边界标线和跨度约束，连接不能靠几何接近推测。

路线优化目标是当前离散几何下的路径距离。自由控制点平滑见 `route-shape-edit.js`；平滑后保留车道信息时会区分参考字段，不能将曲线修改自动解释为已验证合法车道行驶。

## 6. 动态场景执行与适配

核心链路是：加载 XOSC 及依赖 → 检查参数、地图及动作 → 上传来源地图 → 原生计算源运动 → 适配目标路线 → 预览、编辑和导出。

| 阶段 | 关键模块 | 重要输入／输出 |
| --- | --- | --- |
| 解析与依赖 | `scenario-import.js`、`scenario-dependencies.js` | XML、Catalog、地图、参数与缺失依赖报告 |
| 源动作编辑 | `scenario-action-edit.js`、`scenario-dimension-evidence.js` | 显式字段、引用上下文与修改后源 XML |
| 执行准备 | `scenario-map-validation.js`、`scenario-trajectory-validation.js` | 地图位置、轨迹及可执行性预检 |
| 服务派发 | `scenario-service.js`、`scenario-child.js` | 本机地图 token、隔离临时任务、受限并发 |
| 原生动作 | `scripts/scenario-runtime/run-scenario.py` | Python/DLL 运行和逐帧状态 |
| 路线适配 | `scenario-adapt.js`、`scenario-road-fit*.js` | 来源运行轨迹、目标地图与路线 |
| 轨迹编辑 | `scenario-trajectory-edit.js`、曲线／分段控件 | 目标控制点、时序、表面约束及撤销历史 |
| 导出 | `scenario-export.js`、`scenario-package.js` | XOSC、地图与依赖 ZIP |

源码动作、原生执行帧、适配轨迹、无减速风险基准和制动观察回放是不同产物。修改源动作需要重新运行；修改地图或路线需要重新适配；更新风险模型需要形成新评估证据。重放导出需要保留灯光、环境、状态事件和参与者可见性，不能只保留位姿。

场景库导入编辑器要求先载入目标地图并规划 Ego 路线，且异步读入结束时再次核对条件。直接本地文件导入有自身工作流程，不能把两个入口混为一谈。

## 7. 泛化、分类和覆盖率

`scenario-generalization.js` 负责维度与候选，`scenario-generalization-search.js` 管理反馈搜索，`scenario-generalization-admission.js` 管理准入，`scenario-generalization-analysis.js` 管理可比较统计，`automatic-*.js` 管理自动策略。

自动任务固定源文件、地图、路线、维度、约束、风险设置、功能关联、自动化等级、随机种子和策略版本。策略 3 支持 `lhs`、`qmc`、`hybrid` 提案及代表性权重。过滤、量化和反馈选择后的实际执行子集不能再宣称严格保持原始 LHS 分层性质，也不能声称来自真实交通概率分布。

正式分类按危险 > 边缘 > 标称唯一归属。策略 3 仅将满足执行与准入条件、具有实际红／橙双制动证据的结果作为危险；绿色或无基线碰撞仍需完整性与边缘条件检查。失败、未触发、超时和未知保留在候选或台账中。

覆盖使用配置参数分箱的参数对及可选关键三元组。分母来自配置，未命中的格仍存在，不能用成功样本极值缩小范围。正式数量、最低单组覆盖率、执行成功率和真实交通代表性是不同指标；30／10／10 数量达标不等于组合全覆盖。

界面速度以 km/h 展示，XOSC 和物理计算按声明采用 m/s；已经以 km/h 定义并在表达式里除以 3.6 的参数不能重复换算。单位来自实际使用证据，不按参数名猜测。详见 [速度单位约定](scenario-speed-units.md)。

## 8. 风险模型的含义

`scenario-risk-baseline.js` 准备无减速对照基准，`scenario-low-speed-risk.js` 提供低速相关处理，`scenario-risk.js` 使用三维有向包围盒和分离轴判定，`scenario-braking-comparison.js` 汇总双制动证据，`scenario-risk-presentation.js` 形成展示解释。

| 展示 | 模型内含义 |
| --- | --- |
| 红 | 对应试验中全制动仍发生几何碰撞 |
| 橙 | 全制动避碰、3 m/s² 对照制动仍碰撞 |
| 绿 | 对应完整证据下两种制动均避碰 |
| 蓝 | 无减速基准未碰撞 |
| 灰／未知 | 证据不足、不一致或试验不可用 |

典型参考制动提前量为 2 秒，具体判定必须匹配保存的模型、反应延迟和试验时序。SAT 间隙是分离轴投影量，不是物体真实最短距离；包围盒重叠也不提供真实碰撞接触点。颜色描述当前工程模型，不是车辆安全认证。

## 9. 持久任务和故障恢复

任务服务 `atlas-task-service.js` 管理生命周期，`atlas-automatic-task.js` 管理自动轮次、预算与补缺，`atlas-task-worker.js` 执行采样、适配和评估阶段。原生计算复用同一个受限场景服务，计算并发受 CPU/内存和前台需求约束。

典型阶段为准备 → 原生执行 → 适配 → 双制动评估 → 归档／结果版本发布。每个任务和条目保存检查点，尝试事件追加到 `ledger.ndjson`。关闭浏览器不取消后端持久任务；服务恢复后中断任务等待显式继续。

- 继续：从检查点接续，复用已有成功阶段。
- 重试失败项：处理失败集合，不额外采样补齐整个轮次。
- 仅重试结果发布：复用计算证据，修复归档或结果版本发布失败。
- 追加轮数：增加后续搜索预算，仍在同一不可变语义配置下累计。
- 修改参数或评估口径：形成独立任务与配置身份，保留历史解释。

执行完成、准入通过和发布成功分别计数。全局 StopTrigger 优先；一般场景执行容量为 180 秒，场景库回放另有 220 秒容量常量。自然结束、配置窗口、资源上限和轮次墙钟预算分别记录，不能用时间到限伪造自然结束。

## 10. 数据资产与保存位置

| 数据层 | 保存内容 | 边界 |
| --- | --- | --- |
| Git 工作目录 | 代码、静态索引、模板资源和许可证 | 包含联接目录，复制需包含实际目标 |
| SQLite | 模板元数据、contexts/assets、版本索引和统计索引 | 事务与 expectedVersion/stamp 保护并发修改 |
| SHA-256 blobs | 地图、XML、轨迹及其他大资源 | 不可变内容寻址，读取及导入需核对哈希 |
| 任务目录 | job、item 检查点和 NDJSON 台账 | 不等同于可移植项目 ZIP |
| IndexedDB | 浏览器工作副本、场景归档与回放缓存 | 按 origin 隔离，清理浏览器可能丢失未同步数据 |
| localStorage | 显示设置、部分模板与界面偏好 | 不能代替项目版本或后端备份 |
| 项目 ZIP | 指定版本及其引用资源 | 不迁移运行中的原生进程或活跃调度器 |

默认数据根为 `%LOCALAPPDATA%/OpenDRIVE-Atlas/data`，可由环境变量和已保存的位置配置调整。本文没有读取本机私有配置或生产数据库，不据旧记录断言当前有效数据根和正式归档数量。

本次确认的三个 NTFS 目录联接：

- `src/domain/scenario-local` → `D:/Atlas-runtime/code/scenario-local`
- `scripts/scenario-runtime` → `D:/Atlas-runtime/code/scenario-runtime`
- `src/web/assets/scenario-actors` → `D:/Atlas-runtime/assets/scenario-actors`

项目迁移必须同时核对源码和运行资源、数据根以及浏览器未同步成果。修改存储目录应使用既有校验复制和重启流程，保留原目录；不能直接删除旧树或仅复制目录联接本身。

## 11. HTTP 接口导航

路由由 `src/server.js` 和 `src/server/atlas-project-api.js` 手工分派。项目／任务／存储接口仅在启用持久目录时有效。

| 接口族 | 主要端点 | 作用 |
| --- | --- | --- |
| 健康和重启 | `GET /api/health`、`POST /api/runtime/restart` | 进程、构建、能力和受监督重启 |
| 场景 | `GET /api/scenario/capacity`；`POST .../map`、`.../compile`、`.../dependencies` | 上传地图、解析依赖和执行 |
| 地理 | `POST /api/viewer/gis`；`GET/OPTIONS /api/open-raster` | 地理查询与受限栅格代理 |
| 存储读取 | `GET /api/storage/status|index|record|template-context` | 状态、索引和记录 |
| 功能统计 | `GET /api/storage/functional-catalogue|functional-stats|template-counts` | 目录与轻量统计 |
| 存储写入 | `POST /api/storage/commit|batch|delete-asset|settings|select-directory` | 乐观写入、批次、删除和位置设置 |
| 项目资源 | `POST /api/projects/blob`；`GET /api/projects/blob/:hash` | 内容寻址上传和下载 |
| 项目版本 | `GET /api/projects`；`POST /api/projects/versions|import` | 列表、版本发布与导入 |
| 指定版本 | `GET /api/projects/:project/:version` 及其 `/export` | 读取或导出 |
| 任务 | `GET/POST /api/tasks`；`GET /api/tasks/:id` | 创建、列表和详情 |
| 任务证据 | `GET .../:id/results|ledger`；`GET .../:id/items/:item/replay|map` | 结果、台账和单项回放 |
| 任务控制 | `POST .../:id/:command`、`.../retry-item`、`.../replay-candidate` | 生命周期、单项重试与候选回放 |

上表是代码导航，不是可以任意组合方法与路径的 API 定义；最终以分派条件和相关测试为准。健康接口返回正常只证明服务存活，不能证明原生执行、项目资源和用户任务均正常。

## 12. 安全与授权边界

已有防护包括可信 Host／Origin 校验、本机目录选择请求限制、静态路径范围约束、栅格域名及 Range 白名单、ZIP 路径与大小检查、资源哈希、数据库乐观版本控制及并发／容量预算。

这些防护不能替代用户身份认证和租户隔离。当前产品适用于本地单用户；若未来需要公网、多用户、团队协作或真实费用服务，应作为新部署范围单独设计。

项目包检查保护路径、CRC、SHA、资源数量和大小，但不是 XSD、物理精度或跨仿真器兼容性认证。第三方资源许可证随包保留，工程自身为 `UNLICENSED`，不能推断为已获开源再分发授权。

## 13. 文档、脚本与维护顺序

建议阅读顺序：本页 → [模块索引](project-module-index.md) → [产品手册](product-manual.md) → [部署手册](deployment-windows.md) → 对应专题代码和测试。

| 维护任务 | 优先阅读 |
| --- | --- |
| 地图及路网 | `large-map-loading.md`、`structure-templates.md`、`route-planning.md`、`route-connection-repair.md` |
| 场景执行与编辑 | `dynamic-scenarios.md`、`scenario-dependency-import.md`、`controller-recording-template.md` |
| 泛化与风险 | `scenario-generalization.md`、`functional-generalization-design.md`、`risk-diagnostics-and-result-storage.md` |
| 数据与恢复 | `project-versions-and-tasks.md`、`task-center-and-count-index.md`、`task-lifecycle-audit-2026-11-13.md` |
| 新功能目录 | `functional-framework-and-generation-2026-11-14.md`、`functional-semantic-audit-2026-11-15.md` |
| 能力输入积累 | `functional-capability-checklist-2026-11-15.md`、`functional-capability-campaign-2026-11-15.md` |

脚本分为启动运维、资源加工、模板构造、校验和数据发布五类。`publish-*`、`run-capability-campaign.mjs` 等可能写入持久数据或派发任务，不能作为普通只读检查运行。`verify-*` 也应先核对目标 URL 和数据库，再决定是否执行。本次只执行项目测试和部署预检，没有调用这些发布／批跑脚本。

## 14. 维护重点与已确认限制

以下是基于代码和目录状态的维护建议，不是已证实的生产故障。

1. **建立可复现版本。** 当前受跟踪改动和未跟踪模块较多，功能说明应绑定工作树或提交。需要发布时再梳理提交范围并在独立目录验收，避免把本机可运行误当成新设备可运行。
2. **统一库存口径。** 页面合并六份静态索引和本机记录，已有材料仍出现不同历史总量。对外指标应记录时间、数据来源、删除过滤和去重规则，分别报告模板、正式具体场景、能力输入和规划量。
3. **控制文档时间线。** 产品手册和自动泛化设计含阶段记录，部分旧“待重启”“旧策略”说明已被后续章节替代。保留原记录，本页提供当前入口；涉及运行状态时读取实际构建和能力。
4. **关注跨层复用和状态一致性。** 后端依赖 web 运行缓存模块、前端主入口连接多个状态域，变更时先核对地图／路线／源 XML／风险模型的失效关系，再扩展功能。
5. **补充资源验收范围。** 当前部署预检核对 71 个基础索引资源和 12 个受控大文件，没有因此自动证明五类补充索引的每份场景及本机数据库资源均已通过完整语义和原生执行检查。
6. **保留恢复与证据契约。** 执行完成、分类准入、归档入库和结果发布必须分别处理。失败恢复不得重跑全部成功项，历史人工结论不得随恢复自动续期。
7. **扩展能力前先补真实接口。** 本地状态、显示、灯光与 V2X 工程输入适合场景构造；人体状态识别、控制权和消息通信对真实系统的效果仍需被测接口与独立证据。

XML 解析和地图几何在静态引用统计中属于高复用枢纽。修改 `xml-lite.js`、`viewer-map.js`、`geometry.js` 时应重点考虑所有调用方；具体依赖见 JSON 清单。该引用统计包含测试，且不是完整 AST 或运行时调用图。

## 15. 本次验证记录

部署预检命令：`npm.cmd run check:deployment -- --native`。

结果通过：Node 24.16.0、Python 3.14.2 x64；14 个必需文件、12 个锁定大资源、71 个基础场景资源检查通过，esmini DLL 实际加载成功。DLL 加载不等同于本轮所有模板均完成原生执行。

全量回归命令：`npm.cmd test`。781 项通过，失败、取消和跳过均为 0，总耗时约 325.6 秒。原始日志保存在本机 `output/project-analysis-20261116/tests.log`。测试使用工程既有隔离数据和临时服务，没有启动或重试用户持久任务。

文档交付另核对本次新增 Markdown 的本地链接、558 项文件清单与当前路径、静态索引 ID 唯一性，以及规范化后的静态 import 路径。当前清单识别出 1,263 条自有代码间引用；所扫描的相对及 `/domain`、`/vendor` 字面量 import 没有缺失目标。查询片段已剥离；动态表达式、运行时加载及调用正确性不由该静态检查保证。

本次没有打开浏览器做视觉验收，没有进行 Docker 或新机器部署，没有读取生产数据库核算正式场景数量，也没有把历史原生审计数字当成本轮重测结果。仅新增解析与清单文档，并在 README 增加入口；项目 MEMORY.md 未修改。
