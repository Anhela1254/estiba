#!/usr/bin/env python3
"""Extrae el presupuesto S10 y convierte Microsoft Project sin modificar originales.
Requiere Python 3.10+, Java 11+, PyMuPDF/openpyxl, mpxj==16.7.0 y jpype1==1.6.0.
Uso: python tools/convertir_fuentes.py --presupuesto archivo.pdf --programacion archivo.mpp --salida data
"""
import argparse,csv,json,re,hashlib,subprocess,unicodedata,shutil
from pathlib import Path
from decimal import Decimal,ROUND_HALF_UP
import openpyxl
from openpyxl.styles import Font,PatternFill,Alignment


def norm(s):
 return re.sub(r'[^A-Z0-9]','',unicodedata.normalize('NFKD',str(s).upper()).encode('ascii','ignore').decode())
def num(s):return Decimal(str(s).replace(',',''))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write_csv(path, rows, headers):
 with path.open('w',encoding='utf-8-sig',newline='') as f:
  w=csv.DictWriter(f,fieldnames=headers,extrasaction='ignore');w.writeheader();w.writerows(rows)

def extract_pdf(source,out):
 if shutil.which('pdftotext'):
  raw=subprocess.check_output(['pdftotext','-layout',str(source),'-']).decode()
 else:
  import fitz
  with fitz.open(source) as document:raw='\f'.join(page.get_text(sort=True) for page in document)
 leaf=re.compile(r'^\s*(\d{2}(?:\.\d{2})*)\s+(.+?)\s+(\S+)\s+([\d,]+\.\d+)\s+([\d,]+\.\d+)\s+([\d,]+\.\d+)\s*$')
 branch=re.compile(r'^\s*(\d{2}(?:\.\d{2})*)\s+(.+?)\s+([\d,]+\.\d+)\s*$')
 rows=[];groups=[];last=None
 for pg,page in enumerate(raw.split('\f'),1):
  last=None;started=False
  for line in page.splitlines():
   if re.match(r'^Item\s+',line):started=True;continue
   if not started:continue
   if 'Fecha :' in line or 'COSTO DIRECTO' in line:break
   m=leaf.match(line)
   if m:
    code,name,unit,q,price,partial=m.groups();last={'code':code,'name':name.strip(),'unit':unit,'q':float(num(q)),'price':float(num(price)),'sourcePartial':float(num(partial)),'sourcePage':pg};rows.append(last);continue
   m=branch.match(line)
   if m:
    code,name,partial=m.groups();last={'code':code,'name':name.strip(),'sourcePartial':float(num(partial)),'sourcePage':pg};groups.append(last);continue
   # Only wrapped descriptions between the description and quantity columns.
   if last and line.strip() and line.startswith(' ') and not re.search(r'\d{1,3}(?:,\d{3})*\.\d{2}\s*$',line) and not re.match(r'^\s*[-=]+\s*$',line):
    last['name']+=' '+line.strip()
 assert rows,'No se encontraron partidas S10 con unidad, metrado, precio y parcial'
 assert len({r['code'] for r in rows})==len(rows),'Codigos repetidos'
 mismatches=[]
 for r in rows:
  c=(Decimal(str(r['q']))*Decimal(str(r['price']))).quantize(Decimal('.01'),rounding=ROUND_HALF_UP)
  if c != Decimal(str(r['sourcePartial'])):mismatches.append({'code':r['code'],'calculated':float(c),'source':r['sourcePartial']})
 total=sum(Decimal(str(r['sourcePartial'])) for r in rows)
 totals={}
 for key,label in [('directo','COSTO DIRECTO'),('generales','GASTOS GENERALES 10%'),('utilidad','UTILIDAD 10%'),('subtotal','SUB TOTAL'),('igv','IGV 18%'),('total','PRSUPUESTO TOTAL')]:
  m=re.search(re.escape(label)+r'\s+([\d,]+\.\d{2})',raw);totals[key]=float(num(m.group(1))) if m else None
 assert total==Decimal(str(totals['directo'])),('No cuadra el costo directo',total,totals)
 meta={'source':source.name,'sha256':sha(source),'leafCount':len(rows),'groupCount':len(groups),'totals':totals,'roundingDifferences':mismatches,'rule':'Solo las filas con unidad, metrado, precio unitario y parcial son partidas. Subtitulos, gastos generales, utilidad e IGV se conservan separados.'}
 return rows,groups,meta

