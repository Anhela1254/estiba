#!/usr/bin/env python3
"""Inicia ESTIBA en este equipo. Los datos reales se conectan a Supabase."""
import argparse
from tools.converter_server import run

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="DAHEMI ESTIBA · aplicación y conversor local")
    parser.add_argument("--port", type=int, default=8765, help="Puerto local; por defecto 8765")
    parser.add_argument("--no-browser", action="store_true", help="No abrir automáticamente el navegador")
    args = parser.parse_args()
    try:
        run(port=args.port, open_browser=not args.no_browser)
    except OSError as error:
        print("No se pudo abrir el servidor local:", error)
        print("Si el puerto está ocupado, prueba: python iniciar.py --port 8766")
        raise SystemExit(1)
