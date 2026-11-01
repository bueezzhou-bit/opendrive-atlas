# OpenDRIVE Atlas

本地单用户的 OpenDRIVE 路网编辑、三维检查、车道级路径规划和 OpenSCENARIO 动态场景工作台。实际工程为本目录，与 OpenX Generate 分开维护。

## 启动

安装 Node.js 24 或更新版本，在本目录运行 `npm.cmd start`，或双击 `start.cmd`。默认访问 **http://localhost:3100/**；`PORT` 环境变量可覆盖端口。默认同时监听 IPv4 和 IPv6 本机回环地址，兼容浏览器对 localhost 的两种解析，不监听外部网卡。看到 Atlas 标题并能打开空白地图或自己的 XODR，表示启动成功。静态依赖随工程提供，无需安装 npm 包。

动态场景的原生动作计算还需要 **64 位 Windows、64 位 Python、随包锁定的 esmini DLL**。可按需在本机创建 `runtime-config.json` 配置临时目录；此文件不进入版本控制。核心源码及第三方运行资源按项目相对路径保存，保留随包许可证。

## 版本控制

`.gitignore` 排除 `auth.json`、`config.toml`、`.env`、`runtime-config.json` 等认证或本机配置，以及 `Debug/`、`Release/`、`node_modules/`、构建缓存、`output/`、本机工作记录和根目录导入地图。排除只影响提交，不删除本地文件。地图示例、实际运行所需的前端库与模型资源及其许可证仍随源码保存。

可先执行 `git config core.hooksPath .githooks` 启用提交前审计；暂存后运行 `npm.cmd run audit:repo`。超过 10 MiB 的资源必须匹配审核清单，达到 100 MiB 拒绝提交。

提交前运行 `git status --short` 检查范围。不要用 `git add -f` 提交认证文件、私钥、含令牌的配置或本机运行数据。

## 文档

- [场景库与归档](docs/scenario-library.md)、[场景泛化](docs/scenario-generalization.md)、[结果分析](docs/generalization-results.md)、[项目版本与持久任务](docs/project-versions-and-tasks.md)。

- [跨设备部署手册](docs/deployment-windows.md)：GitHub 克隆、依赖校验、Windows 原生执行、启动、更新及数据迁移。
- [产品手册](docs/product-manual.md)：操作流程、平台架构、业务规则、数据保存和限制。
- 本机审计、浏览器截图和阶段验证记录留在本地，不作为仓库随附文件；可复用验证以 `tests/` 和当前测试命令为准。
- 专题：[模板](docs/structure-templates.md)、[路径规划](docs/route-planning.md)、[动态场景](docs/dynamic-scenarios.md)、[依赖自动读取](docs/scenario-dependency-import.md)、[大地图加载](docs/large-map-loading.md)。

`docs/VALIDATION.md` 是早期历史记录，不能替代当前手册和实际测试结果。初始交付包的旧 `MANIFEST.sha256` 已退出当前工程，不再用旧清单验证不断更新的工作目录。

## 验证和部署边界

运行 `npm.cmd test`。测试使用隔离数据和随包示例；原生场景测试在 Windows 运行，其他平台会跳过，不能据此宣称该平台支持动作执行。

服务默认仅监听本机。它没有账户、角色或多租户权限系统。GIS 接口有来源检查，开放栅格代理有域名和 Range 白名单，动态场景接口要求同来源；这些不是互联网部署所需的身份认证。局域网部署需受控网络及相应的 `HOST`、`PUBLIC_ORIGIN` 配置。Docker 文件仍为基础服务配置，Linux 容器不具备当前 Windows 场景内核，本轮未进行 Docker 部署验收。

地图编辑通常在浏览器完成；选择动态场景计算时，来源地图副本和 XOSC 会发送到本地 Atlas 服务。在线 GIS、影像和瓦片会访问对应外部服务。原文件不自动覆盖，应导出修改副本。

第三方模型、贴图和原生引擎的来源与许可保存在 `src/web/assets`、`vendor` 的署名文件中。保留原件和许可证；工程代码未另行授予开源许可。
