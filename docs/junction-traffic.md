# 路口交通信号配置

左侧原“信号灯灯光”配置移至“道路编辑 → 路口 → 交通信号与标志”，位于当前路口配置与连接功能之间。各设施使用自己的配置，避免一次修改整张地图。

## 使用

1. 打开地图，进入路口编辑，带入选中的路口或填写已有路口 ID。
2. 展开“交通信号与标志”。下拉按交通信号灯、交通标志、未识别信号分组；详情显示 signal/object 编号、道路编号、type 与 subtype。选中后，视口显示青色外框及该设施编号；按 **F** 定位到该设施，下拉框收起后可直接按 F。输入框中的 F 仍正常输入。
3. 信号灯可选择圆灯、直行、左转、右转或掉头箭头。红、黄、绿独立控制手动显示；动态场景播放时由场景信控覆盖，停止后恢复手动配置。
4. 标志可配置最高限速、最低限速、禁止驶入、禁止通行、禁止临时或长时停车、禁止长时停车，以及已支持的停车让行、减速让行、转向、停车场和警告。限速支持小数与 km/h、mph、m/s，换算后须大于 0 且不超过 300 km/h。
5. 点击“将信号配置加入草稿”，再“更新地图”。沿用五步撤销、放弃草稿、修改版导出和重新导入。

未知类型不会自动猜成交通灯；未知标牌保持蓝底矩形。没有读取到设施时不创建占位信号。

高亮位置读取当前地图或草稿的实际道路坐标、标牌姿态和安装高度，并随显示贴地选项同步。显式引用的远处设施也按自身位置定位；缺失或不明确的几何定义会报告原因，不猜测位置。折叠该配置、关闭编辑器、切换路口/地图/编辑模式或停靠标签页时清除旧标记，返回当前配置后恢复。高亮和定位不修改 XODR。

## 范围和来源保护

范围依据显式道路连接关系，包括当前路口的连接道路、接入道路距离端点 80 米内的设施，以及 controller、signalReference、dependency 明确关联的信号。不会凭空间距离把相邻立交层或另一路口的信号归入当前路口。重复信号编号拒绝修改。

写入前重新核对地图、路口和单个设施身份。只修改目标设施，保留源 ID、country/type/subtype/name、几何位置、车道适用范围及未知 XML 内容；不改动原始磁盘文件。

signal 型最高/最低限速数值保存到标准 `value`、`unit`；object 型标牌保存到 `atlas.traffic.value`、`atlas.traffic.unit` 的 userData，保留已有供应商属性，不为 object 新增标准外属性；明确指定的类型与灯面保存为 OpenDRIVE `userData` 中的 `atlas.traffic.kind`、`atlas.traffic.sign`、`atlas.traffic.face`。Atlas 读取、渲染、路线速度规划及导出重导使用同一语义。object 型最高限速牌也进入路线速度约束，最低限速不会误当成最高限速。显示牌面按常用单位换算（非美国 km/h、美国 mph），保留源数值与单位；小数数字按可用宽度缩字号，不裁切。

灯色是按地图、设施保存的手动显示设置，不写成虚构的 XODR 动态相位。场景临时灯色不会写回手动设置。

## 互操作边界

变更类型时保留源目录编码，以免猜错国家码或目录码。外部仿真器可能忽略 Atlas 的 `userData`，因此不能据平台显示直接断言其他仿真器已采用新的类型或灯面；需要按其国家目录与控制方案单独核对。动态动作与相位使用 OpenSCENARIO。

相关依据：[ASAM OpenDRIVE 1.7 Signals/Controllers](https://www.asam.net/fileadmin/Standards/OpenDRIVE/ASAM_OpenDRIVE_BS_V1-7-0.html)、[ASAM 路口信号关联说明](https://publications.pages.asam.net/standards/ASAM_OpenDRIVE/ASAM_OpenDRIVE_Junction_guideline/1.0.0/junction-guidelines/09_traffic_lights/09_traffic_lights.html)。禁停与禁止长时停放分别绘制红叉与红斜杠，参考[北京交管说明](https://jtgl.beijing.gov.cn/jgj/94034/94076/106026/index.html)。这不是标准符合性验收。
