# 从 GitHub 拉取并在另一台设备部署

本手册覆盖地图编辑、场景库、泛化、双制动评估、项目版本和持久任务中心。完整原生场景执行目前要求 **Windows x64、Node.js 24+、64 位 Python**。验证环境为 Node.js 24.16.0、Python 3.14.2，其他版本需执行下文自检。Linux/macOS 可运行部分地图能力，但不能用随附 Windows 内核完成全部功能。

## 1. 安装环境与拉取代码

安装 Git、[Node.js 24 系列](https://nodejs.org/en/download)和 [Python Windows 64 位版本](https://www.python.org/downloads/windows/)，重新打开 PowerShell：

```powershell
git --version
node --version
python --version
python -c "import struct; print(struct.calcsize('P') * 8)"
New-Item -ItemType Directory -Force C:\Atlas | Out-Null
Set-Location C:\Atlas
git clone https://github.com/bueezzhou-bit/opendrive-atlas.git
Set-Location .\opendrive-atlas
git status --short
git log -1 --oneline
```

成功标志：Node 主版本至少 24、Python 能输出版本且位数输出 `64`；Git 状态为空，显示已拉取的提交。私有仓库需使用有权限的账号，通过系统凭据管理器或浏览器认证；不要把令牌写入 URL 或脚本。

本版没有 npm 第三方包和 pip 运行依赖，Python 桥接仅使用标准库，不需要 venv。前端库、模型/贴图、内置 XOSC/XODR/Catalog、esmini 3.9.0 DLL、Python 脚本和许可证随仓库提供。**无 Git LFS、无子模块、无需原开发机 D 盘或 NTFS 链接目标**。请完整克隆，不要只复制 `src/web`。模型加工等开发工具不属于运行依赖。

## 2. 验证并启动

```powershell
npm.cmd run check:deployment -- --native
npm.cmd test
npm.cmd start
```

也可双击 `start.cmd`。成功标志：部署检查输出 `status: passed` 和 `dllLoaded: true`，回归失败数为 0；服务窗口显示地址，保持窗口运行，访问 **http://localhost:3100/**。

```powershell
Invoke-RestMethod http://localhost:3100/api/health | ConvertTo-Json -Depth 5
```

应显示 `status: ok`，且 `projectVersions`、`persistentTasks` 为 `true`。还应在界面打开内置地图、规划路线、从场景库导入模板、适配和预览，并确认任务中心能读取。并行能力由 CPU/可用内存决定，1–4 路均属正常配置。

若原生检查出现 DLL 加载错误，核对系统和 Python 都是 x64，并按 [Microsoft 官方说明](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist/)安装或修复适用的 x64 Visual C++ Redistributable。不要下载来历不明的 DLL。Windows 原生测试会真实运行随包场景，但不代表真实道路安全或标准认证。

固定使用同一种访问地址：`localhost:3100` 与 `127.0.0.1:3100` 的浏览器本地数据库相互独立，切换地址不会自动转移数据。

## 3. 配置本机数据目录

默认仅监听本机 IPv4/IPv6 回环地址，端口 3100。原生临时任务使用操作系统临时目录；项目版本/任务默认在 `%LOCALAPPDATA%\OpenDRIVE-Atlas\data`。需要换磁盘时，在启动终端设置自己的可写目录：

```powershell
$env:ATLAS_DATA_DIRECTORY = 'C:\AtlasData\projects-and-tasks'
$env:ATLAS_SCENARIO_TEMP_DIR = 'C:\AtlasData\scenario-temp'
# 仅当 python 未正确指向所需版本时设置：
# $env:ATLAS_SCENARIO_PYTHON = 'C:\Python314\python.exe'
npm.cmd start
```

这些环境变量只对当前 PowerShell 会话生效；换窗口需重新配置或写入操作系统环境变量。单张来源地图允许达到 512 MiB，持久批次还保存执行和适配检查点，应按实际规模预留额外空间。

`runtime-config.json` 是可选且受 Git 排除的本机配置，不需要从旧设备复制才能启动。支持 `scenarioTemporaryDirectory` 和可选 `scenarioResourceDirectory`；后者只用于明确配置的本机资源自动匹配，内置场景库已经随包提供。不要将真实密钥写入示例文件。

## 4. 迁移工作数据

Git 迁移程序和内置资源，**不迁移密钥、浏览器数据库、未保存页面修改或用户运行数据**。

- 推荐从旧设备的信息按钮进入“项目版本与数据说明”，保存版本并导出项目 ZIP；在新设备导入并恢复。包含已保存的地图/草稿、场景、路线、边界、模型及关联归档，关联场景以独立副本恢复。
- 迁移完整持久任务台账和检查点：先暂停任务并停止旧服务，再复制整个 `ATLAS_DATA_DIRECTORY`（包括 `blobs`、`projects`、`tasks`）到新设备目录并设置新路径。不要只复制任务 JSON，不要运行中拆分备份。先保留原数据，确认恢复后再自行处置。
- 中断任务在任务中心点击继续；已完成阶段可复用。项目 ZIP 含发布结果和台账快照，不等于迁移正在执行的系统进程。详见 [项目版本与任务](project-versions-and-tasks.md)。
- 单独导出 XOSC 时请带上关联 XODR/Catalog，或直接使用场景 ZIP。全局浏览器分类设置及未保存页面内容不由 `git clone` 恢复。

## 5. 更新与回退

先保存/导出工作、暂停任务，在启动终端按 Ctrl+C 停服：

```powershell
git status --short
git pull --ff-only
npm.cmd run check:deployment -- --native
npm.cmd test
npm.cmd start
```

有本地改动或分支分叉时先处理，不要强制 reset/clean。更新或回退前独立备份数据目录。后端更新需要重启旧进程，旧来源地图令牌会失效，重新适配可重新上传。

## 6. 提交前防护

```powershell
git config core.hooksPath .githooks
git status --short
git add <本次明确要提交的文件或目录>
npm.cmd run audit:repo
```

`.gitignore` 排除依赖、venv、本机配置、认证材料、构建结果、日志和用户数据。审计直接读取暂存区，拒绝这些路径及符号链接/子模块、高置信度密钥格式；不打印命中的凭据内容。

超过 10 MiB 的文件须匹配 `repository-assets.json` 中已审核资源的大小和 SHA-256；达到 100 MiB 一律拒绝。现有大文件是原生内核、许可随附的模型/源模型或贴图，不可为了通过检查随意扩充白名单。安全测试中虚构 URL 凭据采用单独指纹例外，不豁免真实凭据。静态检查不能保证发现所有敏感信息，仍须人工审查，禁止 `git add -f` 绕过规则。

## 7. 故障与部署边界

- 页面能打开但动作计算失败：执行原生部署检查及原生回归，检查 Python x64、内核和系统运行库。
- 端口占用：先确认占用进程，或设置 `$env:PORT = '3101'`，用新端口访问；不要停止未知进程。
- 提示后台需更新：保存工作，关闭旧服务，再从当前克隆目录启动。
- 资源指纹不符：检查是否下载完整、工作区被修改、资源被转成文本或只复制了部分目录；保留原始资源和署名许可证。
- Node 服务测试出现 `fetch: bad port`：可能是系统随机测试端口被客户端拒绝，先单独重跑失败的服务测试再复跑；不要把失败记为业务验证通过。
- Dockerfile 是 Linux 基础服务配置，不提供完整 Windows 场景内核。本版验证不包含跨平台原生执行、真实道路安全或标准认证。默认本机服务没有账号/多租户认证，不应直接暴露到互联网。
