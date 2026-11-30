import argparse,json,hashlib
from pathlib import Path
from openpyxl import load_workbook
parser=argparse.ArgumentParser();parser.add_argument('workbook');parser.add_argument('--output',default='output/scenario-tagging-20261124/workbook-extraction.json');args=parser.parse_args();source=Path(args.workbook);workbook=load_workbook(source,data_only=False);sheets=[]
for sheet in workbook:
 rows=[{'row':row[0].row,'cells':{cell.column_letter:cell.value for cell in row if cell.value is not None}} for row in sheet.iter_rows(max_col=53) if any(cell.value is not None for cell in row)]
 sheets.append({'sheet':sheet.title,'rows':sheet.max_row,'columns':sheet.max_column,'merges':[str(m) for m in sheet.merged_cells.ranges],'data':rows})
output=Path(args.output);output.parent.mkdir(parents=True,exist_ok=True);output.write_text(json.dumps({'name':source.name,'sha256':hashlib.sha256(source.read_bytes()).hexdigest(),'scope':'Source profile A:BA; cell merges and formulas are retained without evaluation','sheets':sheets},ensure_ascii=False,default=str,indent=2),encoding='utf8');print(json.dumps({'sheets':len(sheets),'sourceSha256':hashlib.sha256(source.read_bytes()).hexdigest()}))
