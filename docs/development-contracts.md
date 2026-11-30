# 开发契约与验证矩阵

维护日期：2026-11-17。覆盖当前代码的统计、状态依赖、恢复和导出边界；历史任务继续使用保存的策略与证据版本。本文不定义新的场景分类或被测系统安全结论。

## 1. 统计口径

| 指标 | 来源与范围 | 必须区分的边界 |
| --- | --- | --- |
| 静态模板 | 基础及五类补充索引，按模板 ID 检查唯一性 | 不含本机模板，不扣除浏览器隐藏／删除标记 |
| 当前可见模板 | 静态模板 + 本机模板 + 元数据与管理记录 | 随 origin、同步和删除状态变化 |
| 归档记录数 `assetRecords` | SQLite 中 assets 桶的存储记录总量 | 可包含删除标记和源记录，不是有效正式场景总量 |
| 模板场景总量 `groups.total` | 活动的 nominal/danger/edge 归档，按 ID 去重 | 排除删除和顶层／嵌套源标记；仍包括待适配和失败归档 |
| `adapted/pending/failed` | 上述归档按适配状态分层 | 过期源／适配归入 pending；不能把归档存在解释为合格 |
| 功能单元统计 | 轻量功能索引，主归属或含关联单独查询 | 多个关联组不能相加为全库唯一总数；按等级独立筛选 |
| 自动方案正式样本 | 相同语义 plan 下的合格、已适配、非删除样本 | 按 sampleKey 去重；未知、源记录和过期证据不计入累计目标 |
| 任务处理数 | completed + failed | 不等于 qualified，也不等于结果已发布 |
| 参数覆盖率 | 配置分箱的参数对／关键三元组 | 保留未命中分母，不能用已观测极值缩域 |

`scenario-asset-summary.js` 与功能索引对兼容记录使用顶层字段优先、缺失时读取 entry；源标记与 sourceStale 任一层成立都应排除或降为待评估。数量索引 v6 会从保留的 assets 原记录重建汇总，修正旧 v5 对嵌套标记的计数差异，不删除原记录或改写其版本。

已有 41 项历史目录与当前 43 项目录同时存在；不得按名称直接合并不同来源身份。模板等级优先读取 `functional.levelConfigurations`，再按已有兼容规则读取 `automationLevels`。没有配置分母的功能关联数量不展示为功能覆盖率。

**验证：** `tests/scenario-count-index.test.js`、`scenario-asset-deletion.test.js`、`scenario-asset-summary.test.js`、`automatic-generalization.test.js`、`functional-framework.test.js`、`driving-automation.test.js`。

## 2. 状态失效关系

| 触发变化 | 应失效或重算的对象 | 必须保留的对象 | 实现与验证入口 |
| --- | --- | --- | --- |
| 新地图／应用地图修改 | 路网索引、路线、地图相关适配和当前风险证据 | 原场景 XML、历史版本与原文件 | viewer.js、viewer-scenario-ui.js 的 mapChanged；viewer-map／route 测试 |
| 规划路线／应用自由路线修改 | 适配结果、绑定和路线相关风险 | 来源 XML、可复用且身份匹配的源执行证据 | routeChanged；route-shape-edit、scenario-ego-local 测试 |
| 修改源动作或执行参数 | 原生运动及依赖它的适配／评估 | 未修改来源及历史运行 | generation/sourceRevision；scenario-action-edit、scenario-generalization-source 测试 |
| 修改来源依赖／原地图 | 对应上传 token 和原生结果 | 未变化依赖的原始字节 | scenario-dependencies、scenario-compile-recovery 测试 |
| 后端重启导致地图 token 过期 | 重新上传一次，再执行对应工作 | 编辑状态、成功持久检查点 | viewer-scenario-compile.js；scenario-compile-recovery 测试 |
| 风险模型或证据版本改变 | 当前风险、准入及模型相关去重身份 | 历史 risk/admission，不能续期人工确认 | generalization-storage、scenario-risk-baseline 测试 |
| 异步结果晚于输入变更返回 | 丢弃旧返回，不覆盖新输入 | 当前地图、场景、选择 | generation／版本核对；generalization-analysis-client、latest-refresh 测试 |
| 恢复完全匹配的检查点 | 绑定当前临时 revision，可复用轨迹 | 原证据及人工决策身份 | generalization-storage 测试 |
| 恢复身份不匹配的检查点 | 当前结论失效，要求重新评估 | 历史证据及原配置 | generalization-storage、atlas-project 测试 |

这里整理已有状态机制，不引入第二套全局状态库。未来改动以输入身份和失效关系为验收依据，而不是看到旧回放还能播放就认为它仍有效。

