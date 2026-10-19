import urllib.request,json,pathlib,hashlib
op=urllib.request.build_opener();op.addheaders=[('User-Agent','OpenDRIVE-Atlas asset importer')]
root=pathlib.Path('src/web/assets/skies');root.mkdir(exist_ok=True);records=[]
for mode,name in [('day','kloofendal_48d_partly_cloudy_puresky'),('sunset','industrial_sunset_02_puresky'),('night','rogland_clear_night')]:
 meta=json.load(op.open('https://api.polyhaven.com/files/'+name,timeout=30))['hdri']['2k']['hdr'];b=(root/(mode+'.hdr')).read_bytes() if (root/(mode+'.hdr')).exists() else op.open(meta['url'],timeout=30).read();assert hashlib.md5(b).hexdigest()==meta['md5'];(root/(mode+'.hdr')).write_bytes(b);records.append(dict(mode=mode,file=mode+'.hdr',source='https://polyhaven.com/a/'+name,url=meta['url'],sha256=hashlib.sha256(b).hexdigest(),bytes=len(b),license='CC0-1.0'));print(mode,len(b),flush=True)
(root/'manifest.json').write_text(json.dumps(records,indent=2),encoding='utf-8')
