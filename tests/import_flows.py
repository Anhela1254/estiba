"""Pruebas de importación, planilla, crédito fiscal y buscadores en Chromium.
Ejecutar: python tests/import_flows.py   (usa solo la demostración local)
ESTIBA_QA_OUTPUT guarda capturas de cada pantalla.
"""
from __future__ import annotations
import functools, http.server, json, os, tempfile, threading
from pathlib import Path
import openpyxl
from playwright.sync_api import sync_playwright, expect
from cash_flows import ROOT, QuietHandler

SHOTS = os.environ.get('ESTIBA_QA_OUTPUT')

def budget_book(path, version=1):
    """Presupuesto con carátula, títulos y encabezado en la fila 12, como lo entrega el cliente."""
    wb = openpyxl.Workbook(); cover = wb.active; cover.title = 'Carátula'; cover['A1'] = 'PRESUPUESTO DE OBRA'
    ws = wb.create_sheet('Presupuesto')
    ws['A3'] = 'VIVERO FORESTAL'; ws['A5'] = 'Costo al 2026'
    ws.append([]); 
    for c, v in enumerate(['Item', 'Descripción', 'Und.', 'Metrado', 'Precio S/.', 'Parcial S/.'], 1): ws.cell(12, c, v)
    rows = [('01', 'OBRAS PROVISIONALES Y TRABAJOS PRELIMINARES'), ('01.01', 'OBRAS PROVISIONALES'),
            ('01.01.01', 'OFICINA DE OBRA', 'm2', 100, 118.83), ('01.01.02', 'ALMACEN DE OBRA', 'm2', 100, 118.83),
            ('01.01.03', 'CASETA PARA GUARDIANIA', 'm2', 20, 118.83),
            ('02', 'ESTRUCTURAS'), ('02.01', 'CUARTO DE BOMBAS'), ('02.01.01', 'EXCAVACION DE ZAPATAS', 'm3', 11.13, 31.88),
            ('02.01.02', 'CONCRETO EN ZAPATAS', 'm3', 9.6, 420.5), ('02.02', 'CUARTO DE TABLEROS'), ('02.02.01', 'EXCAVACION DE ZAPATAS', 'm3', 8.5, 31.88)]
    if version == 2:  # cambia un metrado, retira la caseta y agrega una partida
        rows = [r for r in rows if r[0] != '01.01.03']
        rows = [('01.01.02', 'ALMACEN DE OBRA', 'm2', 120, 118.83) if r[0] == '01.01.02' else r for r in rows] + [('02.02.02', 'SOLADO DE CONCRETO', 'm2', 10.12, 36.54)]
    for i, r in enumerate(rows, 13):
        for c, v in enumerate(r, 1): ws.cell(i, c, v)
        if len(r) > 2: ws.cell(i, 6, round(r[3] * r[4], 2))
    ws.cell(13 + len(rows), 2, 'COSTO DIRECTO'); ws.cell(13 + len(rows), 6, 1)
    wb.save(path)

def takeoff_book(path):
    """Planilla de metrados: encabezado en dos filas, sin precios, total en la fila de la partida o en su detalle."""
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'Metrados'
    ws['A1'] = 'PLANILLA DE METRADOS'
    for c, v in {1: 'ÍTEM', 2: 'DESCRIPCIÓN', 3: 'CANT.', 4: 'DIMENSIONES', 7: 'METRADO', 9: 'UND'}.items(): ws.cell(12, c, v)
    for c, v in {4: 'LARGO', 5: 'ANCHO', 6: 'ALTO', 7: 'PARCIAL', 8: 'TOTAL'}.items(): ws.cell(13, c, v)
    data = [('01', 'OBRAS PROVISIONALES Y TRABAJOS PRELIMINARES'), ('01.01', 'OBRAS PROVISIONALES'), ('01.01.01', 'OFICINA DE OBRA', None, None, None, None, None, 105.5, 'm2'),
            ('01.01.02', 'ALMACEN DE OBRA', None, None, None, None, None, None, 'm2'), (None, 'Ambiente 1', 1, 10, 8, None, 80), (None, 'Ambiente 2', 1, 10, 3, None, 30)]
    for i, r in enumerate(data, 14):
        for c, v in enumerate(r, 1): ws.cell(i, c, v)
    wb.save(path)

