import hashlib,importlib.util,json,sqlite3,tempfile,unittest,zipfile
from pathlib import Path
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('assess_export',Path(__file__).resolve().parents[1]/'scripts/assess-standard-export.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
def sha(data):return hashlib.sha256(data).hexdigest()
class StandardAssessmentTests(unittest.TestCase):
 def test_parallel_copy_preserves_scene_data_and_original_tags_and_refuses_stale_evidence(self):
  with tempfile.TemporaryDirectory(prefix='atlas-historical-assessment-') as temporary:
   root=Path(temporary);source=root/'source.zip';destination=root/'new.zip';stage=root/'stage';data=root/'data';data.mkdir();db=sqlite3.connect(data/'atlas.sqlite');db.execute('CREATE TABLE library_records(bucket TEXT,id TEXT,version TEXT,payload TEXT,PRIMARY KEY(bucket,id))');mapping=b'<OpenDRIVE><header/></OpenDRIVE>';xml='<OpenSCENARIO><RoadNetwork><LogicFile filepath="maps/source.xodr"/></RoadNetwork></OpenSCENARIO>';map_ref={'$atlas':'blob','hash':sha(mapping),'size':len(mapping)};db.execute('INSERT INTO library_records VALUES(?,?,?,?)',('contexts','ctx','c1',json.dumps({'targetMap':map_ref})));scenes=[];tag_rows=[];original_payloads={}
   with zipfile.ZipFile(source,'w',zipfile.ZIP_DEFLATED) as z:
    for i in range(24):
     identifier='case-'+str(i);folder='标准场景集/大类/子类/功能/场景/标称场景/'+identifier;version='v1';scene={'id':identifier,'version':version,'templateId':'template','kind':'nominal','folder':folder,'values':{'v':50}};scenes.append(scene)
     entry={'kind':'nominal','xml':xml,'adaptedXml':xml,'values':{'v':50},'provenance':{'distributions':[{'id':'v','min':0,'max':100}]}};asset={'contextId':'ctx','templateId':'template','kind':'nominal','entry':entry};db.execute('INSERT INTO library_records VALUES(?,?,?,?)',('assets',identifier,'changed' if i==23 else version,json.dumps(asset)))
     files=[{'path':'maps/source.xodr','sha256':sha(mapping)},{'path':'scenario.xosc','sha256':sha(xml.encode())}];label={'scenario':{'id':identifier,'template_id':'template','kind':'nominal','source_stamp':version},'resources':{'source_xosc_sha256':sha(xml.encode()),'map_sha256':sha(mapping),'package_files':files},'actors':[],'tags':[],'observations':{'road_network':[]},'originalChinese':'原标签保留'*1000};raw=json.dumps(label,ensure_ascii=False).encode();tag_rows.append({'id':identifier,'tag_sha256':sha(raw)})
     for name,content in {folder+'/scenario.xosc':xml.encode(),folder+'/maps/source.xodr':mapping,folder+'/scenario-tags.json':raw}.items():z.writestr(name,content);original_payloads[name]=content
    z.writestr('标准场景集/导出清单.json',json.dumps({'templates':[{'id':'template'}],'scenes':scenes}));z.writestr('标准场景集/scene-tag-index.json',json.dumps({'scenes':tag_rows}))
   db.commit();db.close();source_bytes=source.read_bytes()
   with patch.multiple(module,SOURCE=source,DESTINATION=destination,STAGE=stage,DATA=data):module.main()
   self.assertEqual(source.read_bytes(),source_bytes)
   with zipfile.ZipFile(destination) as result:
    self.assertIsNone(result.testzip())
    for scene in scenes:
     folder=scene['folder'];a=json.loads(result.read(folder+'/scenario-assessment.json'));tag=json.loads(result.read(folder+'/scenario-tags.json'));self.assertEqual(tag.pop('assessment'),a);self.assertEqual(result.read(folder+'/scenario-tags.original.json'),original_payloads[folder+'/scenario-tags.json']);self.assertEqual(result.read(folder+'/scenario.xosc'),original_payloads[folder+'/scenario.xosc']);self.assertEqual(result.read(folder+'/maps/source.xodr'),mapping)
     if scene['id']=='case-23':self.assertIsNone(a['evaluation']['traits']['representativeness']['score']);self.assertEqual(a['evidence_binding']['status'],'unmatched')
     else:self.assertEqual(a['evaluation']['traits']['representativeness']['score'],100);self.assertEqual(a['evidence_binding']['status'],'exact_match')
     self.assertFalse(a['allocation']['physicalEligible'])
   with patch.multiple(module,SOURCE=source,DESTINATION=destination,STAGE=stage,DATA=data):
    with self.assertRaisesRegex(ValueError,'new destination'):module.main()

if __name__=='__main__':unittest.main()
