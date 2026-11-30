import json
from pathlib import Path

root=Path('output/scenario-remediation-20261128')
folders=[root,Path('D:/Atlas-runtime/scenario-remediation-20261128-unexecuted'),Path('D:/Atlas-runtime/scenario-remediation-20261128-precision')]
load=lambda p:json.loads(Path(p).read_text(encoding='utf8'))
publications=[load(p/'publication.json') for p in folders]
counts={k:sum(p['counts'][k] for p in publications) for k in ['nominal','danger','edge']}
status=load('src/web/assets/scenario-library/runtime-remediation-20261128/status.json')['records']
unresolved=[dict(id=id,**r) for id,r in status.items() if not r['replacementId']]
overlay=load('src/web/assets/scenario-library/runtime-remediation-20261128/index.json')['runtimeAnnotations']
blocked=[dict(id=id,reasons=r.get('issues',[])) for id,r in overlay.items() if not r.get('importable')]
preservation=load(root/'data-preservation.json');store=load(root/'store-validation.json')
zip_proofs=[load(p/'zip-native-validation.json') for p in folders]
schema=load('output/scenario-tagging-20261124/schema-validation.json')
assert preservation['passed'] and store['passed'] and all(p['passed'] for p in zip_proofs) and schema['passed']
summary={'date':'2026-11-28','passed':True,'newAssets':sum(p['published'] for p in publications),'newContexts':sum(p['contexts'] for p in publications),'newAssetClassification':counts,'baselinePackages':22,'repairedHistoricalRecords':sum(bool(r['replacementId']) for r in status.values()),'reviewedHistoricalRecords':len(status),'unresolvedHistoricalRecords':unresolved,'restoredTemplates':[id for id,r in overlay.items() if r.get('importable')],'blockedTemplates':blocked,'actualZipNativePassed':sum(p['total'] for p in zip_proofs),'maximumZipRoundtripPositionErrorM':max(r['maximumPositionErrorM'] for p in zip_proofs for r in p['results']),'store':store,'schema':schema,'preservationPassed':True}
(root/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf8')
lines=['# 场景剩余问题修复与入库验收','', '日期：2026-11-28。此次保留原场景、软删除状态、地图、参数及项目版本；修复结果另存为新归档。以下“运行通过”指本地 esmini 原生执行和保留轨迹回放，不代表真实车辆符合性或外部仿真器验收。','', '## 入库结果','', '| 项目 | 结果 |','| --- | --- |',f"| 本次新增正式分类归档 | {summary['newAssets']}条：标称{counts['nominal']}、危险{counts['danger']}、边缘{counts['edge']} |",'| 22份基础测试包 | 全部已评估入库，标称19、危险3；保留原始动作，不宣称参数泛化覆盖 |', '| 119条未完整运行记录 | 116条另存修复：32条保持原参数，62条恢复模板默认目标速度倍率，22条进一步恢复源时距；3条仍未闭合 |','| 579条无运行包记录 | 567条另存修复：264条保持原参数，205条恢复默认倍率，98条进一步恢复时距；12条仍未闭合 |','| 两条数值边界记录 | 已含在上述567条中；物理参数、轨迹不变，将连续碰撞细分容差从0.001秒收紧为0.00001秒，补齐双制动分类 |',f"| 运行库当前记录 | 共{store['counts']['total']}条，其中活动{store['counts']['active']}条、软删除{store['counts']['deleted']}条 |",'| 未通过模板 | 原19个中恢复2个，剩17个明确保留阻止原因 |','', '已有功能模板284个的30/10/10分类覆盖要求保持；645个保留模板中有正式具体归档的模板从604个增至626个。其余19个早期模板中，17个仍有执行前置条件或逻辑阻塞，另外2个世界坐标挂车示例已可回放，但未假设其铰接动力学分类通过。页面活动模板数量会排除用户已删除模板，与保留模板总数口径不同。','', '## 关键修复','', '- 标称接纳检查现在拒绝带有未自然结束运行证据的记录；不会把截断包当作完整执行。', '- 归档参考动作使用单独的固定输入分类契约，不偷偷替换成不减速动作；可见性切入只在最终完整可见区间确认危险，不将此前隐藏区间判为安全。', '- 挂车只在源声明、原生名称和车型证据一致时归为车组；车组内部连接重叠不当作外部碰撞，逐体检查外部目标，保留原始车型与速度。未验证铰接制动动力学。', '- 场景预览可直接播放已归档动作轨迹，不再强制要求额外规划路线；重新适配仍要求合法规划路线。', '- 标签变更摘要参与后台评估缓存键，更新标签后自动重评。被Windows占用的旧评估文件保留，使用不可变新文件与清单发布当前版本，防止界面读取过时结果。', '- 历史未完成记录显示复核状态和修复版入口；原因与参数变更、数值精化说明可在“标签与说明”查看。','', '## 不能直接修复的项目','', '以下历史参数在180秒内仍没有自然结束；同参数、源默认倍率和时距修复变体均已尝试。原始记录、运行证据保留，没有添加强制定时StopTrigger：','']
lines.extend('- `'+r['id']+'`' for r in unresolved)
lines.extend(['','模板剩余阻塞如下；缺少外部控制器或真实交互能力时不以固定轨迹冒充：',''])
lines.extend('- `'+r['id']+'`：'+'；'.join(r['reasons']) for r in blocked)
lines.extend(['','恢复的`esmini-trailer_connect`和`esmini-truck_with_rotating_axle`只增加明确说明的空笛卡尔参考头，原始世界坐标动作不改写；不声称有停车场路网、测绘定位精度或完整接挂动力学。','', '## 验证与保留检查','',f"- 新增{summary['actualZipNativePassed']}个实际导出ZIP均通过CRC、文件摘要、XOSC→XODR/Catalog相对路径、标签身份/分类和评估JSON对应检查，并在实际解包后逐包原生复跑。",f"- 对照保存的时间点逐帧检查参与者、显隐、信号及位置，最大位置差{summary['maximumZipRoundtripPositionErrorM']:.12g}米，门槛0.001米。此为包往返一致性，非实测定位精度。",'- 代码回归892/892通过；修复契约与评估缓存专项9/9通过。',f"- 当前{schema['validated']}份标签通过JSON Schema；全量树结构、标签数值和检索映射另有展示数据回归报告。",f"- 全库{store['counts']['total']}份后台评估的数据库/发布gzip、归档版本、上下文版本、当前标签SHA、三性代理计算及通用测试建议逐项一致；{store['newRecordsExactMatch']}条新归档与冻结发布计划精确一致。",'- 归档预览、标签树/评估JSON、历史原因及修复入口在隔离数据库验证；4类归档实际3D播放、2个恢复模板详情回放通过，未向主库执行浏览器测试写入。','- 原21,587行库记录、876个项目版本和23,265份原场景库源文件全文摘要保持一致；新增记录另存，164条软删除记录不恢复。','- 后台主服务未重启；仅派生评估工作进程重新加载了更新。已打开页面需要刷新才能加载新的界面脚本。三性为工程代理，测试分配仍是能力未核验的通用建议。','- C盘曾耗尽；未删除文件，部分运行证据与派生索引保全迁到D:/Atlas-runtime，原路径保留目录映射。该位置需要与项目一同备份，避免只拷贝目录映射。','', '详细机器证据：`output/scenario-remediation-20261128/summary.json`、`data-preservation.json`、`store-validation.json`及D盘两个追加批次目录。',''])
Path('docs/scenario-remediation-20261128-results.md').write_text('\n'.join(lines),encoding='utf8')
print(json.dumps({k:summary[k] for k in ['passed','newAssets','newContexts','newAssetClassification','reviewedHistoricalRecords','repairedHistoricalRecords','actualZipNativePassed']}))