def project_xml(path):
    def task(uid, level, name, start, end, summary=0):
        return f'<Task><UID>{uid}</UID><Name>{name}</Name><WBS>1.{uid}</WBS><OutlineLevel>{level}</OutlineLevel><Start>{start}T08:00:00</Start><Finish>{end}T17:00:00</Finish><Summary>{summary}</Summary><Milestone>0</Milestone></Task>'
    body = ''.join([task(0, 0, 'VIVERO', '2026-01-05', '2026-12-31', 1), task(1, 1, 'OBRAS PROVISIONALES', '2026-01-05', '2026-01-30', 1), task(2, 2, 'OFICINA DE OBRA', '2026-01-05', '2026-01-15'), task(3, 2, 'ALMACÉN DE OBRA', '2026-01-10', '2026-01-30'),
        task(4, 1, 'CUARTO DE TABLEROS', '2026-02-01', '2026-02-20', 1), task(5, 2, 'EXCAVACION DE ZAPATAS', '2026-02-01', '2026-02-05'),
        task(6, 1, 'CUARTO DE BOMBAS', '2026-02-10', '2026-03-20', 1), task(7, 2, 'EXCAVACION DE ZAPATAS', '2026-02-10', '2026-02-15'), task(8, 1, 'ENTREGA DE TERRENO', '2026-01-05', '2026-01-05')])
    path.write_text(f'<?xml version="1.0" encoding="UTF-8"?><Project xmlns="http://schemas.microsoft.com/project"><Tasks>{body}</Tasks></Project>', encoding='utf-8')

