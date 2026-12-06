"""Capturas de revisión visual de la aplicación, con datos demo locales."""
from pathlib import Path
import functools, http.server, os, threading
from playwright.sync_api import sync_playwright, expect
from cash_flows import ROOT, QuietHandler

output = Path(os.environ.get('ESTIBA_QA_OUTPUT', ROOT.parent/'work'/'qa'))
output.mkdir(parents=True, exist_ok=True)
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(ROOT)))
threading.Thread(target=server.serve_forever, daemon=True).start()
try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('ESTIBA_CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
        context=browser.new_context(viewport={'width':1440,'height':1000}, device_scale_factor=1, locale='es-PE')
        context.add_init_script("localStorage.setItem('estiba.supabase.config.v2', JSON.stringify({url:'',key:''}));")
        context.route('https://*.supabase.co/**',lambda route:route.abort())
        page=context.new_page()
        errors=[]
        page.on('pageerror', lambda e:errors.append(str(e)))
        page.goto(f'http://127.0.0.1:{server.server_port}/index.html')
        def login(id):
            page.locator(f'[data-cmd="demo"][data-id="{id}"]').click()
            page.locator('#login .primary').click()
            expect(page.locator('.side footer')).to_be_visible()
        def nav(name):
            page.locator(f'.side [data-cmd="nav"][data-id="{name}"]').click()
            expect(page.locator('.top b')).to_have_text(name)
        def capture(name):
            selected = os.environ.get('ESTIBA_CAPTURE_ONLY', '').split(',')
            if selected != [''] and name not in selected: return
            page.screenshot(path=str(output/name), full_page=True)
            print(name, page.evaluate('({viewport:innerWidth,document:document.documentElement.scrollWidth})'),flush=True)
        def logout():
            page.locator('[data-cmd="logout"]').click()
            expect(page.locator('#login')).to_be_visible()
        login('admin')
        capture('gerencia_resumen.png')
        nav('Datos')
        capture('datos_desktop.png')
        page.set_viewport_size({'width':390,'height':844})
        capture('datos_mobile.png')
        page.set_viewport_size({'width':1440,'height':1000})
        logout()
        login('user')
        nav('Mi caja')
        page.locator('[data-filter="p"]').select_option('demo-pabellon')
        capture('caja_coordinador.png')
        logout()
        login('store')
        page.locator('[data-filter="p"]').select_option('p1')
        capture('almacen_logistica.png')
        assert not errors,errors
        browser.close()
finally:
    server.shutdown();server.server_close()
