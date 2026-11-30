import importlib.util, io, json, sys, tempfile, unittest, zipfile
from unittest.mock import patch
from pathlib import Path

spec=importlib.util.spec_from_file_location('augment_export',Path(__file__).resolve().parents[1]/'scripts/augment-standard-export.py');helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
FOLDER='标准场景集/A/B/C/D/标称场景/0001'
SCENE={'folder':FOLDER}
XML=b'<OpenSCENARIO><CatalogLocations><VehicleCatalog><Directory path="catalogs"/></VehicleCatalog></CatalogLocations><RoadNetwork><LogicFile filepath="maps/source.xodr"/></RoadNetwork><Entities><ScenarioObject name="Ego"><CatalogReference catalogName="Vehicles" entryName="Car"/></ScenarioObject></Entities></OpenSCENARIO>'
CAT=b'<OpenSCENARIO><Catalog name="Vehicles"><Vehicle name="Car" vehicleCategory="car"/></Catalog></OpenSCENARIO>'
def package(xml=XML,catalog=CAT):
 buffer=io.BytesIO()
 with zipfile.ZipFile(buffer,'w',zipfile.ZIP_DEFLATED) as z:
  for path,data in {'scenario.xosc':xml,'catalogs/Vehicles.xosc':catalog,'maps/source.xodr':b'\xef\xbb\xbf<OpenDRIVE><header/></OpenDRIVE>','note.txt':b'\x00\xff\r\n'}.items():z.writestr(FOLDER+'/'+path,data)
 buffer.seek(0);return buffer

class ExportTaggingTests(unittest.TestCase):
 def test_case_map_catalog_entry_and_byte_hashes(self):
  with zipfile.ZipFile(package()) as z:
   xml,map_xml,actors,files,bindings=helper.inspect_case(z,SCENE,z.namelist(),set())
   self.assertEqual(len(files),4);self.assertEqual(len(bindings),2);self.assertEqual(actors,[{'id':'Ego','trajectories':[]}]);self.assertTrue(map_xml.startswith('<OpenDRIVE'))
   self.assertEqual(next(f['sha256'] for f in files if f['path']=='maps/source.xodr'),helper.sha(z.read(FOLDER+'/maps/source.xodr')))
 def test_cross_scene_map_rejected(self):
  with zipfile.ZipFile(package(XML.replace(b'maps/source.xodr',b'../other/map.xodr'))) as z:
   with self.assertRaisesRegex(ValueError,'Missing/cross-case'):helper.inspect_case(z,SCENE,z.namelist(),set())
 def test_missing_catalog_entry_rejected(self):
  with zipfile.ZipFile(package(catalog=CAT.replace(b'name="Car"',b'name="Other"'))) as z:
   with self.assertRaisesRegex(ValueError,'Missing catalog/entry'):helper.inspect_case(z,SCENE,z.namelist(),set())
 def test_raw_zip_copy_preserves_every_payload_including_bom_binary_and_unicode_paths(self):
  original=package();target=io.BytesIO()
  with zipfile.ZipFile(original) as source,zipfile.ZipFile(target,'w') as destination:
   for info in source.infolist():helper.copy_compressed(destination,source,info)
  target.seek(0);original.seek(0)
  with zipfile.ZipFile(original) as source,zipfile.ZipFile(target) as destination:
   self.assertIsNone(destination.testzip());self.assertEqual(source.namelist(),destination.namelist())
   for name in source.namelist():self.assertEqual(source.read(name),destination.read(name))
 def test_unsafe_or_external_references_rejected(self):
  for value in ['../../outside','C:/outside','https://example.com/map','/absolute']:
   with self.assertRaises(ValueError):helper.resolve('scene/file.xosc',value)
 def test_complete_export_and_checkpoint_resume_preserve_original_files(self):
  with tempfile.TemporaryDirectory(prefix='atlas-export-tags-') as directory:
   root=Path(directory);source=root/'original.zip';source.write_bytes(package().getvalue());stage=root/'stage'
   scene={'id':'original-case','templateId':'original-template','folder':FOLDER,'kind':'nominal','label':'Original title','version':'v1'}
   manifest={'snapshotAt':'2026-11-19','templates':[{'id':'original-template','functional':{}}],'scenes':[scene]}
   with zipfile.ZipFile(source,'a',zipfile.ZIP_DEFLATED) as z:z.writestr('标准场景集/导出清单.json',json.dumps(manifest))
   before=source.read_bytes()
   for name,resume in [('first.zip',False),('resumed.zip',True)]:
    destination=root/name;arguments=['augment',str(source),str(destination),'--stage',str(stage)]+(['--resume'] if resume else [])
    with patch.object(sys,'argv',arguments):helper.main()
    with zipfile.ZipFile(source) as original,zipfile.ZipFile(destination) as updated:
     self.assertIsNone(updated.testzip())
     for p in original.namelist():self.assertEqual(original.read(p),updated.read(p))
     doc=json.loads(updated.read(FOLDER+'/scenario-tags.json'));self.assertEqual(doc['scenario']['id'],'original-case');self.assertFalse(doc['scenario']['execution_verified']);self.assertEqual(len(doc['resources']['package_files']),4)
     guide=updated.read('标准场景集/scene-tag-guide.zh-CN.md').decode();self.assertIn('`ego_vehicle.ego_speed`',guide)
   self.assertEqual(source.read_bytes(),before)

if __name__=='__main__':unittest.main()
