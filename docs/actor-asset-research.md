# 参与者资产调研与 V3 修正记录

核对日期：2026-10-17。此次保留已有模型和原始下载文件，新增 V3 派生 GLB。目标是修正行走与骑乘的可见问题，不把单元测试或脚本数值通过当作动作自然度的证据。

## 资产核对结果

| 候选与来源 | 许可、下载实证 | 选择结果 |
| --- | --- | --- |
| [Quaternius Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html)，[作者下载页](https://quaternius.itch.io/universal-animation-library) | 官网和作者页均标示 CC0；通过免费 Standard 的正常下载入口实际取得 15,904,933 字节 ZIP，包内 License.txt 为 CC0。包含 Walk_Loop、Jog_Fwd_Loop、Idle_Loop 等 43 个动作。Pro/Source 为付费版本，此次没有购买或下载。 | **采用其中的步行、慢跑和待机动作**，重定向到既有 Sam 人物，不采用低模展示人偶网格。保留原始 GLB 与随包许可。 |
| [Bicycle，Clint Bellanger / OpenGameArt](https://opengameart.org/content/bicycle) | 作者页明确 CC BY 3.0；实际下载 bicycle.zip，249,566 字节。作者说明包含绑定、踏板动画；这是自行车本体，不含配套人物。 | 820 三角面的卡通风格与当前展示质量差距大，未并入产品；下载副本仅作调研证据。 |
| [Helmet，CreativeTechLab / Poly Pizza](https://poly.pizza/m/uSCGe4LD2v) | 页面标示 Creative Commons Attribution；已检查该资产的官方展示图。 | 封闭的低模头具不具备合适的摩托全盔面罩、下巴与颈部结构，未采用或下载模型。 |
| [Bicycle Rig / Sketchfab](https://sketchfab.com/3d-models/bicycle-rig-1d6fb5c5d87b44269eb5350151f91114) | 本次访问未能取得可核对的模型页与许可/下载内容。 | 未下载，未使用。不把搜索预览当作可用授权。 |
| [Realistic Male Motorcycle Rider Rigged Animated / Sketchfab](https://sketchfab.com/3d-models/realistic-male-motorcycle-rider-rigged-animated-b3fe26d38d064cdd8a4cff1734e453fe) | 本次页面读取返回 403，无法完成许可和实际下载核对。 | 未下载，未使用；不因名称含 Animated 就认定包含骑乘动作。 |
| [Egan B. Cyclist / Sketchfab](https://sketchfab.com/3d-models/egan-b-cyclist-t-pose-free-to-be-rigged-1a6b384628ea4d9a9d0b45dcc98e0fc2) | 搜索可见的是 T-pose 角色，标注非商业许可；直接页面读取失败，未完成下载核对。 | 没有采用，不把待绑定静态模型当作现成骑行动画。 |
| [Realistic Motorbike Motorcycle Helmet，Kepp Miniatures / Pinshape](https://pinshape.com/items/129097-3d-printed-realistic-motorbike-motorcycle-helmet) | 原发布页标示 CC0，有独立盔体和面罩文件；正常免费文件入口要求登录。 | 未登录或绕过下载入口，未采用。最终摩托全盔为本地自制结构网格。 |

原有 [Innerscene Sam](https://www.innerscene.com/tools/library/3d-parts/locomotion-collection-sam-3d-person-animated-dc23800f)、自行车与摩托车的 CC0 几何继续使用。虚构亚洲外观继续使用已留存的官方 MakeHuman 头部形变与皮肤资产；没有把原作者未声明的人物身份当作事实。

## 发现的问题与实际修正

- **行人动作**：原 Sam 松弛步行/奔跑的 V2 动作视觉效果不符合这次反馈。新导入的 Quaternius 为 T 姿态，Sam 为 A 姿态，脚骨层级也不同；按骨骼同名直接复制局部四元数会产生错误。V3 根据世界空间的肢段方向和目标骨长重定向，并将独立的 foot 根定位到 calf 末端，依据实际变形后鞋底修正站立高度。新 Walk/Run 每个片段只有一个完整步态周期，不继续使用 V2 的双周期减半播放补偿。
- **膝盖外张与弓背**：V2 用枚举 IK pole angle 寻找弯曲方向，受左右骨骼 roll 差异影响。V3 使用两段肢体的解析解，把膝盖放在髋部—踏板的前后平面；躯干从髋部前倾，保留自然脊柱形状。
- **张开手指和握把偏离**：源手腕骨方向与掌心前向不一致，且实际手掌长度未被正确计入。V3 以掌心、食指和小指根建立完整手掌基，向后修正手腕位置，让三段手指绕把收拢；肘部保留弯曲。
- **自行车外观与踏板**：移除球形头盔；试制眼镜的眼位不合适，最终移除。采用灰上衣、黑裤、白鞋和蓝车架。用户提供的图片用于姿态与配色参考；保留直把自行车，**不是同款公路弯把车，灰上衣也不是对参考 hoodie 的精确还原**。逐图检查还发现材质合并把两个踏板与静态车架合并，丢失了踏板动画。现在合并工具保留 animated mesh，导出独立 PedalLeft/PedalRight 位置通道和 PedalCrank 旋转通道，与身体共用 Ride 动画。按骑手腿长把可调鞍座和座杆降低 11 cm，拒绝脚踝不可达的姿态，避免最低踏位仍发生脚踩空气。
- **摩托车全盔**：移除椭球叠加面罩，改为自制外壳、眼鼻开窗、贴合弧面面罩、下巴护及通风口、铰链与颈部胶边。未声称下载到了新的高精度真实品牌头盔。

## 产物、接口与验证范围

脚本为 `scripts/prepare-scenario-actors-v3.py`，复用 V2 的来源读取、材质和导出工具；V2 脚本仍是有效依赖。源文件和 V2 不覆盖。资产清单及完整 SHA-256 在 `src/web/assets/scenario-actors/manifest.json`，下载来源在 `sources.json`。

| 文件 | 动作接口 | 坐标与接触接口 |
| --- | --- | --- |
| pedestrian-v3.glb | Idle 6 s；Walk 1.2 s；Run 0.8 s；Walk/Run 均为 1 个完整循环，参考播放率 1.0 | 米，+Y 向上、+Z 向前；保留 foot_l/r、ball_l/r 与 shoes01 |
| cyclist-v3.glb | Ride 1.2 s，包含身体、双踏板与曲柄 | 相同坐标；WheelFrontL、WheelRearL；轮胎接触平面为原点 |
| motorcyclist-v3.glb | Ride 1/30 s，为稳定骑乘姿态 | 相同坐标和轮节点；行进、转向与轮胎滚动由平台控制 |

资产级验证已经检查 GLB 结构、动作名和时长、嵌入图像、曲柄旋转通道，以及所有原始来源文件的 SHA-256 未变。正面、侧面、三分之四视角与步行、跑步、骑行八相位渲染用于逐图自审。姿态修正过程中未通过的首版图仍留在外部工作记录中；最终证据以冻结文件哈希为准。

证据目录：`D:/Atlas-runtime/actor-upgrade-2026-10-17/`，包括 `asset-contract-evidence.json`、下载原包、来源许可、Blender 场景、正侧图和 `*-contact-sheet.png`。其中行人 Walk/Run 与自行车 Ride 为不同相位；摩托车八相位验证的是同一稳定姿态，并不代表另有一套驾驶动作。

最终自行车在**导出的 GLB**上读取实际变形鞋面，通过踏板顶面向上的 BVH 射线检查 8 相位 × 2 只脚：16 处最近鞋底间隙绝对值最大 0.129 mm，脚踝与小腿末端间距最大 0.256 mm。数据在 `cyclist-v3-pedal-contact-evidence.json`，这说明所检相位的鞋—踏板贴合，不等于全场景、任意坡面和人物尺寸都已经验证。GLB 中的 Ride 为 171 个通道：168 个身体通道、曲柄旋转及双踏板位置。

运行时的坡面贴地、速度混合、暂停恢复和实际场景预览由主任务另行验证。上述动作周期、骑手约束与外观是工程展示设定，没有进行人体运动捕捉、车辆动力学或碰撞包络验收。


## 运行时复验与大巴尺寸

生产模块在实际 3100 服务的隔离浏览器中重新加载全部三个 V3 GLB，检查材质解码、真实轮胎滚动/转向、暂停、平地、12% 纵坡及 5% 纵坡叠加 8% 横坡。步行、跑步各检查八个相位；补充脚掌翻转的有界支撑极值采样后，整个人物变形网格的最低路面间隙为步行约 0、跑步 -0.65 mm，所采支撑点残差为 0。这些是特定场景数值，不代表任意道路和任意动作严格零穿透。

四实体 XOSC 实际执行 8.01 秒自然结束，完成适配与同步预览；暂停冻结所有参与者，全局路线数据未改变，无页面脚本错误。最终自行车另行复验真实双踏板动画、正侧图和坡面轮胎接触；早期试制图与失败诊断保留，不冒充最终结果。

大巴原型来自 [Innerscene 12 m low-floor city bus](https://www.innerscene.com/tools/library/3d-parts/12-m-low-floor-city-bus-8e3c7229)。生产加载实测约长 12.198 m、宽 3.084 m（含后视镜）、高 3.427 m，轴距约 7.200 m，轮胎直径约 0.994 m。原型比例完整保留，没有为视觉检查拉伸车身。

另确认 esmini 示例 VehicleCatalog 的 bus_blue 使用 4.5 × 1.8 × 1.5 m 的轿车尺寸桩，并配有 BBToModel 显示属性；原加载器只按包围盒长度缩放，会把这辆大巴缩成 4.5 m，手动将行人显示为大巴时还可能缩至 0.6 m。修正后，类别匹配且长度在原型 ±25% 内时按长度等比适配；不同类别显示替换或超出该原型范围时采用原型尺寸。±25% 是这一展示资产的工程适配范围，不是车辆标准。原 XOSC 包围盒、控制点和动作不改变；导出的运动/碰撞定义不会自动变成展示模型尺寸。

最终运行时证据在 `D:/Atlas-runtime/actor-feedback-2026-10-17/`：`sole-evidence.json` 与 `sole-*-sequence.json`、`bike-final-evidence.json`、`final-evidence.json`（其中自行车为踏板修复前的历史版本）、最终 `actual-xosc-evidence.json` 以及 `bus-before.json`/`bus-after.json`。最终资产以 manifest 和单独最终验证记录中的哈希核对。
