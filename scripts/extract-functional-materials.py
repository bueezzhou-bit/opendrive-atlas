"""Preserve user-supplied functional material and trace each definition to its source."""
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--workbook', required=True)
parser.add_argument('--tunnel', required=True)
parser.add_argument('--output', required=True)
parser.add_argument('--libraries')
args = parser.parse_args()
if args.libraries:
    sys.path.insert(0, args.libraries)
import openpyxl
import pymupdf

output = Path(args.output)
output.mkdir(parents=True, exist_ok=True)
workbook, pdf = Path(args.workbook), Path(args.tunnel)
source = lambda p: dict(name=p.name, sha256=hashlib.sha256(p.read_bytes()).hexdigest())
book = openpyxl.load_workbook(workbook, data_only=True)
records = []
for sheet in book:
    rows = list(sheet.values)
    for number, row in enumerate(rows[1:], 2):
        if len(row) > 2 and row[2]:
            records.append(dict(sheet=sheet.title, row=number, title=row[2],
                                sourceClass=row[1], caseId=row[4], cells=list(row),
                                status='source-only-not-executed'))
document = pymupdf.open(pdf)
pages = [p.get_text() for p in document]
clean = '\n'.join('\n'.join(line for line in page.splitlines()
    if not re.search('工程学会2341|T/CSAE XX', line)) for page in pages)
heads = list(re.finditer(r'(?m)^6\.(\d+) ([^\n]+场景)\s*$', clean))
cases = []
for i, match in enumerate(heads):
    end = heads[i + 1].start() if i + 1 < len(heads) else clean.find('附录A', match.end())
    if end < 0:
        end = len(clean)
    body, ordinal = clean[match.end():end], match[1]
    sections = {}
    for part in ['1', '2', '3', '4']:
        section = re.search(r'6\.' + ordinal + r'\.' + part + r' [^\n]+\n(.*?)(?=6\.' + ordinal + r'\.\d+ |\Z)', body, re.S)
        sections[part] = section[1].strip() if section else ''
    cases.append(dict(id='TN-' + ordinal.zfill(3), title=match[2], clause='6.' + ordinal,
        description=sections['1'], parameterSourceText=sections['2'], terminationSourceText=sections['3'],
        requirementsSourceText=sections['4'], raw=body, status='definition-only-not-executed'))
tables = []
for index, page in enumerate(document):
    if index >= 10:
        tables.extend(dict(page=index + 1, bbox=list(t.bbox), rows=t.extract()) for t in page.find_tables().tables)
result = dict(sources=[source(workbook), source(pdf)], workbookRecords=records, tunnelCases=cases,
              tunnelTables=tables, tunnelPages=pages,
              limitations=['来源标称/危险/边缘分类不是本系统双制动评估结论。',
                           '源表引用的 variant.xml 未包含在附件中，不假定这些依赖存在。',
                           '场景定义提取不等于已构建、执行或验收。'])
(output / 'material-catalogue.json').write_text(json.dumps(result, ensure_ascii=False, indent=2, default=str), encoding='utf-8')
print(json.dumps(dict(records=len(records), tunnelCases=len(cases), tables=len(tables))))
