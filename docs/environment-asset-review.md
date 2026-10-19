# 街景素材筛选记录

核查日期：2026-09-30。以下是候选来源与接入门槛，不代表模型已通过实际渲染验收。当前通用砖楼不能视为中国学校、医院等专用建筑的最终素材。

## 质量门槛

- 中国街景特征与道路环境相符；现代住宅、老旧住宅、商业、校园、医院、工业、绿地分别选择，不能只靠换色或文字标识区分。
- 检查近景立面、窗框、阳台、屋顶、入口、空调及接缝；同时检查背面和侧面，不能只接受正面宣传图。
- 检查纹理缺失、UV 拉伸、法线、玻璃和夜景材质；在本项目晴天、黄昏、夜晚光照下检查。
- 在浏览器实际比较近中远三个层级，检查细节丢失及跳变；模型数量多时，保留画布分辨率，优先减少不可见物体与几何开销。
- 记录来源、作者、许可证、原始文件校验和及派生版本；购买或下载许可不自动代表允许随应用分发源模型。

## 分类候选与缺口

| 环境 | 候选与来源 | 当前判断 |
| --- | --- | --- |
| 老旧住宅 | [Department LowIncome / Voxelatio](https://blendswap.com/blend/29479)，作者说明为香港社区风格，Blender 2.9x，42.1 MB，页面标注 CC0 | 风格相关；下载需要登录。尚未取得源文件，未完成近景及 LOD 验收，不接入默认库 |
| 现代住宅 | [高层小区住宅](https://www.cgmodel.com/model/119112.html) | 检索候选；页面访问及许可、格式、贴图完整性待核实，不接入 |
| 沿街商业 / 骑楼 | [Arcade Streets Shophouse](https://www.turbosquid.com/3d-models/arcade-streets-shophouse-building-3d-model-1742936) | 有 PBR 与 Unreal 展示；属于区域性街景候选。价格、分发许可与实际质量仍待核实，未购买 |
| 学校 | 校园建筑、教学楼、校门、运动设施需成套匹配 | 尚无满足质量与许可条件的已验证源文件；通用砖楼不算完成 |
| 医院 | 门诊楼、住院楼、入口雨棚及场地需匹配 | 尚无满足质量与许可条件的已验证源文件；通用砖楼不算完成 |
| 工业 | [Factory building / heng1210](https://sketchfab.com/3d-models/factory-building-3d-model-b449669aadda45fa9f48e01fdd19bc74) | 废弃工厂场景，不能代替现代工业园；许可与获取方式待核实 |
| 公园 / 传统庭院 | [Ancient Chinese courtyard Park / noyou](https://sketchfab.com/3d-models/ancient-chinese-courtyard-park-55d8371278844dbbbe43e1f867b5fcde)，页面标注 CC Attribution，约 26.9 万三角面 | 属完整庭院场景，需检查能否拆分及实际质量；尚未取得源文件，不作重复路边摆件 |
| 乡村 | 民居、围墙、院落、农业设施 | 暂缺合格源文件，避免用城市楼房代替 |
| 高快速路 | 护栏、边坡、隔声屏及服务设施 | 不沿线自动布置住宅；继续使用既有道路类型规则 |

已排除低面数卡通城市包作为写实近景替代；SourceCity Toolkit 的部分纹理来自 textures.com，未因仓库整体标注 CC0 就直接打包使用。

## 已接入的实拍天空

使用 Poly Haven 原始 2K HDR 文件：晴天 `kloofendal_48d_partly_cloudy_puresky`、黄昏 `industrial_sunset_02_puresky`、夜晚 `rogland_clear_night`。许可证为 CC0，具体 URL 与 SHA-256 见 `src/web/assets/skies/manifest.json`。这是摄影天空素材，不代表项目中的街景为实地采集。天空下半球固定取地平线附近，避免有限地面外露出 PureSky 镜像；环境反射仍使用完整 HDR。

## 渲染变更的验证范围

取消超过 45 万三角面后将 DPR 降至 0.85 的逻辑；开启抗锯齿，并按投影大小、视场角和视口高度决定环境模型细节层级。近中远阈值带滞回，减少临界距离反复切换。纹理按设备能力开启各向异性过滤。

Node 测试不能证明显卡帧率或所有大型地图的视觉质量；软件 WebGL 浏览器也不能作为真实 GPU 性能基准。

## 路灯素材复核（2026-10-04）

- 现有 Poly Haven `street_lamp_01` 是欧式庭院灯；不能以同一模型拉伸为高快速路、城市和居民区三类灯杆。
- [Poly Haven Street Lamp 02](https://polyhaven.com/a/street_lamp_02) 为约 1.7 m 的维多利亚式壁灯，虽为 CC0，但不适合作为现代道路立杆灯，排除。
- [BlendSwap Street Lights / colkaih](https://blendswap.com/blend/25810) 页面标注 CC0，包含 6 m 灯杆、多种灯头和支架；下载页面要求登录。尚未取得文件，不能宣称完成材质、近景质量或中国街景适配验证。
- [Blendkit Modern Street Lamp (Tall) #04](https://www.blenderkit.com/asset-gallery-detail/25dc7765-3fe3-43ee-9547-321ff68428b0/) 标注 Royalty Free，不是 CC0；本次不引入为开放分发素材。
- [3dmodelscc0 City Environment Pack](https://3dmodelscc0.itch.io/city-environment-pack) 作者明确 CC0，含 Street Light；作者也注明为早期作品，不能仅凭许可视为质量合格。已完成下载、解包、材质重绑和离线渲染；其中路灯仍为欧式庭院灯，细节逊于已有 Poly Haven 模型，不适合现代道路，因此未接入。

## 可下载替代素材复核（2026-10-05）

- 从 Freepoly 公开下载了 Old Chinese Roof House、Chinese Wood Building Store 和 Old Chinese Restaurant 的 Blender 1K 文件；保留原文件与哈希，检查了瓦片、木构、门窗及纹理。网站库声明为 CC0，但没有找到独立的逐文件许可；按发布方声明记录，不宣称独立产权审计。接入单独的“传统街区”，不会自动代替现代住宅、学校或医院。
- 从 VVayToyek 公开下载 CC0 中式四角亭，接入公园环境。该模型有几何细节和材质色，没有摄影 PBR 纹理，因此不能把它描述为与 Poly Haven 扫描素材同等的表面质量。
- 建筑 4 千面方案在浏览器出现屋顶孔洞，已淘汰。最终三级分别保留约 15 万 / 9 万 / 5 万三角面，纹理 1K / 512 / 256；每类最多显示 24 个实例，其中近景最多 4 个、中景最多 8 个。限制实例数可能导致密集传统街区的远处建筑被省略；未降低画布分辨率。
- 旋转子网格的普通包围盒会夸大凉亭尺寸；加载时改用精确几何包围盒，避免归一化后比例失真。
- 另下载 OpenGameArt / loafbrr_1 的 Lamp Post Bench TrashCan（CC0），实看为低面数环形灯头与简化材质，不满足本次写实灯具要求，未接入。
- OpenGameArt / Mixazzz 的 Moscow apartment block 虽可下载且为 CC0，但来源风格及立面细节不符合目标，未接入。Traffic Road Assets 使用调色板低面数风格，未作为写实替代。
- 高快速路、城市、居民区的现代路灯，以及现代中国住宅、学校、医院、工业建筑仍有素材缺口；没有以改比例、改色或贴文字冒充完成。

本次模型来源、文件大小、三角面和 SHA-256 见 `src/web/assets/community/manifest.json`，署名见同目录 `ATTRIBUTION.md`。三级浏览器对比记录位于 `output/asset-review/community-lod-browser.png`。软件 WebGL 检查不代表真实显卡帧率测试。


验证：90 项 Node 测试通过；12 个建筑/凉亭 LOD 在隔离浏览器中加载并渲染，贴图与几何检查无页面异常；主应用显示 19 个素材就绪，传统街区、公园及黄昏/夜间切换无页面错误。远景总览与单模型对比已检查；尚未完成真实显卡的大型地图帧率基准。

2026-10-05 用户指定住宅模型后：接入 Mixazzz 住宅楼到居民区及城市综合街区的住宅位置，按 48 m 示意高度等比缩放，增大退距及间距；来源仍明确为俄罗斯建筑，不冒称中国实景。原欧式路灯退出道路照明默认布置。三类新灯具由 scripts/build-road-lamps.py 本地制作（非外部下载），分别为城市 8 m 单臂、高速 12 m 双臂、小区 5 m 单臂，等比缩放。现代外部开源路灯的优质素材检索仍不视为完成。

本轮验证：90 项测试通过；住宅及三种路灯模型近中远浏览器对比通过，主应用加载 23 个素材且无页面错误，已检查居民区住宅出现、高速环境不布置住宅。截图 residential-lamps-browser.png、residential-updated-app.png、highway-lamps-app.png 位于 output/asset-review。灯杆使用原点落地与统一缩放，灯臂转向道路横向。

追加修复：路边锚点可能与道路共用 12 m 占用网格，旧 free 检查会误删全部灯杆；安装点沿道路外侧搜索 0/3/6/9 m 的空闲位置。已重新执行主应用浏览器检查，无页面错误。

最终高速截图等待渲染帧后已确认道路侧双臂灯杆出现（最初截图早于细节层级更新）。保留用户当前浏览器及未导出地图，检查使用隔离浏览器。

## 2026-10-05 天空与道路照明
清晨新增 Qwantani Dawn，黄昏替换为 Qwantani Sunset 并调整朝向、曝光和暖色；夜景替换为 Qwantani Dusk 2 的冷暗调色版本，明确为暮色摄影调色，不声称原始夜间拍摄。三者使用 4096×2048 HDR 原文件，来源与 SHA-256 见 skies/manifest.json；旧文件保留但不再用于对应预设。天空直接采样 HDR，不用模糊的环境反射预过滤图作为背景。
道路灯头夜间增强自发光；镜头附近最多 8 个 SpotLight，按距离选择，渐变边缘和距离衰减，偏向道路照明。黄昏低亮开启，清晨/白天关闭；道路照明图层关闭时同时关闭光照。没有为每盏灯生成阴影图，避免大型地图的灯光数量与地图规模线性增长；这是显示效果，不是照度或光学仿真。


验证：90 项 Node 测试通过。隔离浏览器已渲染清晨、替换后的落日黄昏、云层夜景和关闭路灯后的夜景；未捕获页面错误，实际路面照明开关对比可见。截图为 output/asset-review/lighting-dawn.png、lighting-sunset.png、lighting-night.png、lighting-night-off.png。未执行真实显卡大型地图帧率或照度测试。
