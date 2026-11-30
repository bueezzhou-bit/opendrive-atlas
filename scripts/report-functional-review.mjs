import {readFile,writeFile} from 'node:fs/promises';
const root='output/functional-audit-20261124',json=async p=>JSON.parse(await readFile(root+'/'+p,'utf8')),store=await json('store-validation.json'),publication=await json('publication.json'),source=await json('execution-summary.json'),cases=await json('cases/execution-summary.json'),classification=await json('classification-consistency.json'),admission=await json('cases/assessment-summary.json'),old=await json('archive-runtime-audit.json'),visual=await json('visual-summary.json'),caseVisual=await json('cases/visual-summary.json'),ui=await json('ui/summary.json'),roundtrip=await json('roundtrip/summary.json'),links=await json('roundtrip/package-links.json'),files=await json('file-validation.json'),deployment=JSON.parse(await readFile('output/functional-review-deployment.json','utf8')),tests=await readFile('output/functional-review-regression-final.log','utf8');if(!store.passed||!publication.complete||source.passed!==234||cases.passed!==940||admission.accepted!==940||!old.passed||!classification.passed||!visual.passed||!caseVisual.passed||!ui.passed||!roundtrip.passed||!links.passed||!files.passed||deployment.status!=='passed'||!tests.includes('pass 847')||!tests.includes('fail 0'))throw Error('Acceptance incomplete');
const totals=Object.fromEntries(['nominal','danger','edge'].map(k=>[k,Object.values(store.counts).reduce((n,c)=>n+c[k],0)])),maxPosition=Math.max(...roundtrip.results.map(r=>r.positionErrorM)),maxVelocity=Math.max(...roundtrip.results.map(r=>r.allSampleSpeedErrorMps)),report=`# 其余功能场景模板补齐与检查结果

完成日期：2026-11-24。批次：functional-review-20261124。

## 完成结果

检查已有284个有效功能模板，其中本轮复核其余234个。94个模板（FM-038～FM-131）各缺10例危险场景，共补充940例；标称、边缘数量原已满足要求，保留现有合格记录。

最终284个模板逐个达到至少标称30例、危险10例、边缘10例，数量不足模板为0。有效合格具体场景合计16345例。

| 分类 | 入库前 | 本轮新增 | 入库后 |
| --- | ---: | ---: | ---: |
| 标称 | ${totals.nominal} | 0 | ${totals.nominal} |
| 危险 | ${totals.danger-940} | 940 | ${totals.danger} |
| 边缘 | ${totals.edge} | 0 | ${totals.edge} |
| 合计 | 15405 | 940 | 16345 |

新增940例已实际写入当前3100服务使用的本机数据库，并进入模板数量和功能单元/采样索引；保留模板ID、名称、分类、用户元数据及删除状态。新增94个独立上下文，未建立重复模板。

## 补齐方法与分类口径

保留原场景的主车轨迹、功能动作、天气、能见度、摩擦及本地状态输入，联动调整轨迹时间、触发时刻和速度。根据原生源轨迹，在有可核对车道的道路段配置逆向侵入车辆；停车/低速作业区使用从道路接近作业区的侵入车辆。新增车辆为实际Catalog实体，十个取值对应不同的真实速度/时序，不依靠无绑定的天气参数凑数量。

这批是原功能场景的工程扩展，未冒称标准原文要求了这些具体侵入参数。参数域、实际取值、源文件摘要和生成假设随用例保留。

分类沿用现有互斥策略，危险须通过实际双制动评估达到红/橙类，全力/比较减速度6/3m/s²，反应时间0.2s，提前量0.8～2.2s。940例均通过，未用预设标签接纳不确定或失败结果。

新批次的已记录主车运动与旧不减速基线分属不同采样组；倒车/低速场景使用带方向的独立低速模型和明确评估窗口，完整源XOSC及完整原生记录仍保留。旧记录有1956例不减速反事实基线碰撞、18例低速基线碰撞，但其配对制动参考为绿类，符合既有标称/边缘规则；这不等于原生参考场景执行失败。全部16345例的现存分类与记录中的互斥分类、配对制动参考一致。

## 修复与运行检查

- 234个源场景逐个完成3次原生执行，当前输入均自然结束，轨迹摘要一致；940例补充用例各3次，共2820次，全部通过。本轮当前源输入和新用例合计3522次成功重复执行。
- 对所有参与者（含隐藏对象）执行点速度及相邻帧位移速度检查。新增940例的两项最大值均约12.552039m/s，未超过60m/s工程异常门限。此门限不等于车辆动力学认证。
- FM-063、064、066、091、092的道闸原采用12m/0.1s横移来隐藏，改为在原释放时刻隐藏；保留开闸时序和主车动作。通过补充索引覆盖运行入口，原始文件及历史记录不覆盖。
- 道闸仍是本地显隐代理，不是机械执行器模型。危险交互在开闸后的明确窗口评估，避免早期显隐边界令风险结果不确定；完整场景仍可回放。
- 只读复核既有12905条归档的原生回放：资源SHA、帧时间、有限坐标、可见物理参与者运动及声明版本的XOSC模式均通过。保留47条历史非车辆道闸代理运动提示，未修改这些历史数据，也未将代理物当车辆动力学验收。另2500例为上轮四功能单元系列，本轮核对其记录未变化，没有声称重新执行全部历史用例。
- 1174份当前源/新增XOSC及Catalog通过声明版本XSD、相对地图/Catalog路径和道路引用校验。地图按字节保留，未更改geoReference、offset、道路几何或拓扑；本轮未重做全部旧XODR的外部标准认证。

首次并行验收有11条请求未完成，修正验收脚本的绝对临时目录、归档目录和地图上传调度后重试，最终940例全部通过。失败尝试仍保留，没有拿旧输入证据替代新输入。

## 可视化与界面验证

- 234个源模板全部在真实浏览器渲染起始、中间、结束三时点，保留702张截图。
- 94个补齐模板各取第1例危险场景，保留282张三时点截图，画布、轨迹、坐标和结束状态检查通过；合计984张。人工抽查道闸、停车、记忆泊车和低可见度画面。
- 将332条实际归档及其上下文、资源复制到隔离库，检查6个代表模板详情回放和实际数量（62、50、58、54、54、54），停车场看板58条、6例三维编辑器预览均通过，页面错误0。
- 没有声称16345例逐个人工观看或逐个完成三维检查。三维检查验证加载与播放；天气/能见度参数和本地接口状态不等于真实感知、真实车辆控制或物理天气效果验收，部分参与者仍用工程代理几何。

## 导出重导入与精度

6个代表危险场景完成合格场景包导出、ZIP CRC、包内XOSC→XODR/Catalog链接检查和本地原生重导入，均自然结束。比对采样点的信号灯、车灯、可见性和本地状态一致，最大位置差${maxPosition.toExponential(6)}m（约${(maxPosition*1000).toFixed(4)}mm）。新归档显式使用0.1mm位置简化容差，默认导出行为未改变；原始XOSC另存保留。

轨迹折点的瞬时速度在50ms位姿重采样后存在差异，本批最大${maxVelocity.toFixed(6)}m/s；稳定速度段单独检查通过。以上验证的是本地时序回放往返，不是测绘绝对精度、车辆动力学或外部仿真器兼容性证明。

## 原有功能和数据保护

- 入库前20553条库记录逐条摘要比对，变化/缺失0；原有876个项目版本变化/缺失0。
- 205个非本机源模板的615项原始XOSC、XODR和Catalog检查，变化0；29个本机源模板由上述数据库记录摘要保护。
- 生产数据库保持原目录；上轮155MB隔离验收库整体迁至本轮C盘证据目录，原D盘入口以目录联接保留，资源未删除。
- 全量回归847项通过、失败0，部署资源及Windows原生DLL检查通过。初次负载下有1条任务轮询超时，未改测试阈值，空闲后的单项与全量重跑均通过。

## 查看方法与证据位置

1. 重新打开场景库，选择“功能场景”。成功标志：本轮94个模板各新增10例危险场景。
2. 搜索原场景名（如“ETC识别后开闸通行”“露天停车场 · 泊出并入通道”），点击“场景 N”。原场景名称和历史记录保留。
3. 在列表筛选“危险”，选择名称末尾为001～010的新补充记录，查看评估区间、分类证据、回放或导入编辑器。
4. 导出场景包时保留包内目录结构；本轮6个代表包已核对相对路径。

当前源文件与预览在 src/web/assets/scenario-library/functional-review-20261124；原生重复执行、历史归档审计、入库保全、截图和往返结果在 output/functional-audit-20261124。逐模板最终数量见该目录 store-validation.json 的 counts；不足项 deficits 为空。报告不把本地参考模型结果表述为真实ADS或标准符合性通过。
`;
await writeFile('docs/functional-review-20261124-results.md',report);console.log(JSON.stringify({report:'docs/functional-review-20261124-results.md',totals,templates:284,passed:true}));