def extract_mpp(source,out):
 import jpype,mpxj
 jpype.startJVM()
 from org.mpxj.reader import UniversalProjectReader
 from org.mpxj.mspdi import MSPDIWriter
 p=UniversalProjectReader().read(str(source));tasks=[]
 quichuas=any('2629347' in str(t.getName()) for t in p.getTasks())
 def s(v):return '' if v is None else str(v)
 for t in p.getTasks():
  wbs=s(t.getWBS());levels=wbs.split('.');code=wbs
  if quichuas and len(levels)>=2 and levels[0]=='1' and levels[1].isdigit() and 2<=int(levels[1])<=7:
   code='.'.join([f'{int(levels[1])-1:02d}']+[f'{int(x):02d}' for x in levels[2:]])
  tasks.append({'sourceId':int(t.getID()),'sourceUid':int(t.getUniqueID()),'wbs':wbs,'code':code,'name':s(t.getName()),'start':s(t.getStart())[:10],'end':s(t.getFinish())[:10],'startTimestamp':s(t.getStart()),'endTimestamp':s(t.getFinish()),'duration':s(t.getDuration()),'summary':bool(t.getSummary()),'milestone':bool(t.getMilestone()),'percentComplete':float(t.getPercentageComplete() or 0),'predecessors':[{'uid':int(x.getPredecessorTask().getUniqueID()),'type':s(x.getType()),'lag':s(x.getLag())} for x in t.getPredecessors()]})
 MSPDIWriter().write(p,str(out/'PROGRAMACION_QUICHUAS.xml'))
 meta={'source':source.name,'sha256':sha(source),'taskCount':len(tasks),'leafCount':sum(not t['summary'] for t in tasks),'summaryCount':sum(t['summary'] for t in tasks),'start':min(t['start'] for t in tasks if t['start']),'end':max(t['end'] for t in tasks if t['end']),'reader':'MPXJ 16.7.0 / MSPDIWriter','note':'Se conservan horas, calendarios y vinculos en el XML. El sistema usa las fechas de inicio y fin; no recalcula el motor CPM de Microsoft Project.'}
 jpype.shutdownJVM();return tasks,meta

def main():
 a=argparse.ArgumentParser();a.add_argument('--presupuesto',type=Path,required=True);a.add_argument('--programacion',type=Path,required=True);a.add_argument('--salida',type=Path,default=Path('data'));args=a.parse_args();out=args.salida;out.mkdir(parents=True,exist_ok=True)
 rows,groups,bmeta=extract_pdf(args.presupuesto,out);tasks,smeta=extract_mpp(args.programacion,out)
 bycode={t['code']:t for t in tasks if not t['summary'] and t['code']};schedule=[];differences=[]
 for r in rows:
  t=bycode.get(r['code'])
  if t and norm(r['name'])==norm(t['name']):
   r.update(start=t['start'],end=t['end'],sourceUid=t['sourceUid'],sourceWbs=t['wbs']);schedule.append({k:r[k] for k in ['code','name','start','end','sourceUid','sourceWbs']})
  else:differences.append({'code':r['code'],'budgetName':r['name'],'scheduleName':t['name'] if t else None,'start':t['start'] if t else None,'end':t['end'] if t else None})
 meta={'budget':bmeta,'schedule':smeta,'matchedExact':len(schedule),'unmatched':differences,'mapping':'Se quita el primer nivel WBS y se resta uno al segundo nivel (INICIO ocupa 1.1). Se verifica tambien igualdad de nombre sin acentos/puntuacion; solo se asignan automaticamente las coincidencias verificadas.'}
 (out/'QUICHUAS_presupuesto.json').write_text(json.dumps({'format':'estiba.budget.v2','source':bmeta,'parts':rows,'groups':groups},ensure_ascii=False,indent=2))
 (out/'QUICHUAS_programacion.json').write_text(json.dumps({'source':smeta,'tasks':tasks},ensure_ascii=False,indent=2))
 (out/'VALIDACION_QUICHUAS.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2))
 write_csv(out/'QUICHUAS_partidas.csv',rows,['code','name','unit','q','price','start','end','sourcePage','sourcePartial','sourceUid','sourceWbs'])
 write_csv(out/'QUICHUAS_cronograma.csv',schedule,['code','name','start','end','sourceUid','sourceWbs'])
 write_csv(out/'QUICHUAS_tareas_originales.csv',tasks,['sourceId','sourceUid','wbs','code','name','start','end','duration','summary','milestone','percentComplete'])
 book=openpyxl.Workbook();book.remove(book.active)
 sheets=[('Partidas',rows,['code','name','unit','q','price','start','end','sourcePage','sourcePartial','sourceUid','sourceWbs']),('Cronograma',schedule,['code','name','start','end','sourceUid','sourceWbs']),('Resumen presupuesto',[{'concepto':k,'monto':v} for k,v in bmeta['totals'].items()],['concepto','monto']),('Agrupadores PDF',groups,['code','name','sourcePartial','sourcePage']),('Tareas MPP',tasks,['sourceId','sourceUid','wbs','code','name','start','end','duration','summary','milestone']),('Revisar coincidencias',differences,['code','budgetName','scheduleName','start','end'])]
 for name,data,cols in sheets:
  ws=book.create_sheet(name);ws.append(cols)
  for r in data:ws.append([r.get(c,'') for c in cols])
  ws.freeze_panes='A2';ws.auto_filter.ref=ws.dimensions
  for cell in ws[1]:cell.font=Font(color='FFFFFF',bold=True);cell.fill=PatternFill('solid',fgColor='123449')
  for i,c in enumerate(cols,1):ws.column_dimensions[openpyxl.utils.get_column_letter(i)].width=75 if 'name' in c.lower() else 18
  for row in ws.iter_rows(min_row=2):
   for c in row:c.alignment=Alignment(vertical='top',wrap_text=True)
 book.save(out/'QUICHUAS_datos_importables.xlsx')
 print(json.dumps({'partidas':len(rows),'costo_directo':bmeta['totals']['directo'],'tareas':len(tasks),'fechas_asociadas':len(schedule),'revisar':len(differences),'diferencias_redondeo':bmeta['roundingDifferences']},ensure_ascii=False))
if __name__=='__main__':main()
