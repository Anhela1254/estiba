#!/usr/bin/env python3
"""Servidor local de Estiba con conversión opcional de PDF S10 y MPP.
No expone el equipo a la red: solo escucha 127.0.0.1. No instala dependencias.
"""
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit
import json,os,subprocess,sys,tempfile,threading,webbrowser

ROOT=Path(__file__).resolve().parent.parent
MAX_UPLOAD=20*1024*1024
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):super().__init__(*args,directory=str(ROOT),**kwargs)
    def _json(self,status,value):
        raw=json.dumps(value,ensure_ascii=False).encode();self.send_response(status);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Content-Length',str(len(raw)));self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.end_headers();self.wfile.write(raw)
    def do_POST(self):
        if urlsplit(self.path).path!='/api/convert':return self._json(404,{'error':'Ruta no encontrada.'})
        host=self.headers.get('Host','');expected={f'127.0.0.1:{self.server.server_port}',f'localhost:{self.server.server_port}'}
        if host not in expected or self.client_address[0] not in ('127.0.0.1','::1'):return self._json(403,{'error':'El conversor solo admite solicitudes locales.'})
        origin=self.headers.get('Origin');allowed={f'http://{name}' for name in expected}
        if origin not in allowed or self.headers.get('X-Estiba-Convert')!='1':return self._json(403,{'error':'Origen no permitido. Abre Estiba desde la dirección local del iniciador.'})
        extension=self.headers.get('X-Estiba-Format','')
        if extension not in ('pdf','mpp'):return self._json(400,{'error':'El conversor admite PDF S10 o Microsoft Project MPP.'})
        try:size=int(self.headers.get('Content-Length','0'))
        except ValueError:return self._json(400,{'error':'Tamaño de archivo no válido.'})
        if not 0<size<=MAX_UPLOAD:return self._json(413,{'error':'El archivo supera 20 MB o está vacío.'})
        raw=self.rfile.read(size)
        if len(raw)!=size:return self._json(400,{'error':'La carga está incompleta.'})
        signature=b'%PDF-' if extension=='pdf' else bytes.fromhex('d0cf11e0a1b11ae1')
        if not raw.startswith(signature):return self._json(400,{'error':'El contenido no coincide con el formato seleccionado.'})
        with tempfile.TemporaryDirectory(prefix='estiba_convert_') as temp:
            temp=Path(temp);source=temp/('entrada.'+extension);source.write_bytes(raw);result=temp/'result.json'
            try:
                completed=subprocess.run([sys.executable,str(ROOT/'tools'/'convertir_un_archivo.py'),str(source),str(result)],cwd=ROOT,capture_output=True,text=True,timeout=120)
                if completed.returncode:
                    detail=completed.stderr[-3000:]
                    if 'ModuleNotFoundError' in detail or 'JVMNotFoundException' in detail or 'No module' in detail:
                        return self._json(503,{'error':'Faltan dependencias de conversión. Ejecuta instalar_dependencias.bat y verifica Java 11 o superior. Puedes importar los CSV/XLSX/XML de data sin instalar el conversor.'})
                    return self._json(422,{'error':'No se pudo convertir el archivo. Comprueba que el PDF tiene texto y tablas S10, o guarda el MPP como XML en Microsoft Project. Los originales se conservan.'})
                payload=json.loads(result.read_text(encoding='utf-8'));return self._json(200,payload)
            except subprocess.TimeoutExpired:return self._json(408,{'error':'La conversión superó dos minutos. Convierte el archivo con la herramienta de la carpeta tools o guarda Project como XML.'})
            except (OSError,ValueError):return self._json(500,{'error':'No se pudo iniciar el conversor local. Revisa Python y las dependencias.'})
    def end_headers(self):
        self.send_header('X-Content-Type-Options','nosniff');super().end_headers()
    def log_message(self,format,*args):
        print('[Estiba] '+format%args)

def run(port=8765,open_browser=True):
    server=ThreadingHTTPServer(('127.0.0.1',port),Handler);url=f'http://127.0.0.1:{server.server_port}/index.html'
    print('Estiba: '+url+'\nMantén esta ventana abierta. Ctrl+C para cerrar.')
    if open_browser:threading.Timer(.8,lambda:webbrowser.open(url)).start()
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()
if __name__=='__main__':run()
