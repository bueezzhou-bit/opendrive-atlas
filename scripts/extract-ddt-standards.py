"""Extract supplied draft standards without changing the source DOCX files."""
import argparse
import hashlib
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'


def text(node):
    return ''.join(t.text or '' for t in node.iter(W + 't'))


def parameter(row, ordinal):
    name, raw = row[1], row[2]
    unit = 'km/h' if 'km/h' in raw else 'm' if re.search(r'\d\s*m(?:\b|～)', raw) else None
    span = re.fullmatch(r'\s*(\d+(?:\.\d+)?)\s*(?:km/h|m)?\s*[～~—-]\s*(\d+(?:\.\d+)?)\s*(?:km/h|m)?\s*', raw)
    result = {'id': 'P%02d' % ordinal, 'sourceOrdinal': row[0], 'name': name, 'raw': raw, 'unit': unit, 'type': 'source-expression'}
    if span:
        result.update(type='number', min=float(span[1]), max=float(span[2]))
    elif '、' in raw and not re.search('[（(]', raw):
        result.update(type='enum', values=raw.split('、'))
    return result


def extract(file, prefix, heading_style, output):
    with ZipFile(file) as archive:
        document = ET.fromstring(archive.read('word/document.xml'))
        relations = {n.get('Id'): n.get('Target') for n in ET.fromstring(archive.read('word/_rels/document.xml.rels'))}
        blocks = []
        for index, node in enumerate(document.find(W + 'body')):
            if node.tag == W + 'p':
                style = node.find(W + 'pPr/' + W + 'pStyle')
                blocks.append({'index': index, 'kind': 'paragraph', 'text': text(node), 'style': style.get(W + 'val') if style is not None else '',
                               'images': [relations[n.get(R + 'embed')] for n in node.iter(A + 'blip') if n.get(R + 'embed') in relations],
                               'commentIds': [n.get(W + 'id') for n in node.iter(W + 'commentRangeStart')],
                               'deletedText': ''.join(t.text or '' for t in node.iter(W + 'delText'))})
            elif node.tag == W + 'tbl':
                blocks.append({'index': index, 'kind': 'table', 'rows': [['\n'.join(text(p) for p in cell.findall(W + 'p')) for cell in row.findall(W + 'tc')] for row in node.findall(W + 'tr')]})
        comments = []
        if 'word/comments.xml' in archive.namelist():
            comments = [{'id': n.get(W + 'id'), 'text': text(n)} for n in ET.fromstring(archive.read('word/comments.xml'))]
        chapter = next(b['index'] for b in blocks if b.get('text') in ['试验场景集', '测试场景集'])
        appendix = next(b['index'] for b in blocks if b['index'] > chapter and b.get('text', '').replace(' ', '').startswith('附录A'))
        starts = [b['index'] for b in blocks if chapter < b['index'] < appendix and b.get('style') == heading_style and b.get('text')]
        appendix_tables = {}
        current = None
        for block in blocks:
            if block['index'] < appendix:
                continue
            match = re.search(r'表\s*A[.．]\s*(\d+)', block.get('text', ''))
            if match:
                current = int(match[1])
                appendix_tables.setdefault(current, [])
            if block['kind'] == 'table' and current:
                appendix_tables[current].append(block)
        cases = []
        for ordinal, begin in enumerate(starts, 1):
            end = starts[ordinal] if ordinal < len(starts) else appendix
            content = [b for b in blocks if begin <= b['index'] < end]
            groups, group = {}, 'title'
            for block in content:
                if block.get('text') in ['场景描述', '场景参数表', '结束条件', '通过要求']:
                    group = block['text']
                    continue
                groups.setdefault(group, []).append(block)
            parameters = [parameter(row, i + 1) for i, row in enumerate([r for b in groups.get('场景参数表', []) if b['kind'] == 'table' for r in b['rows'][1:] if len(r) >= 3])]
            sentences = lambda key: [b['text'] for b in groups.get(key, []) if b['kind'] == 'paragraph' and b['text'] and not (re.match(r'^图\s*\d', b['text']) or len(b['text']) < 70 and b['text'].endswith('示意图'))]
            images = []
            for b in content:
                for image in b.get('images', []):
                    target = output / (prefix + '-%03d' % ordinal) / ('source-' + Path(image).name)
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(archive.read('word/' + image))
                    images.append(str(target.relative_to(output)).replace('\\', '/'))
            relevant = {i for b in content for i in b.get('commentIds', [])}
            case = {'id': prefix + '-%03d' % ordinal, 'clause': '6.' + str(ordinal), 'title': content[0]['text'], 'sourceBlocks': [begin, end - 1],
                    'description': '\n'.join(sentences('场景描述')), 'parameters': parameters, 'termination': sentences('结束条件'), 'requirements': sentences('通过要求'),
                    'sourceImages': images, 'comments': [c for c in comments if c['id'] in relevant], 'appendixTables': appendix_tables.get(ordinal, []),
                    'pending': [], 'sourceCategory': 'work-zone' if prefix == 'WZ' else 'intersection'}
            for table in case['appendixTables']:
                headers = table['rows'][0]
                for row in table['rows'][1:]:
                    if len(row) != len(headers):
                        case['pending'].append({'code': 'appendix-table-shape', 'tableBlock': table['index'], 'row': row[0]})
                        continue
                    for column, header in enumerate(headers):
                        if column == 0 or not re.fullmatch(r'\d+(?:\.\d+)?', row[column].strip()):
                            continue
                        def semantic(value):
                            if '试验车辆初始速度' in value: return 'ego-speed'
                            if '目标车辆初始速度' in value: return 'target-speed'
                            if '曲率半' in value: return 'radius'
                            return re.sub(r'[\s（()）]', '', value)
                        matches = [p for p in parameters if semantic(p['name']) == semantic(header)]
                        for p in matches:
                            value = float(row[column])
                            if p['type'] == 'number' and not p['min'] <= value <= p['max']:
                                case['pending'].append({'code': 'appendix-outside-main-range', 'tableBlock': table['index'], 'row': row[0], 'parameter': p['id'], 'name': p['name'], 'value': value, 'mainRange': [p['min'], p['max']]})
            if prefix == 'WZ':
                case['pending'].append({'code': 'work-zone-level-criteria', 'message': '按用户确认以正文生成；批注中 L2/L3 分级判据尚未完整定稿。'})
            cases.append(case)
        return {'id': prefix, 'name': file.name, 'sha256': hashlib.sha256(file.read_bytes()).hexdigest(), 'status': 'supplied-review-draft',
                'trackedInsertions': len(list(document.iter(W + 'ins'))), 'trackedDeletions': len(list(document.iter(W + 'del'))),
                'comments': comments, 'generalRequirements': [b for b in blocks if b['index'] < chapter and b.get('text') and b['index'] > 50], 'cases': cases}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--work-zone', required=True, type=Path)
    parser.add_argument('--intersection', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    sources = [extract(args.intersection, 'IX', 'a8', args.output), extract(args.work_zone, 'WZ', 'a3', args.output)]
    catalogue = {'version': 1, 'scope': 'source-category-and-parameter-coverage', 'decisions': {'parameterPriority': 'main-text', 'appendixConflicts': 'retain-pending-do-not-dispatch', 'comments': 'retain-not-normative'}, 'sources': sources}
    (args.output / 'source-catalogue.json').write_text(json.dumps(catalogue, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'cases': {s['id']: len(s['cases']) for s in sources}, 'mainParameters': sum(len(c['parameters']) for s in sources for c in s['cases']), 'appendixRows': sum(len(t['rows']) - 1 for s in sources for c in s['cases'] for t in c['appendixTables']), 'conflicts': sum(len(c['pending']) for s in sources for c in s['cases'])}))


if __name__ == '__main__':
    main()
