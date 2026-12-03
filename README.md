# OpenDRIVE Atlas

本地单用户的 OpenDRIVE 路网编辑、三维检查、车道级路径规划和 OpenSCENARIO 动态场景工作台。

**项目原创部分采用 [PolyForm Noncommercial 1.0.0](LICENSE)：仅允许许可范围内的非商业用途，商业使用须另行取得权利人的书面授权。** 源码公开不等于允许商用；第三方依赖和素材保留各自原许可。完整范围和中文说明见 [NOTICE.md](NOTICE.md) 与 [许可说明](docs/licensing.md)。

## 启动

安装 Node.js 24 或更新版本，在本目录运行 `npm.cmd start`，或双击 `start.cmd`。默认访问 **http://localhost:3100/**；`PORT` 环境变量可覆盖端口。默认同时监听 IPv4 和 IPv6 本机回环地址，兼容浏览器对 localhost 的两种解析，不监听外部网卡。看到 Atlas 标题并能打开空白地图或自己的 XODR，表示启动成功。静态依赖随工程提供，无需安装 npm 包。

动态场景的原生动作计算还需要 **64 位 Windows、64 位 Python、随包锁定的 esmini DLL**。可按需在本机创建 `runtime-config.json` 配置临时目录；此文件不进入版本控制。核心源码及第三方运行资源按项目相对路径保存，保留随包许可证。

## 版本控制

`.gitignore` 排除 `auth.json`、`config.toml`、`.env`、`runtime-config.json` 等认证或本机配置，以及 `Debug/`、`Release/`、`node_modules/`、构建缓存、`output/`、本机工作记录和根目录导入地图。排除只影响提交，不删除本地文件。地图示例、实际运行所需的前端库与模型资源及其许可证仍随源码保存。

可先执行 `git config core.hooksPath .githooks` 启用提交前审计；暂存后运行 `npm.cmd run audit:repo`。超过 10 MiB 的资源必须匹配审核清单，达到 100 MiB 拒绝提交。

提交前运行 `git status --short` 检查范围。不要用 `git add -f` 提交认证文件、私钥、含令牌的配置或本机运行数据。

## 文档

- [当前操作与交付基线](docs/current-operations.md)：启动与复用后台、数据保存、任务恢复、当前算法口径及可复现程序快照。
- [开发契约与验证矩阵](docs/development-contracts.md)：统计分母、派生状态失效、任务恢复、备份演练、导出回放与性能测量边界。
- [优化建议清单](docs/optimization-backlog.md)：按优先级整理现有能力的改进范围、依据与验收方式；清单不代表已经实施。
- [项目全景解析](docs/project-analysis.md)、[完整模块与文档索引](docs/project-module-index.md)：架构、功能链路、数据契约和维护重点；其中本机审计附件不随仓库发布。
- [场景库与归档](docs/scenario-library.md)、[场景泛化](docs/scenario-generalization.md)、[结果分析](docs/generalization-results.md)、[项目版本与持久任务](docs/project-versions-and-tasks.md)。

- [跨设备部署手册](docs/deployment-windows.md)：GitHub 克隆、依赖校验、Windows 原生执行、启动、更新及数据迁移。
- [产品手册](docs/product-manual.md)：操作流程、平台架构、业务规则、数据保存和限制。
- 本机审计、浏览器截图和阶段验证记录留在本地，不作为仓库随附文件；可复用验证以 `tests/` 和当前测试命令为准。
- 专题：[模板](docs/structure-templates.md)、[路径规划](docs/route-planning.md)、[动态场景](docs/dynamic-scenarios.md)、[依赖自动读取](docs/scenario-dependency-import.md)、[大地图加载](docs/large-map-loading.md)。

`docs/VALIDATION.md` 是早期历史记录，不能替代当前手册和实际测试结果。初始交付包的旧 `MANIFEST.sha256` 已退出当前工程，不再用旧清单验证不断更新的工作目录。

固定当前工作树可运行 `node scripts/project-baseline.mjs --output output/<新的目录名>`；用 `--verify <基线目录>` 核对全部文件与 SHA-256。生成的 `atlas-baseline.json` 固定交付字节，排除用户数据与私有配置，不能替代数据备份；它与早期退出使用的 MANIFEST 无关。

## 当前版本能力与发布范围

包含地图合并分组、定位配准和分组 XODR 导出，场景模板与参数化生成、标签树及中英检索键、三性代理评估与测试方法建议，以及场景联动的程序天空、昼夜、雨雪雾、路面湿润与覆雪、四档显示模式。天气与测试分配建议均保留其工程适用边界，不代表物理精度或符合性认证。

当前版本支持匹配场景按原坐标预览，导入 ZIP、7z、RAR 和常见 TAR 压缩包，并提供进度拖动及倍速控制。场景库看板提供覆盖矩阵、逐例证据、按缺口补生成和可断点续作的版本化交付。操作和适用范围见[场景库与归档](docs/scenario-library.md)。

源码、内置场景定义与依赖、模型贴图、模板标签字典、许可证及可复用测试随仓库提供。模板标签使用独立随包清单；本机归档的逐例标签、后台评估缓存、历史备份、导出包、截图和运行数据库不进入 Git。具体测试场景的归档记录与数据迁移按部署手册单独处理。标准来源中的 `external-source/` 是文档名溯源标识，不是缺失的运行依赖；原始外部标准附件不随代码发布。

## 验证和部署边界

运行 `npm.cmd test`。测试使用隔离数据和随包示例；原生场景测试在 Windows 运行，其他平台会跳过，不能据此宣称该平台支持动作执行。

服务默认仅监听本机。它没有账户、角色或多租户权限系统。GIS 接口有来源检查，开放栅格代理有域名和 Range 白名单，动态场景接口要求同来源；这些不是互联网部署所需的身份认证。局域网部署需受控网络及相应的 `HOST`、`PUBLIC_ORIGIN` 配置。Docker 文件仍为基础服务配置，Linux 容器不具备当前 Windows 场景内核，本轮未进行 Docker 部署验收。

地图编辑通常在浏览器完成；选择动态场景计算时，来源地图副本和 XOSC 会发送到本地 Atlas 服务。在线 GIS、影像和瓦片会访问对应外部服务。原文件不自动覆盖，应导出修改副本。

第三方模型、贴图和原生引擎的来源与许可保存在 `src/web/assets`、`vendor` 的署名文件中。分发时保留原件、许可证和署名；项目非商用许可不改写第三方许可，也不额外授予商标或品牌授权。
