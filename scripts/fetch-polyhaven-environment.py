import json,urllib.request,pathlib,hashlib,concurrent.futures
opener=urllib.request.build_opener();opener.addheaders=[('User-Agent','OpenDRIVE-Atlas asset importer')];urllib.request.install_opener(opener)
root=pathlib.Path('src/web/assets/polyhaven')
for asset in ['modular_factory_facade','painted_wooden_bench','exterior_aircon_unit']:
 data=json.load(urllib.request.urlopen('https://api.polyhaven.com/files/'+asset))['gltf']['1k']['gltf']
 folder=root/asset;folder.mkdir(parents=True,exist_ok=True)
 entries=[(asset+'_1k.gltf',data),*data.get('include',{}).items()]
 def download(item):
  name,meta=item;target=folder/name;target.parent.mkdir(parents=True,exist_ok=True)
  content=target.read_bytes() if target.exists() else urllib.request.urlopen(meta['url'],timeout=90).read()
  if hashlib.md5(content).hexdigest()!=meta['md5']:raise ValueError(name+' checksum mismatch')
  target.write_bytes(content)
  return dict(file=name,url=meta['url'],bytes=len(content),sha256=hashlib.sha256(content).hexdigest())
 with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:files=list(pool.map(download,entries))
 (folder/'manifest.json').write_text(json.dumps(dict(source='https://polyhaven.com/a/'+asset,license='CC0-1.0',files=files),indent=2),encoding='utf-8')
 print(asset,len(files),sum(f['bytes'] for f in files),flush=True)
