#!/usr/bin/env python3
"""Uso interno del conversor HTTP; también funciona desde la terminal.
python tools/convertir_un_archivo.py origen.pdf resultado.json
python tools/convertir_un_archivo.py origen.mpp resultado.json
"""
from pathlib import Path
import json,sys
from convertir_fuentes import extract_pdf,extract_mpp
source=Path(sys.argv[1]);target=Path(sys.argv[2])
if source.suffix.lower()=='.pdf':
    rows,groups,meta=extract_pdf(source,target.parent)
    result={'format':'estiba.budget.v2','parts':rows,'groups':groups,'source':meta,'note':f'PDF S10: {len(rows)} partidas; subtotales e impuestos separados.'}
else:
    tasks,meta=extract_mpp(source,target.parent)
    result={'tasks':[t for t in tasks if not t['summary'] and not t['milestone']],'source':meta,'note':'MPP: solo tareas de detalle; se debe verificar la asociación con partidas antes de guardar.'}
target.write_text(json.dumps(result,ensure_ascii=False),encoding='utf-8')
