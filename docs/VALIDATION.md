> 历史验证记录：各节只代表其标注日期。当前版本请查看 [2026-10-15 测试报告](test-report-2026-10-15.md) 和 [产品手册](product-manual.md)。

# 独立版交付验证（2026-09-16）

- 独立目录运行 `npm test`：32/32 通过，包含地图几何、车道/路口连接、删除清理、源设施、OSM 转向及独立 HTTP 服务检查。
- 在独立服务 http://127.0.0.1:3100/ 完成浏览器回归：10 个活动模型就绪、示例导入、删除草稿/更新/下载，导出包含 4 条道路；OSM 示例转换为 13 条道路（含 8 条路口连接）；本地 GeoJSON 经独立 GIS API 返回 1 栋建筑。
- 页面错误 0、失败资源请求 0、访问原 3000 端口服务的请求 0。运行不需要原工程或 npm 依赖下载。
- 同版本原工程领域测试为 170/170。固定视角、道路批次复用、GIS 保留及真实三级 LOD 已独立验证。
- 原工程中的重庆修复文件 35,570 条道路已在 Intel UHD / Direct3D11 下测试：一次加载约 30.6 秒，旋转/缩放样本约 21 FPS，P50 50 ms、P95 66.7 ms、263 次绘制。仍未达到稳定 60 FPS；此大地图未随包分发。
- ZIP 生成时逐文件 SHA-256、ZIP CRC 和重新解压一致性检查。Windows/Node 独立启动已验证；Docker、Linux、反向代理配置尚未实际部署验收。
- 尚未完成的高级功能如任意端点/逐车道路口编辑、DEM 自动配准、复杂 OSM 限转、完整 XSD 和仿真器验收，见工作核查记录；打包不代表这些项目已验收。

## 道路/路口检查更新

独立工程 34/34 单元测试通过。浏览器验证通过：移除旧定位按钮、junction 目录与范围高亮、视口分别点选 road/junction、F 定位、搜索输入保护及重新导入地图清除旧选择。页面错误为 0，详见运行生成的 output/inspection-report.json。原 ZIP 保持原始发行版本，本次修改在独立工程中。

## 道路/路口优化更新（2026-09-17）

36/36 测试通过，包括 3→1→3 车道瓶颈补齐、双向 laneLink、路口表恢复、已有直行方向补充、重复优化不新增连接、限转标签保护、来源信息保留及 connection ID 去重。浏览器验证通过道路优化/预览/应用/导出、编辑模式切换、选中 junction ID 回填、路口优化预览与应用；页面错误为 0。截图已检查，结果见 output/optimization-browser.json 和 output/junction-optimization.png。此验证使用隔离示例，不代表用户完整地图、完整 XSD 或仿真器验收。

## 逐车道编辑（2026-09-18）

37/37 测试通过；后续 XML 插入顺序修复后领域测试 3/3 通过。浏览器完成入口 -1 → 出口 -2 映射、草稿预览、应用、下载及导出 laneLink 检查，无页面错误，截图已检查。反向端点、非法方向和重复映射有领域测试。尚未完成原连接原位修改、左侧通行、复杂连接段逐车道编辑及完整 XSD/仿真器验收。

## 增量草稿预览与诊断线

37/37 测试通过。浏览器专项验证确认单条新增连接的预览请求仅含 lane_connection_1，边沿线与中心线开关、预览/应用/导出通过，无页面错误。保留原道路网格，仅受影响批次更新索引；没有全城实机耗时或 FPS 复测。XML 定位扫描仍存在，应用地图仍完整解析。

## GIS 栅格和模型扩展（2026-09-19）

37/37 现有测试通过。浏览器合成 WGS84 GeoTIFF 验证 DEM/DOM 解码、投影、开关、道路示意地形；GeoJSON 要素绑定本地 GLB、显隐与清除还原通过，无页面错误。截图审查发现贴地阶梯问题后改为共用地形网格并复验。尚无用户真实 DOM/DSM、在线服务、复杂投影/垂直基准、大文件峰值或外部 glTF 配套纹理验收，不把合成验证当成实测配准。

## 通用要素与瓦片（2026-09-20）

