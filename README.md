# DAHEMI ESTIBA

Sistema de control de obra con presupuesto, programación, avance físico, caja del coordinador, matriz de gastos y almacén. La interfaz utiliza HTML, CSS y JavaScript; los datos compartidos se guardan en Supabase mediante Auth, PostgreSQL y Storage privado.

Esta versión incluye en `config.js` la URL y la **clave publicable** del proyecto configurado. Las cuentas reales y sus contraseñas se entregan por separado. El repositorio contiene el código y las plantillas; los documentos originales de las obras, respaldos, comprobantes y credenciales se conservan fuera de GitHub.

## Abrir el sistema

1. Clona este repositorio o descarga y descomprime su ZIP completo.
2. Abre `index.html` en un navegador. El acceso directo a los archivos se verificó en Chromium.
3. Comprueba que aparezca **Supabase configurado · acceso con credenciales reales** e inicia sesión con tu cuenta asignada.

Si el navegador conserva una demostración anterior, cierra esa sesión y utiliza **Conectar con Supabase → Cargar configuración incluida → Guardar e iniciar sesión**. La preferencia guardada en ese navegador puede prevalecer sobre `config.js`.

Si tu navegador restringe archivos locales, ejecuta `iniciar.bat` en Windows con Python 3.10 o posterior. En macOS o Linux puedes utilizar:

```bash
python3 iniciar.py
```

El iniciador abre `http://127.0.0.1:8765/index.html`. Mantén abierta su ventana mientras trabajas. Para usar otro puerto:

```bash
python3 iniciar.py --port 8766
```

No se necesita una compilación de Node.js para utilizar la aplicación. La demostración local está disponible de forma explícita desde la pantalla de conexión; sus registros pertenecen al almacenamiento del navegador y no se cargan automáticamente al proyecto real.

## Perfiles y funciones

| Perfil | Funciones principales |
|---|---|
| **Gerente** | Obras, responsables, usuarios, presupuesto, cronograma, cajas, matriz central, almacén e intercambio de datos. |
| **Coordinador** | Obras asignadas, caja propia, gastos y comprobantes, devoluciones y avances de partidas. |
| **Logístico** | Recursos, entradas, salidas, reservas, entregas, requerimientos y comprobantes de almacén en sus obras. |

Los permisos se aplican también en PostgreSQL mediante políticas de acceso por fila. La identidad de la sesión se comprueba con Supabase Auth.

### Administración

- **Costo neto = pagado − crédito fiscal.** Se compara contra el presupuesto porque los precios de las partidas no incluyen IGV. Solo las facturas generan crédito; el IGV se propone al 18 % y se puede corregir.
- **Costo presupuestado = costo directo + gastos generales.** El monto de gastos generales viene del resumen contractual o se define en Proyectos, Editar.
- **Gastos generales y planilla:** el costo de cada trabajador es sueldo bruto más aportes. El sistema no calcula AFP, ONP ni EsSalud.
- **Caja general:** ingresos y devoluciones menos pagos de empresa y fondos entregados. Registra el saldo inicial como ingreso.
- **Semáforo de avance:** verde con saldo, ámbar desde 90 % del metrado, rojo si lo excede.

### Caja y almacén

Gerencia entrega fondos a un coordinador y una obra. Los gastos de esa caja reducen su saldo y aparecen en la matriz central con el responsable. Los fondos entregados y las devoluciones se distinguen de los gastos ejecutados.

Una recepción de materiales puede vincularse al gasto de caja que la financió. El material ingresa al stock de la obra y el costo se contabiliza una sola vez. El sistema valida saldos por fecha, existencias, reservas y límites de metrado.

## Importación, exportación y respaldos

El módulo **Datos** permite importar CSV, XLSX, JSON y XML de Microsoft Project. Las plantillas y los encabezados admitidos están en `templates/`, incluido `esquema_columnas.json`.

Elige qué contiene el archivo y la obra, y arrástralo a la pantalla. La revisión aparece enseguida con los valores antes y después; nada se guarda hasta confirmar, y al hacerlo puedes descargar un respaldo.

| Modo | Qué hace |
|---|---|
| **Sobrescribir con el archivo** (predeterminado) | Actualiza coincidencias y agrega lo nuevo. En presupuesto retira las partidas que ya no vienen; en cronograma quita sus fechas. En los demás módulos no elimina registros. |
| **Actualizar y conservar lo demás** | Igual, sin retirar nada. |
| **Solo agregar nuevos** | Bloquea los registros que ya existen. |

Una partida con avances, gastos o almacén nunca se retira: aparece como «Conservar». El nuevo metrado no puede ser menor que lo ejecutado.

