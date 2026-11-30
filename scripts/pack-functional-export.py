import sys, os, json, time, zipfile, hashlib, posixpath, struct, xml.etree.ElementTree as ET
from pathlib import Path
root, destination = Path(sys.argv[1]), Path(sys.argv[2])
temporary = Path(str(destination) + '.partial')
if destination.exists() or temporary.exists():
    raise RuntimeError('Refusing to overwrite an existing export')
seen, checked, size, map_hashes = set(), 0, 0, set()
def copy_compressed(target, source, name, destination):
    # Retain validated DEFLATE bytes; only hierarchy names and ZIP offsets change.
    original=source.getinfo(name); source.fp.seek(original.header_offset)
    header=source.fp.read(30); name_len,extra_len=struct.unpack_from('<HH',header,26)
    source.fp.seek(name_len+extra_len,1); data=source.fp.read(original.compress_size)
    info=zipfile.ZipInfo(destination); info.compress_type=original.compress_type
    info.CRC=original.CRC; info.file_size=original.file_size; info.compress_size=original.compress_size
    info.flag_bits=0x800; info.header_offset=target.fp.tell()
    if info.header_offset>=zipfile.ZIP64_LIMIT: raise ValueError('ZIP requires a larger raw-copy offset')
    target._writecheck(info); target._didModify=True
    target.fp.write(info.FileHeader(False)); target.fp.write(data)
    target.filelist.append(info); target.NameToInfo[info.filename]=info; target.start_dir=target.fp.tell()
def local(tag): return tag.rsplit('}', 1)[-1]
def resolve(base, ref):
    result = posixpath.normpath(posixpath.join(posixpath.dirname(base), ref.replace('\\', '/')))
    if result.startswith('../') or result.startswith('/') or ':' in result: raise ValueError('External dependency: ' + ref)
    return result
with zipfile.ZipFile(temporary, 'x', zipfile.ZIP_DEFLATED, compresslevel=3, allowZip64=True) as target:
    while True:
        try: manifest = json.loads((root / 'manifest.json').read_text(encoding='utf-8'))
        except (FileNotFoundError, json.JSONDecodeError):
            time.sleep(2); continue
        for row in manifest['scenes']:
            if row['id'] in seen: continue
            content = (root / row['package']).read_bytes()
            if hashlib.sha256(content).hexdigest() != row['sha256']: raise ValueError('Package hash mismatch')
            import io
            with zipfile.ZipFile(io.BytesIO(content)) as source:
                if source.testzip(): raise ValueError('Invalid package CRC')
                files = set(source.namelist())
                for name in files:
                    if not name.endswith('.xosc'): continue
                    tree = ET.fromstring(source.read(name))
                    parameters = {n.attrib['name']: n.attrib.get('value','') for n in tree.iter() if local(n.tag)=='ParameterDeclaration'}
                    directories = [n.attrib['path'] for n in tree.iter() if local(n.tag)=='Directory']
                    for n in tree.iter():
                        if local(n.tag)=='LogicFile':
                            path = resolve(name, n.attrib['filepath'])
                            if path not in files: raise ValueError('Missing map: '+path)
                            map_bytes=source.read(path); digest=hashlib.sha256(map_bytes).digest()
                            if digest not in map_hashes:
                                if ET.fromstring(map_bytes).tag != 'OpenDRIVE': raise ValueError('Invalid XODR')
                                map_hashes.add(digest)
                        if local(n.tag)=='CatalogReference':
                            catalog = n.attrib['catalogName']; catalog = parameters.get(catalog[1:], catalog) if catalog.startswith('$') else catalog
                            candidates = [resolve(name, d+'/'+catalog+'.xosc') for d in directories]
                            valid = [p for p in candidates if p in files]
                            if not valid: raise ValueError('Missing catalog: '+catalog)
                            if not any(any(e.attrib.get('name')==n.attrib['entryName'] for e in ET.fromstring(source.read(p)).iter()) for p in valid): raise ValueError('Missing catalog entry')
                        if 'filepath' in n.attrib and local(n.tag)!='LogicFile':
                            if resolve(name,n.attrib['filepath']) not in files: raise ValueError('Missing external resource')
                for name in sorted(files):
                    copy_compressed(target,source,name,row['folder']+'/'+name); size += source.getinfo(name).file_size
            seen.add(row['id']); checked += 1
            if checked % 100 == 0: print(json.dumps({'packaged':checked,'snapshot':manifest['snapshotRecords']}), flush=True)
        if manifest.get('finishedAt'):
            if not manifest.get('passed') or manifest['errors']: raise ValueError('Export source errors: '+str(manifest['errors'][:3]))
            if len(seen)!=manifest['snapshotRecords']: raise ValueError('Incomplete export')
            for template in manifest['templates']:
                for kind in ['标称场景','危险场景','边缘场景']: target.writestr(template['folder']+'/'+kind+'/', b'')
            target.writestr('标准场景集/导出清单.json', json.dumps(manifest,ensure_ascii=False,indent=2))
            note = f"当前归档快照：{manifest['snapshotAt']}\n功能模板：{len(manifest['templates'])}；具体场景：{checked}。\n按主功能单元归属导出；关联功能保留在清单中，未重复计数。\n每个具体场景目录内 scenario.xosc 使用相对路径关联 maps/source.xodr，Catalog 位于 catalogs。\n这是导出时点的已有归档，后续生成不自动加入本包；空分类目录表示此快照无该类归档。\n原始场景与数据库未修改。工程场景执行不代表被测驾驶系统符合性通过。\n"
            target.writestr('标准场景集/使用说明.txt',note)
            break
        time.sleep(3)
with zipfile.ZipFile(temporary) as archive:
    corrupt = archive.testzip()
    if corrupt: raise ValueError('Final ZIP CRC mismatch: '+corrupt)
temporary.rename(destination)
report = {'passed':True,'scenarios':checked,'templates':len(manifest['templates']),'uncompressedBytes':size,'zipBytes':destination.stat().st_size,'snapshotAt':manifest['snapshotAt'],'dependencyChecks':'All XOSC map paths, catalog files and entries resolved inside each case; final ZIP CRC verified','output':str(destination)}
(root/'verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(report,ensure_ascii=False),flush=True)
