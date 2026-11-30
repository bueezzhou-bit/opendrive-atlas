import {readFile,writeFile} from 'node:fs/promises';
const root='D:/Atlas-runtime/functional-standards-20261123',json=async p=>JSON.parse(await readFile(root+'/'+p,'utf8')),catalogue=await json('catalogue.json'),admission=await json('cases/assessment-summary.json'),motion=await json('cases/motion-validation.json'),files=await json('file-validation.json'),store=await json('store-validation.json'),ui=await json('ui/summary.json'),roundtrip=await json('roundtrip/summary.json'),portable=await json('portable-verification.json'),dimensionUI=await json('ui/dimension-page-validation.json'),deployment=JSON.parse(await readFile('output/functional-unit-standards-deployment.json','utf8')),tests=await readFile('output/functional-unit-standards-full-tests-final.log','utf8');
const count=name=>Number(tests.match(new RegExp('(?:ℹ|#)\\s*'+name+'\\s+(\\d+)'))?.[1]);if(admission.accepted!==2500||!motion.passed||!files.passed||!store.passed||!ui.passed||!roundtrip.passed||!dimensionUI.passed||!portable.crcPassed||deployment.status!=='passed'||!count('tests')||count('fail')!==0)throw Error('Complete acceptance before reporting');
const kinds={tunnel:'隧道通行',uturn:'掉头通行',roundabout:'环岛通行',ramp:'匝道通行'},maxPose=Math.max(...roundtrip.results.map(r=>r.positionErrorM)),maxSteady=Math.max(...roundtrip.results.map(r=>r.steadySegmentSpeedErrorMps)),maxTransient=Math.max(...roundtrip.results.map(r=>r.allSampleSpeedErrorMps)),rows=Object.entries(kinds).map(([k,name])=>{const n=catalogue.cases.filter(c=>c.kind===k).length;return `| ${name} | ${n} | ${n*30} | ${n*10} | ${n*10} | ${n*50} |`;}).join('\n');
const text=`# 四功能单元标准系列：实现与验收记录

完成日期：2026-11-24。批次标识沿用 functional-unit-standards-20261123，避免重建标识或重复入库。

已依据用户提供的四份送审稿/征求意见稿，新增50个可导入模板和2500例具体场景。每个模板标称30例、危险10例、边缘10例。原有模板和项目数据保留，新增系列通过独立标识入库。

| 功能单元 | 模板 | 标称 | 危险 | 边缘 | 具体场景合计 |
| --- | ---: | ---: | ---: | ---: | ---: |
${rows}
| 合计 | 50 | 1500 | 500 | 500 | 2500 |

## 标准依据与实际覆盖

原始四份附件均保留原路径和SHA-256，校验未变化；旧版DOC使用只读打开、另存转换副本后提取。Word当前可见文本包含插入文本、不包含删除文本。每个模板保存来源文件、稿件状态、章节、原参数表和场景描述，可在“查看详情”中核对。

这些附件为送审稿或征求意见稿，本次未推断其现行法律效力。实际选择工程子域，不表示完成全部标准组合、制造商ODC或车型性能边界覆盖。未擅自补定自动化等级。驾驶员状态、传感器故障、GNSS、转向干预等采用明确标注的本地输入和预编排参考行为，不冒充真实接口或被测系统响应。

当前配置域包括同步速度100～110%、能见度500～10000m、摩擦倍率0.6～1、相遇时刻围绕各模板锚点±0.5s、横向偏置±0.3m。实际用例变化的是速度、能见度和摩擦倍率；相遇时刻在每模板内固定于锚点，横移固定为0。详情同时显示配置域与本次实际取值，不能把配置上限当成已覆盖范围。

危险组另行启用逆向交通干扰，属于显式标记的工程扩展；不把原标准单车要求改称危险要求。边缘指本批工程参数域端点，不是厂家ODC或真实事故概率。

## 执行与分类口径

每例使用当前冻结XOSC、XODR和Catalog完成3次esmini原生执行，均自然结束且轨迹摘要一致；当前2500例对应7500次成功重复执行，另有50个源模板各3次执行。历史尝试保留，未将旧输入的结果冒用为当前结果。

分类沿用现有互斥策略和双制动评估（全力6m/s²、比较3m/s²、反应时间0.2s、提前量扫描0.8～2.2s）。危险须实际达到红/橙类；标称和边缘额外要求评估窗口内无基线几何碰撞。未通过项不以预设标签填数。

隧道、环岛和匝道使用保留原减速的已记录参考运动。掉头使用独立低速带方向模型，仅评估激活后进入低速的窗口，保留停车、倒车和方向转换约束；完整初始接近过程仍保存在原始XOSC及完整原生记录中。两种口径与前向不减速任务分别统计。

本批增加包含隐藏参与者的运动检查：点速度和相邻帧位移速度均不超过工程门限60m/s，实际最大分别为${motion.maximumSpeedMps.toFixed(6)}和${motion.maximumStepSpeedMps.toFixed(6)}m/s。此检查用于发现跳变，不等于车辆动力学可行性认证。

## 修复与验证

- 修正坐标表达式中科学计数法常量导致的原生坐标异常，改用固定小数；2500例坐标表达式均已排查，并按实际运动重新执行。
- 窄路多点掉头保持7×20m测试区，纳入原生车身中心偏置后调整轨迹位置；50例在掉头操作阶段的采样车身四角均位于测试区内。这是采样几何检查，不是实车认证。
- 提前掉头避让静止目标的参考停车点，消除车身包围盒轻微重叠。
- 隧道出口保留60km/h初始接近段，机动车冲突用例使用实际机动车与对应道路；匝道大型车辆使用实际Truck Catalog实体。
- 2550份XOSC、50张XODR和50份Catalog通过所声明版本的模式与相对路径校验；XODR使用包含断言的1.8 XSD 1.1校验。
- 50个模板逐个在真实浏览器绘制开始、中间、结束回放，保留150张截图；另抽取四功能单元各三类共12例，保留36张截图。自动检查画布、帧和有限坐标，并人工抽查代表图像；并未声称2500例均人工观看或均完成三维检查。
- 修复长回放一次性创建大量参数控件导致的编辑器无响应，分批展开全部维度；使用${dimensionUI.totalDimensions}维实际归档验证，旧项目中首批之外的选中参数与范围可恢复，初始${dimensionUI.initialRows}行、继续展开后${dimensionUI.expandedRows}行，源维度没有删除。
- 实际入库记录复制到隔离测试库后，验证4个代表模板各50例的计数、详情及回放、看板50条场景和1例危险场景三维编辑器预览，页面错误为0。部分车辆使用工程代理几何，未校核车型外观。
- 全量回归${count('tests')}项，成功${count('pass')}项、失败0项；部署资源检查通过。

## 导出、重导入与精度限制

四个代表模板的三类共${roundtrip.cases}个归档场景完成合格场景包导出和本地原生重导入，均自然结束。车辆灯光、交通信号状态和本地状态在所比对采样点一致。对应采样时刻的最大位置差为${maxPose.toExponential(6)}m，稳定速度段最大速度差为${maxSteady.toExponential(6)}m/s。该结果衡量本地时序回放往返，不代表测绘绝对定位精度或外部仿真器兼容性。

定时回放按50ms姿态重采样，轨迹段切换处的原生瞬时点速度可能变化，本次抽查最大差为${maxTransient.toFixed(6)}m/s；因此不宣称所有时刻的点速度完全一致。完整配置后的原始Action/XOSC另行保留在包内source场景中，应使用原始场景开展原始时序试验。地图、Catalog和XOSC均保留包内相对链接。

完整独立包：${portable.path}，${portable.bytes}字节。CRC与全部场景的地图/Catalog相对引用检查通过，SHA-256为${portable.sha256}。包内包含50个模板和2500例具体测试场景，同时按“标准场景集/功能大类/功能子类/最小功能单元/功能场景/标称、危险或边缘/具体用例”组织同ID副本；每个用例目录包含scenario.xosc、map.xodr和Catalog。保留完整目录即可定位依赖。完整解压约${(portable.uncompressedBytes/1e9).toFixed(2)}GB；验收时D盘剩余约${(portable.driveDFreeBytesAtAcceptance/1e9).toFixed(2)}GB，建议选择其他空间充足的位置解压。

## 数据保护与使用

对任务开始前${store.existingData.library_records.before}条库记录及${store.existingData.project_versions.before}个项目版本逐行比对，受保护记录变更/缺失均为0。若时间线观测设置产生独立更新，会单列保留，不回滚用户状态。本次仅修订本批新增记录，并保留修正前快照；未重启或刷新用户正在编辑的页面。

1. 刷新场景库页面，在标签框输入“四功能单元标准系列”，筛选新增50个模板。
2. 选择隧道、掉头、环岛或匝道模板，点“查看详情”，检查标准依据、原参数表、工程配置域及本次取值，并播放参考回放。
3. 点“场景50”进入看板，按标称、危险、边缘筛选，选择具体场景预览。
4. 勾选所需场景并点“批量导出场景包”，保留解压后的目录结构。单独下载原始XOSC时仍需要配套地图和Catalog。

## 逐模板追溯

| 编号 | 功能单元 | 场景名 | 附件章节 | 标称/危险/边缘 |
| --- | --- | --- | --- | --- |
${catalogue.cases.map(c=>`| ${c.id} | ${kinds[c.kind]} | ${c.title} | ${c.clause} | 30/10/10 |`).join('\n')}

验收证据保存在D:/Atlas-runtime/functional-standards-20261123。真实ADS符合性、真实传感器/驾驶员/接管接口、轮胎动力学和制造商完整ODC仍需独立接入与验证。
`;
await writeFile('docs/functional-unit-standards-20261123-results.md',text);console.log(JSON.stringify({report:'docs/functional-unit-standards-20261123-results.md',tests:count('tests'),maxPose,templates:50,cases:2500}));
