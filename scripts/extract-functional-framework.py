"""Extract the May functional baseline without rewriting historical April identities."""
import argparse
import hashlib
import json
import re
from pathlib import Path
import openpyxl

p = argparse.ArgumentParser()
p.add_argument('--units', required=True)
p.add_argument('--products', required=True)
p.add_argument('--output', required=True)
p.add_argument('--web-output')
a = p.parse_args()
units_file, products_file = Path(a.units), Path(a.products)
read = lambda f: openpyxl.load_workbook(f, data_only=True)
units, category, family, current = [], '', '', None
for number, row in enumerate(read(units_file).active.values, 1):
    if number < 3:
        continue
    if row[0]:
        category = row[0].strip()
    if row[1]:
        family = row[1].strip()
    if row[2]:
        current = dict(id='fu-20260524-%03d' % (len(units)+1), name=row[2].strip(), category=category,
                       family=family, sourceRow=number, capabilities=[])
        units.append(current)
    if row[3] and current:
        current['capabilities'].append(dict(id=current['id']+'-cap-%03d' % (len(current['capabilities'])+1),
                                            name=str(row[3]).strip(), sourceRow=number))
assert len(units) == 43
book = read(products_file)
sheet = book.worksheets[0]
rows = list(sheet.values)
products = []
for col in range(4, 22):
    level = 'L2' if col < 13 else 'L3' if col < 18 else 'L4'
    products.append(dict(id='product-20260526-%02d' % (col-3), column=col+1, level=level,
                         name=rows[3][col], defined=rows[3][col] not in [None, '/']))
normalize = lambda s: re.sub(r'\s+', '', s)
aliases = {'本车道障碍物避让通行功能': '本车道障碍物避让功能',
           '环境显示和报警功能': '环境显示与报警功能', '绿波同行控制功能': '绿波通行控制功能'}
lookup = {normalize(u['name']):u for u in units}
relations, differences = [], []
for number, row in enumerate(rows, 1):
    if not row[3] or number < 6:
        continue
    raw = str(row[3]).strip()
    canonical = aliases.get(raw, raw)
    unit = lookup.get(normalize(canonical))
    if not unit:
        raise ValueError('Unmatched product unit: '+raw)
    if raw != unit['name']:
        differences.append(dict(row=number, original=raw, canonical=unit['name'],
                                handling='explicit-display-alias-original-preserved'))
    for product in products:
        mark = row[product['column']-1]
        if mark not in [None, '●', '○']:
            raise ValueError('Unknown mapping symbol')
        relations.append(dict(unitId=unit['id'], productId=product['id'], sourceRow=number,
                              sourceColumn=product['column'], sourceMark=mark,
                              state={'●':'filled-circle', '○':'open-circle', None:'unspecified'}[mark]))
result = dict(version='reference-20260524-20260526', units=units, products=products,
    productRelations=relations, nameDifferences=differences,
    rawProductRows=rows,
    nationalCrosswalk=dict(sheet=book.worksheets[1].title,rows=list(book.worksheets[1].values)),
    sources=[dict(name=f.name,sha256=hashlib.sha256(f.read_bytes()).hexdigest()) for f in [units_file,products_file]],
    sourceNotes=list(read(units_file).active.values)[0][0],
    semantics=dict(capabilities='design-reference-not-minimum-requirements', blank='unspecified-not-unsupported',
                   symbols='preserve-filled-and-open-circles-without-inventing-mandatory-optional-meaning',
                   missingLevels='L1/L5-product-mapping-not-provided', historicalIds='retain-april-identities'))
out = Path(a.output)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
if a.web_output:
    web = Path(a.web_output)
    web.parent.mkdir(parents=True,exist_ok=True)
    web.write_text(out.read_text(encoding='utf-8'),encoding='utf-8')
print(json.dumps(dict(units=len(units),products=sum(p['defined'] for p in products),slots=len(products),relations=len(relations),differences=len(differences))))