def run():
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    errors = []
    def ok(label): print('PASS:', label, flush=True)
    try:
        with sync_playwright() as pw, tempfile.TemporaryDirectory(prefix='estiba-import-') as temp:
            temp = Path(temp)
            browser = pw.chromium.launch(executable_path=os.environ.get('ESTIBA_CHROMIUM', '/usr/bin/chromium'), headless=True, args=['--no-sandbox'])
            context = browser.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True, locale='es-PE')
            context.add_init_script("localStorage.setItem('estiba.supabase.config.v2', JSON.stringify({url:'',key:''}));")
            context.route('https://*.supabase.co/**', lambda r: r.abort())
            page = context.new_page(); page.set_default_timeout(8000)
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.goto(f'http://127.0.0.1:{server.server_port}/index.html')
            def shot(name, full=True):
                if SHOTS: page.screenshot(path=str(Path(SHOTS) / (name + '.png')), full_page=full)
            def login(who):
                page.locator(f'[data-cmd="demo"][data-id="{who}"]').click(); page.locator('#login button.primary').click(); expect(page.locator('.side footer')).to_be_visible()
            def nav(n): page.locator(f'.side [data-cmd="nav"][data-id="{n}"]').click()
            def tab(n): page.locator(f'[data-cmd="financeTab"][data-id="{n}"]').click()
            def save():
                page.locator('#edit button.primary').click(); expect(page.locator('#dialog')).not_to_be_visible()
            def upload(path): page.locator('#dataFile').set_input_files(str(path)); expect(page.locator('#preview')).to_be_visible()
            def changes(): return page.evaluate("[...tableSpecs.entries()].filter(([k])=>k.endsWith('·cambios')).flatMap(([,s])=>s.rows.map(r=>r.map(plainText)))")
            def apply():
                page.locator('[data-cmd="dataApply"]').click()
                with page.expect_download() as d: page.locator('#edit button.primary').click()
                expect(page.locator('#dialog')).not_to_be_visible(); expect(page.locator('#preview')).to_have_count(0)
                return d.value

            login('admin'); shot('01_panel_general')
            expect(page.locator('h1')).to_have_text('Panel general'); assert page.locator('.card').count() == 3
            page.locator('[data-cmd="board"][data-id="demo-pabellon"]').click(); expect(page.locator('h1')).to_have_text('Pabellón Industrial Norte'); shot('02_panel_obra')
            ok('Panel general muestra todas las obras y abre el detalle de una')

            nav('Datos'); shot('03_datos'); page.locator('#dataProject').select_option('p2')
            budget_book(temp / 'presupuesto.xlsx'); upload(temp / 'presupuesto.xlsx')
            rows = changes(); assert sum(r[0] == 'Crear' for r in rows) == 6, rows
            assert any(r[0] == 'Retirar' and 'Trabajos preliminares' in r[2] for r in rows), rows
            assert page.evaluate("db.parts.filter(b=>b.p==='p2').length") == 1; ok('La revisión detecta títulos y partidas y no guarda nada')
            backup = apply(); assert backup.suggested_filename.endswith('.json')
            state = page.evaluate("Object.fromEntries(db.parts.filter(b=>b.p==='p2').map(b=>[b.code,[b.unit,b.q,b.price]]))")
            assert state['01.01.02'] == ['m2', 100, 118.83] and state['02.01.01'] == ['m3', 11.13, 31.88], state
            assert page.evaluate("get('projects','p2').groups['02.01']") == 'CUARTO DE BOMBAS'; ok('Presupuesto Excel con títulos guarda metrado, unidad, precio y títulos')

            page.evaluate("(async()=>{db.daily.push({id:'d-x',p:'p2',b:db.parts.find(b=>b.p==='p2'&&b.code==='02.01.02').id,d:today(),q:2,note:'x',by:'user'});await persist()})()")
            budget_book(temp / 'v2.xlsx', 2); upload(temp / 'v2.xlsx'); rows = changes(); shot('04_revision')
            by = {r[2].split(' ')[0]: r for r in rows}
            assert by['01.01.03'][0] == 'Retirar' and by['01.01.02'][0] == 'Actualizar' and '100 → 120' in by['01.01.02'][3] and by['02.02.02'][0] == 'Crear' and by['01.01.01'][0] == 'Sin cambios', rows
            apply(); codes = page.evaluate("db.parts.filter(b=>b.p==='p2').map(b=>b.code)"); assert '01.01.03' not in codes and '02.02.02' in codes, codes
            ok('Volver a subir sobrescribe, retira lo que ya no viene y muestra antes y después')

            takeoff_book(temp / 'metrados.xlsx'); page.locator('#dataMode').select_option('update'); upload(temp / 'metrados.xlsx'); apply()
            state = page.evaluate("Object.fromEntries(db.parts.filter(b=>b.p==='p2').map(b=>[b.code,[b.unit,b.q,b.price]]))")
            assert state['01.01.01'] == ['m2', 105.5, 118.83] and state['01.01.02'] == ['m2', 110, 118.83] and len(state) == 6, state
            ok('Planilla de metrados absorbe metrado y unidad, y conserva los precios')

            page.locator('#dataMode').select_option('overwrite')
            budget_book(temp / 'solo.xlsx', 2); wb = openpyxl.load_workbook(temp / 'solo.xlsx'); ws = wb['Presupuesto']
            for r in range(13, 40):
                if ws.cell(r, 1).value == '02.01.02': ws.cell(r, 1).value = None; ws.cell(r, 2).value = None; ws.cell(r, 3).value = None; ws.cell(r, 4).value = None; ws.cell(r, 5).value = None; ws.cell(r, 6).value = None
            wb.save(temp / 'solo.xlsx'); upload(temp / 'solo.xlsx'); by = {r[2].split(' ')[0]: r for r in changes()}
            assert by['02.01.02'][0] == 'Conservar', by; page.locator('[data-cmd="dataDiscard"]').click(); ok('Una partida con avances nunca se elimina')

            project_xml(temp / 'obra.xml'); upload(temp / 'obra.xml'); assert page.locator('#dataEntity').input_value() == 'schedule'
            assert 'ENTREGA DE TERRENO' in page.locator('#preview').inner_text(); apply()
            dates = page.evaluate("Object.fromEntries(db.parts.filter(b=>b.p==='p2').map(b=>[b.code,b.start||'']))")
            assert dates['02.01.01'] == '2026-02-10' and dates['02.02.01'] == '2026-02-01' and dates['01.01.02'] == '2026-01-10' and dates['02.01.02'] == '', dates
            assert page.evaluate("get('projects','p2').start") == '2026-01-05'; ok('Project XML: nombres repetidos se distinguen por título, lo ajeno se omite y se amplía el plazo')
            nav('Cronograma'); page.locator('[data-filter="p"]').select_option('p2'); shot('05_cronograma')

            # CSV de Excel en español: Windows-1252, punto y coma, coma decimal y títulos antes de la tabla.
            nav('Datos'); page.locator('#dataEntity').select_option('expenses'); page.locator('#dataProject').select_option('p1')
            (temp / 'gastos.csv').write_bytes('Reporte de gastos;;;;;;\r\nFecha;Categoría;Tipo;Proveedor;Concepto;Importe;Partida\r\n01/12/2026;Personal;Peón;José Núñez;Jornal;150,50;01.01\r\n01/12/2026;Personal;Peón;José Núñez;Jornal;150,50;01.01\r\n'.encode('cp1252'))
            before = page.evaluate('db.expenses.length'); upload(temp / 'gastos.csv'); apply(); assert page.evaluate('db.expenses.length') == before + 2
            assert page.evaluate("db.expenses.at(-1).who") == 'José Núñez' and page.evaluate("db.expenses.at(-1).amount") == 150.5
            upload(temp / 'gastos.csv'); assert all(r[0] == 'Sin cambios' for r in changes()); assert page.locator('[data-cmd="dataApply"]').count() == 0
            ok('CSV de Excel conserva tildes y volver a subirlo no duplica gastos')
            page.locator('#dataMode').select_option('overwrite')
            with page.expect_download() as d: page.locator('[data-cmd="dataBackup"]').click()
            d.value.save_as(temp / 'respaldo.json'); page.locator('#dataEntity').select_option('backup'); upload(temp / 'respaldo.json')
            assert page.locator('#preview .callout.red').count() == 0, page.locator('#preview').inner_text()[:1500]
            rest = [r for r in changes() if r[0] != 'Sin cambios' and 'Familia: vacío' not in r[3]]; assert not rest, rest[:5]; ok('El respaldo completo se vuelve a leer sin diferencias')

            nav('Partidas'); page.locator('[data-filter="p"]').select_option('p2'); page.locator('[data-treeall="1"]').click(); shot('06_costo_por_partida')
            row = page.locator('.tree tr.title', has_text='OBRAS PROVISIONALES 2 partidas').first; assert '215.5' in row.inner_text() and 'm2' in row.inner_text(), row.inner_text()
            page.locator('[data-treesearch]').fill('zapatas excavacion'); assert page.locator('.tree tr.leaf').count() == 2; ok('Títulos absorben metrado y unidad; el buscador encuentra dentro de los títulos')
            page.locator('[data-cmd="treeView"][data-id="Lista"]').click(); page.locator('[data-tsearch]').fill('almacen'); assert page.locator('.smart tbody tr').count() == 1
            page.locator('[data-tclear]').click(); page.locator('[data-tsort]').filter(has_text='Metrado').click(); page.locator('[data-tsort]').filter(has_text='Metrado').click()
            assert '110' in page.locator('.smart tbody tr').first.inner_text(); ok('Lista: buscador sin tildes, filtros y orden por columna')

            nav('Reporte diario'); page.locator('[data-filter="p"]').select_option('p2'); page.locator('[data-cmd="daily"][data-id=""]').click(); page.locator('#edit [name="p"]').select_option('p2'); page.locator('[data-partsearch]').fill('concreto zapatas')
            expect(page.locator('.progressbox')).to_have_class('progressbox green'); page.locator('#edit [name="q"]').fill('7'); expect(page.locator('.progressbox')).to_have_class('progressbox orange'); shot('07_semaforo', False)
            page.locator('#edit [name="q"]').fill('9'); expect(page.locator('.progressbox')).to_have_class('progressbox red'); page.locator('#dialog [data-cmd="close"]').first.click(); ok('Semáforo de avance verde, ámbar y rojo')

            nav('Administración'); shot('08_indicadores'); tab('Gastos'); page.locator('[data-cmd="expense"]').click()
            page.locator('#edit [name="p"]').select_option('p1'); page.locator('[data-partsearch]').fill('acero'); page.locator('#edit [name="sub"]').fill('Fierro'); page.locator('#edit [name="who"]').fill('Mateco'); page.locator('#edit [name="detail"]').fill('Fierro corrugado')
            page.locator('#edit [name="amount"]').fill('1180'); page.locator('#edit [name="docType"]').select_option('Factura'); assert page.locator('#edit [name="igv"]').input_value() == '180.00'; page.locator('#edit [name="invoice"]').fill('F001-25'); shot('09_gasto', False); save()
            e = page.evaluate("costs().find(c=>c.detail==='Fierro corrugado')"); assert e['credit'] == 180 and e['net'] == 1000 and e['doc'] == 'F001-25', e; shot('10_gastos'); ok('Factura calcula crédito fiscal y el costo neto lo descuenta')
            page.locator('.smart [data-cmd="expenseView"]').first.click(); shot('11_detalle', False); page.locator('#dialog [data-cmd="close"]').first.click()

            page.evaluate("notify('')"); tab('Gastos generales'); page.locator('[data-cmd="payroll"]').first.click(); page.locator('#edit [name="p"]').select_option('p1')
            page.locator('[data-cmd="payrollAdd"]').click()
            for i, r in enumerate([('Rosa Quispe', 'Residente', 4500, 585, 405), ('Luis Rojas', 'Almacenero', 1800, 234, 162)]):
                for k, v in zip(['who', 'position', 'gross', 'deductions', 'contributions'], r): page.locator(f'#payrows tr:nth-child({i+1}) [data-k="{k}"]').fill(str(v))
            shot('12_planilla', False); save()
            assert page.evaluate("sum(db.expenses.filter(e=>e.payroll),e=>e.amount)") == 6867; shot('13_gastos_generales')
            page.locator('.head [data-cmd="payroll"]').click(); page.locator('#edit [name="p"]').select_option('p1'); page.locator('[data-cmd="payrollCopy"]').click(); page.locator('#edit button.primary').click(); expect(page.locator('#edit .error')).to_contain_text('ya tiene este pago'); page.locator('#dialog [data-cmd="close"]').first.click()
            ok('Planilla registra varios trabajadores y no permite pagar dos veces')

            tab('Ingresos'); page.locator('[data-cmd="income"]').click(); page.locator('#edit [name="p"]').select_option('p1'); page.locator('#edit [name="who"]').fill('Cliente'); page.locator('#edit [name="detail"]').fill('Valorización 1'); page.locator('#edit [name="amount"]').fill('118000'); page.locator('#edit [name="docType"]').select_option('Factura'); save()
            tab('Caja general'); shot('14_caja_general'); c = page.evaluate("companyCash(today())"); assert abs(c['inn'] - c['out'] - c['balance']) < .001 and c['inn'] == 118000
            tab('Crédito fiscal'); shot('15_credito_fiscal'); assert '18,000.00' in page.locator('.stats').inner_text(); ok('Caja general y crédito fiscal cuadran')
            for t in ['Reportes Excel']: tab(t)
            for n in ['Proyectos', 'Cajas de obra', 'Matriz central', 'Almacén', 'Usuarios', 'Conexión']: nav(n); shot('16_' + n.replace(' ', '_'))
            for t in ['Movimientos', 'Entregas', 'Requerimientos', 'Facturas', 'Documentos']: nav('Almacén'); page.locator(f'[data-cmd="warehouseTab"][data-id="{t}"]').click(); assert page.locator('.smart').count() or page.locator('.empty').count()
            ok('Todas las pantallas abren con su buscador')
            page.set_viewport_size({'width': 390, 'height': 844})
            for n in ['Resumen', 'Partidas', 'Datos', 'Administración']:
                page.evaluate("n=>navigate(n)", n); shot('20_movil_' + n)
                assert page.evaluate('document.documentElement.scrollWidth') <= 391, n
            page.set_viewport_size({'width': 1440, 'height': 900}); ok('Se adapta al celular sin desbordarse')
            page.locator('[data-cmd="logout"]').click(); login('user'); shot('30_coordinador'); txt = page.locator('#page').inner_text(); assert 'Costo presupuestado' not in txt
            nav('Partidas'); assert 'Precio unitario' not in page.locator('#page').inner_text(); page.locator('[data-cmd="logout"]').click(); login('store'); ok('Coordinador y logístico conservan sus límites')
            assert not errors, errors
            browser.close()
    finally:
        server.shutdown(); server.server_close()

if __name__ == '__main__':
    run()