- **Presupuesto o metrados en Excel:** se reconoce la tabla con títulos (01, 01.01…) aunque empiece más abajo o tenga encabezado en dos filas. Los títulos quedan guardados en la obra. Sin columna de precio se conservan los precios actuales; una partida nueva sin precio entra con S/ 0.00.
- **Microsoft Project:** XML, o el Excel/CSV exportado. Cada tarea se une a su partida por código y nombre, por nombre único, por título o por orden. Lo que no coincide se lista como omitido.
- **Gastos sin ID:** volver a subir el mismo archivo no los duplica.

Las exportaciones incluyen CSV, Excel y respaldo JSON, según los permisos del perfil. El respaldo excluye contraseñas, claves y sesiones. Conserva referencias a los adjuntos de Storage: para trasladar una instalación a otro proyecto también deben copiarse sus archivos privados.

### Conversión de PDF y MPP

La conversión directa de **PDF S10 con texto** y **MPP** requiere el servidor local. CSV, XLSX, XML y JSON no requieren estos componentes adicionales.

En Windows:

1. Instala Python 3.10 o posterior y, para MPP, Java 11 o posterior.
2. Ejecuta `instalar_dependencias.bat`.
3. Ejecuta `iniciar.bat` y carga el archivo desde **Datos**.

En macOS o Linux:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r tools/requirements-conversion.txt
.venv/bin/python iniciar.py
```

Los PDF escaneados necesitan OCR previo. El conversor presupuestal interpreta el formato S10; no reconoce cualquier tabla arbitraria. El seguimiento utiliza las fechas importadas y no sustituye el cálculo de ruta crítica de Microsoft Project. En un alojamiento estático utiliza los archivos ya convertidos.

## Supabase

La base correspondiente a la configuración incluida ya está instalada. Para operar esta instalación no vuelvas a ejecutar `supabase/schema.sql`.

Consulta [SUPABASE.md](SUPABASE.md) para entender el backend o instalar una copia en un **proyecto nuevo**. `config.example.js` conserva los campos vacíos como plantilla. El navegador utiliza solamente la clave publicable; las claves de servidor permanecen en el entorno de Edge Functions.

## Estructura

| Ruta | Contenido |
|---|---|
| `index.html`, `app.js`, `gestion.js` | Interfaz y flujos de operación. |
| `obra.js` | Panel general, proyectos, cronograma, avance y costo por partida. |
| `finanzas.js` | Gastos, planilla, crédito fiscal y caja general. |
| `tablas.js`, `graficos.js` | Buscador, filtros y orden de todas las tablas; gráficos. |
| `caja.js`, `caja.css` | Caja del coordinador y matriz central. |
| `supabase.js`, `conexion.js`, `config.js` | Autenticación, guardado compartido y configuración pública. |
| `intercambio.js`, `excel.js` | Importación, validación y exportación. |
| `supabase/` | Esquema SQL, alta inicial del gerente, función de usuarios y pruebas. |
| `templates/` | Plantillas vacías de intercambio. |
| `tools/` | Conversión local de presupuestos y programaciones. |
| `tests/` | Recorridos de navegador en una demostración temporal. |
| `marca/`, `vendor/` | Recursos visuales y dependencia de archivos ZIP/XLSX. |

## Pruebas

Para las pruebas SQL y del adaptador, con Node.js instalado:

```bash
cd supabase/tests
npm ci
npm test
```

Se utiliza PostgreSQL embebido y transporte simulado; estas pruebas no se conectan al proyecto real.

El recorrido de caja en navegador requiere Python, Playwright, OpenPyXL y Chromium. `ESTIBA_CHROMIUM` permite indicar la ruta del ejecutable:

```bash
python tests/cash_flows.py
python tests/import_flows.py
```

Este recorrido fuerza la demostración temporal y bloquea solicitudes a Supabase. `tests/capture_ui.py` permite obtener capturas de esa misma demostración.

Las pruebas contra los documentos reales y la herramienta de carga inicial especializada se conservan en la entrega privada. No forman parte de este repositorio. Si necesitas documentos de entrada para convertir o importar, mantenlos localmente en `data/` o `fuentes/`; ambas carpetas están excluidas por `.gitignore`.

## Conservación de cambios

En una escritura con resultado incierto por pérdida de conexión, mantén la pestaña abierta y utiliza **Actualizar** o **Verificar guardado**. El sistema concilia la operación pendiente antes de permitir otro guardado. Gerencia puede descargar respaldos desde **Datos** y administrar las cuentas desde **Usuarios**.