## 3. 任务诊断与恢复

| 现象 | 核对证据 | 既有处理方式 |
| --- | --- | --- |
| 条目执行失败 | 阶段、尝试次数、原生错误与 ledger | 重试失败项，保留其他成功阶段 |
| 未触发或到资源／轮次上限 | 原生 ended、终止原因与观察窗口 | 保留候选；按原配置继续或以新配置提交，不能改成成功 |
| 计算已有结果但发布失败 | output 检查点、job.error、归档和结果版本 | 仅重试结果发布，不重跑全部仿真 |
| 服务中断 | job/item 的持久检查点 | 标为 interrupted，等待继续，复用成功阶段 |
| 空间不足 | 实际数据卷空间与保留预算 | 暂停，处理空间／迁移后继续 |
| 并发修改导致归档冲突 | expectedVersion、stamp、删除标记 | 保留现有记录，刷新核对，不强行覆盖 |

任务页使用 `task-recovery-guidance.js` 解释这些已有操作；提示不改变任务、归档或准入。紧凑卡片仍显示恢复提示。已有条目的旧任务不因缺少 prepared 字段而被描述为“正在准备”。

验证入口：`checkpoint-retry.test.js`、`atlas-project.test.js`、`automatic-v3.test.js`、`scenario-count-index.test.js`、`task-recovery-guidance.test.js`。

## 4. 备份恢复演练

`node scripts/verify-storage-recovery.mjs --output <新的结果文件>` 始终生成隔离演练库，不接受生产数据目录。演练使用随包 XML、SQLite 归档、项目版本、内容资源、删除标记和原生阶段检查点引用；演练记录不是物理执行或正式场景。

演练执行逐文件 SHA-256 和 SQLite quick_check，注入同大小资源篡改并确认拒绝，再验证项目与 Blob 可读、删除记录保留、计数及归档版本保持、运行中的模拟任务恢复为 interrupted、原生检查点和 attempts 保留、原数据库字节未变化。它验证现有恢复机制，不代表已经为用户真实数据库完成备份。

生产迁移仍需现有写入屏障与数据库检查点，不得只复制运行中的主库而遗漏 WAL、资源和任务。程序快照与用户数据备份是两个独立产物。

## 5. 导出与重放回归矩阵

| 契约 | 主要验证文件 | 所能证明的层次 |
| --- | --- | --- |
| 源 XML、声明与参数保留 | scenario-action-edit、scenario-generalization-source、scenario-generalization-package | 显式源编辑及参数身份 |
| 速度单位、相对倍率与精度 | scenario-display-units、scenario-export-orientation | 单位和导出数值契约 |
| 世界位置、朝向、路面与轨迹 | scenario-trajectory-*、scenario-road-fit、scenario-ego-local | 应用几何与轨迹行为 |
| 灯态、信号绑定与时序 | scenario-signal-timing、scenario-signal-timeline、scenario.test | 静态逻辑与部分真实 esmini 重放 |
| 目录、地图与项目包 | scenario-package、scenario-dependencies、atlas-project | 引用完整性、ZIP 和版本恢复 |
| 参考轨迹与风险基准身份 | scenario-risk-baseline、scenario-low-speed-risk、scenario-replay-inputs | 保留角色与评估身份，不将无减速基准当源参考 |
| 失败、未触发与自然结束 | scenario-termination-policy、scenario-compile-recovery、automatic-v3 | 终止策略及部分真实内核执行 |
| 多条轨迹缓存与压缩还原 | generalization-run-cache、task-recovery-guidance | 内容完整性、预算与共享实现兼容 |

表中名称均指 `tests/` 下相应 `.test.js`；通配组按具体子功能展开。复用既有用例，不为每张表重新制造一套镜像测试。XSD、原生运行、视觉和真实系统效果分别记录，不能互相替代。

## 6. 性能测量和分层边界

`node scripts/benchmark-atlas.mjs <地图.xodr> ... --output <新的结果文件>` 以相同 5 m 采样设置对每张地图重复三次，报告道路数、顶点数、单次时间、中位数、轮后 RSS 及整个进程的历史峰值。

该工具包含本地输入读取和 Blob 构造的资源开销；它不测浏览器首帧、GPU 内存、交互延迟或仿真吞吐。内存轮后观测值不是单图峰值，整个进程峰值也不能归到某一张地图。不同采样配置或硬件不能直接比较成加速比。本轮建立基线，没有把未测量的缓存、Worker 或并发改动当作性能收益。