40/40 测试通过；后续大要素边界计算调整后相关 3/3 测试通过。浏览器验证通过点/线 GeoJSON、4 个沿线 GLB 实例、外部 glTF+bin、6 张本地模拟 XYZ 瓦片、取消后保留原来源、显隐、单项移除和清除，无页面错误。原 GeoTIFF/建筑替换流程回归通过。截图已检查；瓦片共面闪烁经显示偏移修复。证据见 output/gis-followup-report.json、output/gis-followup.png。未访问真实商业瓦片服务，未验收实测配准。

## 2026-09-20: Catalog and alignment

- Node tests: 45/45 passed (output/catalog-tests.log).
- Live Earth Search and real COG reads passed: Copernicus DSM 31x26, 2.75 MiB; Sentinel-2 81x82, 2.31 MiB. HTTP 206 ranges in output/catalog-live.json; no page errors.
- Browser alignment: control-point fit, apply/export/reset passed; panel visually reviewed (output/alignment-browser.json/png). Direct viewport picking and surveyed accuracy not validated by this smoke.
- Local GeoTIFF DEM/DOM, toggles, road terrain and model replacement regression passed.
- No semantic image registration or alignment persistence. Original ZIP not regenerated.

## 2026-09-20: GIS visibility and workspace repair

- Reproduced the reported Copernicus DSM 90 m asset failing with Request failed after metadata HTTP 206. Bounded 512 KiB requests succeeded for the same asset: 51x44 samples, 4.09 MiB, recorded ranges in output/dsm90-live.json. Actual rendered terrain inspected in output/dsm90-render.png. Screenshot road test fixture is synthetic OSM, not the user's complete map.
- 47/47 Node tests passed, including truncated EOF, request size/concurrency, bounded retry and failure propagation tests.
- Browser GIS workspace smoke passed: retry after simulated HTTP 503, persistent status/tab visibility at 1298x706, successful import re-enables terrain, hides illustrative ground, displays height difference, height preview/reset. Render and layout screenshots reviewed. Control-point apply/export/reset regression passed.
- No surveyed alignment or vertical datum conversion is claimed. Copernicus DSM is terrain, not imagery. Original project/ZIP remain unchanged; service backend restart is unnecessary for these browser module changes.

## 2026-09-21: Exact reported COG failure

- Reproduced intermittent receiving timeout for byte range 1376256-1900543 of the reported Copernicus 90 m asset. GeoTIFF BlockedSource obscured the original error as Request failed.
- Reduced public chunks to 128 KiB; retained explicit underlying errors, added direct retry and complete-range cache (15 minutes / 32 MiB). Truncated bodies never enter cache. Restarted service and health returned ok.
- Exact screenshot bbox [106.4664,29.5858,106.5077,29.6219] passed twice after the change: 51x45, 4,290,559 bytes; second pass used cache hits for every range (output/exact-raster.json). This verifies this region/source, not every network condition or dataset.
- 48/48 tests passed. Browser simulated three HTTP 503 responses, showed the concrete error, then retried successfully; layer display/height preview/reset regressions passed and panel screenshot reviewed.

## 2026-09-21: Raster local origin rejection

- Replaced strict Origin.host === Host comparison with loopback alias/port compatibility and explicit PUBLIC_ORIGIN support. Added validated CORS response/exposed range headers and OPTIONS. Unrelated origins return 403.
- 51/51 tests passed. Real browser with origin http://localhost:12472 accessed a separate loopback Atlas test service and received 206, bytes 0-65536, 65,537 bytes from the reported public DSM. Evidence: output/raster-origin-browser.json.
- Existing port 3100 restart was rejected by automatic approval without a detailed reason. Code is saved but the running 3100 process remains unchanged; restart is required. Temporary test servers were closed.

- Follow-up: user-requested restart completed on 2026-09-21 (PID 363996). Port 3100 health returned ok; OPTIONS with Origin http://localhost:9100 returned 204 and the matching Access-Control-Allow-Origin. The restart blocker above is resolved.

## 2026-09-21: Building alignment

- 51/51 Node tests passed. Browser building smoke passed manual XYZ/rotation, three-point fit (known translation), reference layer selection, export, switching layers, footprint/model style refresh, transformed fit, native source-building and target-road viewport picking, and reset. No page errors. Evidence: output/building-alignment.json/png; scripts/verify-building-alignment.mjs.
- Existing raster alignment browser regression passed. Visual panel inspected. These checks use a synthetic local GeoJSON building fixture; no surveyed accuracy or automatic image feature matching is claimed. Current source files/exports remain unchanged by display transforms.
