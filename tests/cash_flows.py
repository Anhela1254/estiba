"""Pruebas funcionales en Chromium de los tres perfiles y caja/almacén.
Ejecutar: python tests/cash_flows.py
Utiliza una sesión de navegador temporal y datos demo locales. No conecta ni cambia Supabase.
"""
from __future__ import annotations
import functools
import http.server
import json
import os
from pathlib import Path
import tempfile
import threading
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

def run():
    for required in ['supabase.js', 'intercambio.js', 'conexion.js', 'caja.js']:
        if not (ROOT / required).exists():
            raise RuntimeError('Archivo de integración pendiente: ' + required)
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    worker = threading.Thread(target=server.serve_forever, daemon=True)
    worker.start()
    result = {'environment': 'Chromium, demo local, origen temporal', 'checks': [], 'page_errors': []}
    def record(label):
        result['checks'].append(label)
        print('PASS:', label, flush=True)
    try:
        with sync_playwright() as pw, tempfile.TemporaryDirectory(prefix='estiba-test-') as temp:
            browser = pw.chromium.launch(executable_path=os.environ.get('ESTIBA_CHROMIUM', '/usr/bin/chromium'), headless=True, args=['--no-sandbox'])
            context = browser.new_context(viewport={'width': 1440, 'height': 1000}, accept_downloads=True)
            context.add_init_script("localStorage.setItem('estiba.supabase.config.v2', JSON.stringify({url:'',key:''}));")
            context.route('https://*.supabase.co/**', lambda route: route.abort())
            page = context.new_page()
            page.on('pageerror', lambda error: result['page_errors'].append(str(error)))
            page.goto(f'http://127.0.0.1:{server.server_port}/index.html')
            expect(page.locator('#login')).to_be_visible()
            assert page.evaluate('cloudMode()') is False, 'Las pruebas requieren configuración Supabase vacía'
            record('Inicio demo local, sin conexión remota')

            def login(user, role):
                page.locator(f'[data-cmd="demo"][data-id="{user}"]').click()
                page.locator('#login button.primary').click()
                expect(page.locator('.side footer')).to_contain_text(role)

            def logout():
                page.locator('[data-cmd="logout"]').click()
                expect(page.locator('#login')).to_be_visible()

            def nav(section):
                page.locator(f'.side [data-cmd="nav"][data-id="{section}"]').click()
                expect(page.locator('.top b')).to_have_text(section)

            def submit():
                page.locator('#edit button.primary').click()
                expect(page.locator('#dialog')).not_to_be_visible(timeout=10000)

            login('admin', 'Gerente')
            nav('Cajas de obra')
            page.locator('[data-cmd="cashTransfer"]').click()
            page.locator('#edit [name="p"]').select_option('p1')
            expect(page.locator('#edit [name="user"]')).to_have_value('user')
            page.locator('#edit [name="amount"]').fill('50000')
            page.locator('#edit [name="note"]').fill('Fondo de prueba funcional')
            submit()
            assert page.evaluate("cashBalance('p1','user').balance") == 50000
            record('Gerente asigna S/ 50,000 a caja del coordinador de p1')
            logout()

            login('user', 'Coordinador')
            assert page.locator('.side [data-id="Administración"]').count() == 0
            assert page.locator('.side [data-id="Matriz central"]').count() == 0
            assert page.locator('.side [data-id="Almacén"]').count() == 0
            record('Coordinador solo ve módulos de su perfil')
            nav('Mi caja')
            page.locator('[data-cmd="cashExpense"]').first.click()
            page.locator('#edit [name="p"]').select_option('p1')
            page.locator('#edit [name="b"]').select_option('b1')
            page.locator('#edit [name="cat"]').select_option('Materiales')
            page.locator('#edit [name="sub"]').fill('Material de obra')
            page.locator('#edit [name="who"]').fill('Proveedor de prueba')
            page.locator('#edit [name="detail"]').fill('Compra de caja para prueba funcional')
            page.locator('#edit [name="amount"]').fill('1250')
            submit()
            assert page.evaluate("cashBalance('p1','user').balance") == 48750
            expense_id = page.evaluate("db.expenses.find(e=>e.detail==='Compra de caja para prueba funcional').id")
            cost_before_receipt = page.evaluate("sum(costs().filter(c=>c.p==='p1'),c=>c.amount)")
            record('Gasto propio descuenta S/ 1,250; saldo S/ 48,750 y referencia conservada')

            page.locator('[data-cmd="cashExpense"][data-id=""]').click()
            page.locator('#edit [name="p"]').select_option('p1')
            page.locator('#edit [name="sub"]').fill('Prueba')
            page.locator('#edit [name="who"]').fill('Proveedor')
            page.locator('#edit [name="detail"]').fill('Sobregiro rechazado')
            page.locator('#edit [name="amount"]').fill('48750.01')
            page.locator('#edit button.primary').click()
            expect(page.locator('#edit .error')).to_contain_text('Saldo insuficiente')
            assert page.evaluate("db.expenses.some(e=>e.detail==='Sobregiro rechazado')") is False
            page.locator('#dialog [data-cmd="close"]').first.click()
            record('Sobregiro bloqueado sin guardar gasto ni alterar saldo')

            nav('Reporte diario')
            page.locator('[data-cmd="daily"][data-id=""]').click()
            page.locator('#edit [name="p"]').select_option('p1')
            page.locator('#edit [name="b"]').select_option('b1')
            page.locator('#edit [name="q"]').fill('1')
            page.locator('#edit [name="note"]').fill('Avance de prueba del coordinador')
            submit()
            assert page.evaluate("db.daily.some(r=>r.p==='p1' && r.by==='user' && r.q===1)")
            record('Coordinador registra metrado diario de partida asignada')
            nav('Mi caja')
            with page.expect_download() as event:
                page.locator('[data-cmd="cashExport"]').click()
            path = Path(temp) / 'caja.xlsx'
            event.value.save_as(path)
            from openpyxl import load_workbook
            book = load_workbook(path, read_only=True, data_only=True)
            assert book.sheetnames == ['Saldos de caja', 'Movimientos de caja']
            assert any(row[0] == expense_id for row in book['Movimientos de caja'].iter_rows(values_only=True))
            record('Exportación XLSX de caja abre y conserva referencia e importe')
            logout()

            login('store', 'Logístico')
            buttons = page.locator('.side nav [data-cmd="nav"]').evaluate_all('(els)=>els.map(e=>e.dataset.id)')
            assert buttons == ['Almacén', 'Datos'], buttons
            record('Logístico limitado a Almacén y Datos; sin caja ni matriz ni avance')
            # En p1 hay stock i2; en demo-pabellon no hay i2. No puede usar stock ajeno.
            page.locator('[data-cmd="move"]').click()
            page.locator('#edit [name="kind"]').select_option('Salida')
            page.locator('#edit [name="i"]').select_option('i2')
            page.locator('#edit [name="p"]').select_option('demo-pabellon')
            page.locator('#edit [name="b"]').select_option('c1')
            page.locator('#edit [name="q"]').fill('1')
            page.locator('#edit [name="note"]').fill('Salida sin stock de esta obra')
            page.locator('#edit button.primary').click()
            expect(page.locator('#edit .error')).to_contain_text('stock libre de esta obra')
            page.locator('#dialog [data-cmd="close"]').first.click()
            record('Stock de otra obra no habilita salida en obra sin existencias')

            initial_stock = page.evaluate("stock('i2','p1')")
            page.locator('[data-cmd="move"]').click()
            page.locator('#edit [name="i"]').select_option('i2')
            page.locator('#edit [name="p"]').select_option('p1')
            page.locator('#edit [name="b"]').select_option('b1')
            page.locator('#edit [name="q"]').fill('2')
            page.locator('#edit [name="cost"]').fill('100')
            page.locator('#edit [name="who"]').fill('Proveedor de prueba')
            page.locator('#edit [name="expenseId"]').fill(expense_id)
            page.locator('#edit [name="note"]').fill('Recepción pagada desde caja')
            submit()
            assert page.evaluate("stock('i2','p1')") == initial_stock + 2
            assert page.evaluate("sum(costs().filter(c=>c.p==='p1'),c=>c.amount)") == cost_before_receipt
            record('Ingreso vinculado a gasto Caja aumenta stock y no duplica costo central')

            page.locator('[data-cmd="move"]').click()
            page.locator('#edit [name="kind"]').select_option('Salida')
            page.locator('#edit [name="i"]').select_option('i2')
            page.locator('#edit [name="p"]').select_option('p1')
            page.locator('#edit [name="b"]').select_option('b1')
            page.locator('#edit [name="q"]').fill('1')
            page.locator('#edit [name="note"]').fill('Salida a frente de trabajo')
            submit()
            assert page.evaluate("stock('i2','p1')") == initial_stock + 1
            assert page.evaluate("sum(costs().filter(c=>c.p==='p1'),c=>c.amount)") == cost_before_receipt
            record('Salida de almacén resta stock sin generar gasto adicional')
            logout()

            login('admin', 'Gerente')
            nav('Matriz central')
            page.locator('[data-filter="p"]').select_option('p1')
            expect(page.locator('#page')).to_contain_text('Compra de caja para prueba funcional')
            assert page.evaluate("costs().filter(c=>c.id==='" + expense_id + "').length") == 1
            with page.expect_download() as event:
                page.locator('[data-cmd="matrixExport"]').click()
            event.value.save_as(Path(temp) / 'matriz.xlsx')
            workbook = load_workbook(Path(temp) / 'matriz.xlsx', read_only=True, data_only=True)
            all_rows = list(workbook['Matriz central'].iter_rows(values_only=True))
            assert sum(1 for row in all_rows if row[0] == expense_id) == 1
            record('Matriz gerente y XLSX incluyen gasto de coordinador una sola vez')
            assert not result['page_errors'], result['page_errors']
            record('Sin errores JavaScript no controlados durante el recorrido')
            context.close(); browser.close()
    finally:
        server.shutdown(); server.server_close()
    print(json.dumps(result, ensure_ascii=False, indent=2))

if __name__ == '__main__':
    run()
