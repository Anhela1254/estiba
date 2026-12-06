# Backend Supabase de ESTIBA

## Instalación configurada

El proyecto indicado en `config.js` ya tiene instalado el esquema y la función de gestión de usuarios. La aplicación utiliza su clave publicable y requiere una cuenta activa de Supabase Auth con un perfil ESTIBA.

Para usar esta instalación basta con abrir el sistema e iniciar sesión. `supabase/schema.sql` es un instalador inicial, no una migración repetible: no debe ejecutarse de nuevo sobre las tablas instaladas.

## Componentes

- **Auth:** identidad y sesión de cada cuenta.
- **PostgreSQL:** tablas con prefijo `estiba_`, relaciones, controles de versión, validaciones y políticas RLS.
- **Storage:** bucket privado `estiba-adjuntos`, con rutas por obra y registro y enlaces de lectura autorizados.
- **Edge Function `estiba-users`:** administración de cuentas por gerencia.

Las tablas operativas conservan los campos de la interfaz en una columna JSONB y generan las columnas relacionales necesarias para claves foráneas e índices. La autorización se comprueba contra el perfil activo y las asignaciones de obra guardadas en el servidor.

`estiba_snapshot()` devuelve los datos permitidos para la sesión. `estiba_commit()` guarda lotes de cambios en una transacción, comprueba versiones y reconoce los reintentos mediante un identificador de operación. Las validaciones rechazan saldos negativos, relaciones incorrectas y cantidades que exceden los límites aplicables.

## Crear una instalación en otro proyecto nuevo

1. Crea o selecciona el proyecto Supabase de destino.
2. Ejecuta completo `supabase/schema.sql` una sola vez desde SQL Editor.
3. Crea la primera cuenta de gerencia en **Authentication → Users**.
4. Completa su correo y nombre en `supabase/crear_primer_gerente.sql` y ejecuta ese archivo. La cuenta debe existir previamente en Auth.
5. Despliega la función **`estiba-users`** usando `supabase/functions/estiba-users/index.ts`, con verificación JWT habilitada.
6. Completa `config.js` con la URL y la clave publicable del nuevo proyecto, tomando como base `config.example.js`, o utiliza la pantalla de conexión.
7. Inicia sesión, crea las cuentas de coordinador y logístico y asigna los responsables de cada obra antes de importar sus registros.

La función obtiene `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` de su entorno de servidor. No copies la clave de servicio al código del navegador ni a respaldos. La función verifica la sesión con Auth y exige un gerente activo antes de administrar otra cuenta.

Puede configurarse `ESTIBA_ALLOWED_ORIGINS` con una lista de orígenes separados por comas. Si utilizas el iniciador incluido, su origen predeterminado es `http://127.0.0.1:8765`; ajusta la lista cuando cambies ese puerto o uses otro alojamiento.

## Permisos

| Área | Gerente | Coordinador | Logístico |
|---|---|---|---|
| Obras | Todas; creación y asignación | Asignadas | Asignadas |
| Usuarios | Administración | Sin administración | Sin administración |
| Presupuesto y programación | Gestión | Consulta de sus obras | Contexto de sus obras |
| Fondos de caja | Asignación y consulta general | Consulta de su caja | Sin acceso financiero |
| Gastos | Empresa y correcciones autorizadas | Su caja | Sin acceso financiero |
| Avances | Registro | Registro en sus obras | Sin registro de avances |
| Almacén | Gestión | Sin gestión | Gestión en sus obras |
| Comprobantes | Todos | De sus gastos | De almacén |

Los roles se mantienen en las tablas del sistema. Los cambios de permisos no dependen de metadatos editables por el usuario en el navegador. Una cuenta desactivada deja de acceder a los datos protegidos por RLS.

## Adjuntos y migración de datos

Los documentos se cargan en Storage antes de registrar su referencia. Si una carga se completa y después se rechaza el guardado del registro, puede quedar un archivo privado sin referencia. Debe revisarse antes de eliminarlo, especialmente cuando el resultado de la operación todavía no se ha confirmado.

El respaldo JSON contiene registros, relaciones y referencias de archivos. No incorpora automáticamente los objetos binarios privados de otro proyecto. Una migración requiere crear las cuentas Auth de destino, restaurar los registros con remapeo por correo y trasladar también los archivos conservando sus rutas o volviéndolos a adjuntar.

## Verificación

Las pruebas del esquema y del adaptador están en `supabase/tests/`. Se ejecutan con `npm ci` y `npm test` desde esa carpeta y no escriben en una cuenta remota.

Después de instalar una copia nueva, comprueba un acceso por perfil, la asignación de obra, un ciclo de caja y el acceso privado a un comprobante. La configuración de URL y clave por sí sola no confirma que una cuenta pueda leer los registros: la pantalla **Conexión** distingue la configuración guardada de la última lectura realizada.

Referencias oficiales: [Auth](https://supabase.com/docs/guides/auth), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Storage](https://supabase.com/docs/guides/storage/security/access-control) y [Edge Functions](https://supabase.com/docs/guides/functions).