轨迹缓存的纯序列化／压缩／容量逻辑已归入 `src/domain/scenario-run-cache.js`；浏览器原路径保留兼容导出，后端 Worker 直接依赖共享模块。共享层不得依赖 DOM、页面自动启动或本机存储路径，相关依赖进入运行指纹。

## 7. 测试发现范围

`npm.cmd test` 仅运行 `tests/*.test.js`，不递归运行 `output` 中导出快照自带的测试；文件级并发限定为 4，避免本机 CPU、原生子进程和文件系统竞争造成短时等待用例超时，不修改业务任务预算；30 条持久化用例的观察轮询按已配置任务分钟预算等待。`test-discovery.test.js` 用隔离的失败快照测试验证这个边界，并清除子测试进程继承的内部测试协议变量。独立包验收可以在包目录运行自身 tests，不能混入原项目回归。

## 8. 多地图坐标配准

坐标系不一致必须先显式选择初始定位方式，不能静默丢弃头信息后当作已定位。相同投影的 offset 对齐使用 `inverse(baseOffset) × incomingOffset`；原导入投影、offset 与初始摆放方式写入 `atlas.map.sourceFrame`。不同投影支持用户选择人工刚性配准，不自动非线性重投影，也不通过缩放或改变道路长度消除两对点的残差。参考道路保持字节不变，已接通的跨组道路／共用路口阻止配准；普通整体移动仍沿用其既有接缝规则。

配准沿用 draft → preview → apply → export／undo；地图或草稿 File 身份、所选组变化均清除失效点。拾取限定在指定组或其他参考组的实际可见路面，兼容草稿路面；不能把示意地面当作测绘高程。接口和验证入口为 `viewer-map-registration.js`、`viewer-map-merge.js`、`viewer-map-registration.test.js`，操作见 [多地图合并与分组编辑](map-import-groups.md)。

## 8. 多地图定位配准

主地图头和参考道路保持原有字节；导入道路独立重编号与分组。定位定义一致时沿用原坐标；不一致时须在导入对话框显式选择同投影 offset 换算、邻近摆放或保留原 XYZ，不自动把不同投影当成等价定义。offset 使用先旋转后平移的坐标公式，按主地图 offset 的逆变换写入导入道路，参照 [ASAM OpenDRIVE 1.8.1 地理参考](https://publications.pages.asam.net/standards/ASAM_OpenDRIVE/ASAM_OpenDRIVE_Specification/v1.8.1/specification/08_coordinate_systems/08_05_geo_referencing.html)。

一对／两对控制点只求刚性 XY 变换与 Z 平移；不得改变长度、曲率、车道宽度或参考网络。保留残差而不拟合比例与倾角。组内已有道路连接保留，存在跨组道路连接或共用路口时拒绝配准，避免接缝移动参考图。拾取按当前可见三角面和移动组成员过滤；草稿有相同能力，地面和模型不能替代路面控制点。拾取、异步读取和应用绑定当前 File／组身份，取消或旧结果不能修改草稿。所有成功修改继续走既有预览、撤销、应用、导出和项目版本流程；原始导入定位写入 `atlas.map.sourceFrame`，不覆盖原文件或数据库。细节见 [地图合并与配准操作](map-import-groups.md)，验证入口为 `tests/viewer-map-registration.test.js` 和隔离浏览器记录 `output/map-registration-20261117/`。人工刚性配准不构成非线性重投影、全图测绘精度或仿真器兼容性验收。


## 9. 程序化天气显示

`viewer-weather.js`的环境时间线只读运行包中保留的环境初始化及有执行证据的动作时间；不从源XML猜测尚未发生的环境变化。太阳角度使用北0°的方位，风使用东0°的目标航向，两者不能混用。缺失目录、表达式和地理太阳条件显示明确缺省原因，不冒充实测。

天气参数、手动覆盖及画质档位属于显示状态，沿用控制字段的缓存与项目恢复；不得修改源地图、XOSC、轨迹、标签、摩擦参数或风险分类。旧项目仅有lighting时保留其手动光照。手动调整一个值时先保留当前自动环境的其他值，恢复跟随时使用当前回放时间。暂停不推进环境动作，停止回初始化，移除场景恢复显示默认值。

程序天空不得依赖在线或静态HDR背景；PMREM仅作受限频率的反射捕获，替换时释放旧目标。性能档位限制像素比、帧率、云采样、粒子和阴影，保留大型地图保护与编辑交互。显示覆雪、湿地及距离雾不是附着、传感器退化或真实天气仿真。接口及证据见[程序化天气说明](procedural-weather-20261128.md)、`tests/viewer-weather.test.js`和隔离WebGL验收脚本。
