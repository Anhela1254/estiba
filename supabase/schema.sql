-- ESTIBA / DAHEMI · instalación 2.0 · PostgreSQL 15+ / Supabase
-- Ejecutar completo una sola vez en SQL Editor del proyecto de destino.
-- No elimina datos existentes. Todos los objetos tienen prefijo estiba_.
begin;
create schema if not exists estiba_private;
revoke all on schema estiba_private from public, anon;
grant usage on schema estiba_private to authenticated, service_role;

create table public.estiba_profiles (
 id uuid primary key references auth.users(id) on delete restrict,
 name text not null check (length(btrim(name)) between 2 and 160),
 email text not null unique check (email like '%@%'),
 role text not null check (role in ('Gerente','Coordinador','Logístico')),
 active boolean not null default true,
 version bigint not null default 1,
 updated_at timestamptz not null default now()
);
alter table public.estiba_profiles enable row level security;

create table public.estiba_projects (
 id text primary key check (length(id) between 1 and 100),
 body jsonb not null check (jsonb_typeof(body)='object' and body->>'id'=id),
 owner_id uuid generated always as (nullif(body->>'owner','')::uuid) stored references public.estiba_profiles(id),
 storekeeper_id uuid generated always as (nullif(body->>'storekeeper','')::uuid) stored references public.estiba_profiles(id),
 version bigint not null default 1,
 updated_at timestamptz not null default now()
);
alter table public.estiba_projects enable row level security;
create index estiba_projects_owner_idx on public.estiba_projects(owner_id);
create index estiba_projects_logistics_idx on public.estiba_projects(storekeeper_id);

create table public.estiba_items (
 id text primary key check (length(id) between 1 and 100),
 body jsonb not null check (jsonb_typeof(body)='object' and body->>'id'=id),
 version bigint not null default 1,
 updated_at timestamptz not null default now()
);
alter table public.estiba_items enable row level security;

-- Las columnas relacionales se calculan desde body y tienen claves foráneas;
-- body conserva el formato del sistema y sus campos descriptivos opcionales.
do $$
declare k text;
begin
 foreach k in array array['parts','moves','alloc','deliveries','expenses','docs','audit','daily','requests','invoices','receipts','cash_transfers','cash_returns'] loop
  execute format('create table public.estiba_%I (
    id text primary key check(length(id) between 1 and 100),
    body jsonb not null check(jsonb_typeof(body)=''object'' and body->>''id''=id),
    project_id text generated always as (nullif(body->>''p'','''')) stored references public.estiba_projects(id) deferrable initially deferred,
    actor_id uuid generated always as (nullif(body->>''by'','''')::uuid) stored references public.estiba_profiles(id) deferrable initially deferred,
    version bigint not null default 1,
    updated_at timestamptz not null default now()
   )',k);
  execute format('alter table public.estiba_%I enable row level security',k);
  execute format('create index on public.estiba_%I(project_id)',k);
  execute format('create index on public.estiba_%I(actor_id)',k);
 end loop;
end $$;

alter table public.estiba_parts add column code text generated always as (body->>'code') stored;
alter table public.estiba_parts add column quantity numeric generated always as ((body->>'q')::numeric) stored;
alter table public.estiba_parts add column unit_price numeric generated always as ((body->>'price')::numeric) stored;
alter table public.estiba_parts add constraint estiba_part_code_unique unique(project_id,code);
alter table public.estiba_parts add check (quantity>0 and unit_price>=0 and length(code)>0);

do $$
declare k text;
begin
 foreach k in array array['moves','alloc','expenses','daily','requests'] loop
  execute format('alter table public.estiba_%I add column part_id text generated always as (nullif(body->>''b'','''')) stored references public.estiba_parts(id) deferrable initially deferred',k);
  execute format('create index on public.estiba_%I(part_id)',k);
 end loop;
 foreach k in array array['moves','alloc','requests'] loop
  execute format('alter table public.estiba_%I add column item_id text generated always as (body->>''i'') stored references public.estiba_items(id) deferrable initially deferred',k);
  execute format('create index on public.estiba_%I(item_id)',k);
 end loop;
 foreach k in array array['moves','alloc','daily','requests','deliveries'] loop
  execute format('alter table public.estiba_%I add column quantity numeric generated always as ((body->>''q'')::numeric) stored check (quantity>0)',k);
 end loop;
 foreach k in array array['expenses','receipts','cash_transfers','cash_returns'] loop
  execute format('alter table public.estiba_%I add column amount numeric generated always as ((body->>''amount'')::numeric) stored check(amount>0 and round(amount,2)=amount)',k);
 end loop;
 foreach k in array array['cash_transfers','cash_returns'] loop
  execute format('alter table public.estiba_%I add column user_id uuid generated always as ((body->>''user'')::uuid) stored references public.estiba_profiles(id) deferrable initially deferred',k);
  execute format('create index on public.estiba_%I(project_id,user_id)',k);
 end loop;
end $$;

alter table public.estiba_deliveries add column allocation_id text generated always as (body->>'a') stored references public.estiba_alloc(id) deferrable initially deferred;
alter table public.estiba_moves add column expense_id text generated always as (nullif(body->>'expenseId','')) stored references public.estiba_expenses(id) deferrable initially deferred;
create index on public.estiba_moves(expense_id);
create unique index estiba_daily_one_per_date on public.estiba_daily(part_id,(body->>'d'));
create unique index estiba_one_move_per_delivery on public.estiba_moves((body->>'delivery')) where coalesce(body->>'delivery','')<>'';
create unique index estiba_one_move_per_request on public.estiba_moves((body->>'request')) where coalesce(body->>'request','')<>'';

-- Auditoría automática de servidor: no depende de texto enviado por el navegador.
create table estiba_private.change_log (
 seq bigint generated always as identity primary key,
 recorded_at timestamptz not null default now(),
 actor_id uuid,
 entity text not null,
 record_id text not null,
 operation text not null,
 old_record jsonb,
 new_record jsonb
);
revoke all on estiba_private.change_log from public,anon,authenticated;

-- Helpers privados. SECURITY DEFINER solo para comprobar permisos entre tablas
-- protegidas sin recursión RLS. Ninguno está expuesto como endpoint Data API.
create function estiba_private.my_role() returns text
language sql stable security definer set search_path=''
as $$ select role from public.estiba_profiles where id=(select auth.uid()) and active $$;
create function estiba_private.manager() returns boolean
language sql stable security definer set search_path=''
as $$ select auth.uid() is not null and coalesce(estiba_private.my_role()='Gerente',false) $$;
create function estiba_private.project_access(p text) returns boolean
language sql stable security definer set search_path=''
as $$ select auth.uid() is not null and estiba_private.my_role() is not null and
 (estiba_private.manager() or exists(select 1 from public.estiba_projects where id=p and (owner_id=auth.uid() or storekeeper_id=auth.uid()))) $$;
create function estiba_private.warehouse_access(p text) returns boolean
language sql stable security definer set search_path=''
as $$ select auth.uid() is not null and (estiba_private.manager() or
 (estiba_private.my_role()='Logístico' and exists(select 1 from public.estiba_projects where id=p and storekeeper_id=auth.uid()))) $$;
create function estiba_private.production_access(p text) returns boolean
language sql stable security definer set search_path=''
as $$ select auth.uid() is not null and (estiba_private.manager() or
 (estiba_private.my_role()='Coordinador' and exists(select 1 from public.estiba_projects where id=p and owner_id=auth.uid()))) $$;
create function estiba_private.profile_access(u uuid) returns boolean
language sql stable security definer set search_path=''
as $$ select auth.uid() is not null and estiba_private.my_role() is not null and
 (estiba_private.manager() or u=auth.uid() or exists(select 1 from public.estiba_projects p where (p.owner_id=auth.uid() or p.storekeeper_id=auth.uid()) and (p.owner_id=u or p.storekeeper_id=u))) $$;
create function estiba_private.invoice_access(b jsonb) returns boolean
language sql stable security definer set search_path=''
as $$ select auth.uid() is not null and (estiba_private.manager() or
 (b->>'kind'='move' and estiba_private.warehouse_access(b->>'p')) or
 (b->>'kind'='expense' and estiba_private.production_access(b->>'p') and exists(select 1 from public.estiba_expenses e where e.id=b->>'ref' and e.project_id=b->>'p' and e.actor_id=auth.uid()))) $$;

create policy estiba_profiles_read on public.estiba_profiles for select to authenticated using(estiba_private.profile_access(id));
-- Perfiles solo los modifica la función de administración usando service_role.
create policy estiba_projects_read on public.estiba_projects for select to authenticated using(estiba_private.project_access(id));
create policy estiba_projects_insert on public.estiba_projects for insert to authenticated with check(estiba_private.manager());
create policy estiba_projects_update on public.estiba_projects for update to authenticated using(estiba_private.manager()) with check(estiba_private.manager());
create policy estiba_projects_delete on public.estiba_projects for delete to authenticated using(estiba_private.manager());
create policy estiba_items_read on public.estiba_items for select to authenticated using(estiba_private.my_role() is not null);
create policy estiba_items_write on public.estiba_items for all to authenticated using(estiba_private.my_role() in ('Gerente','Logístico')) with check(estiba_private.my_role() in ('Gerente','Logístico'));
create policy estiba_parts_read on public.estiba_parts for select to authenticated using(estiba_private.project_access(project_id));
create policy estiba_parts_write on public.estiba_parts for all to authenticated using(estiba_private.manager()) with check(estiba_private.manager());

do $$
declare k text;
begin
 foreach k in array array['moves','alloc','deliveries','docs','requests'] loop
  execute format('create policy read_assigned on public.estiba_%I for select to authenticated using(estiba_private.warehouse_access(project_id))',k);
  execute format('create policy write_assigned on public.estiba_%I for all to authenticated using(estiba_private.warehouse_access(project_id)) with check(estiba_private.warehouse_access(project_id))',k);
 end loop;
 foreach k in array array['receipts'] loop
  execute format('create policy manager_only on public.estiba_%I for all to authenticated using(estiba_private.manager()) with check(estiba_private.manager())',k);
 end loop;
end $$;
create policy estiba_daily_read on public.estiba_daily for select to authenticated using(estiba_private.production_access(project_id));
create policy estiba_daily_write on public.estiba_daily for all to authenticated using(estiba_private.production_access(project_id) and (estiba_private.manager() or actor_id=auth.uid())) with check(estiba_private.production_access(project_id) and (estiba_private.manager() or actor_id=auth.uid()));
create policy estiba_expenses_read on public.estiba_expenses for select to authenticated using(estiba_private.manager() or (estiba_private.production_access(project_id) and actor_id=auth.uid()));
create policy estiba_expenses_write on public.estiba_expenses for all to authenticated using(estiba_private.manager() or (estiba_private.production_access(project_id) and actor_id=auth.uid())) with check(estiba_private.manager() or (estiba_private.production_access(project_id) and actor_id=auth.uid() and body->>'paymentSource'='Caja'));
create policy estiba_cash_transfers_read on public.estiba_cash_transfers for select to authenticated using(estiba_private.manager() or (estiba_private.production_access(project_id) and user_id=auth.uid()));
create policy estiba_cash_transfers_write on public.estiba_cash_transfers for all to authenticated using(estiba_private.manager()) with check(estiba_private.manager());
create policy estiba_cash_returns_read on public.estiba_cash_returns for select to authenticated using(estiba_private.manager() or (estiba_private.production_access(project_id) and user_id=auth.uid()));
create policy estiba_cash_returns_write on public.estiba_cash_returns for all to authenticated using(estiba_private.manager() or (estiba_private.production_access(project_id) and user_id=auth.uid())) with check(estiba_private.manager() or (estiba_private.production_access(project_id) and user_id=auth.uid() and actor_id=auth.uid()));
create policy estiba_invoices_read on public.estiba_invoices for select to authenticated using(estiba_private.invoice_access(body));
create policy estiba_invoices_write on public.estiba_invoices for all to authenticated using(estiba_private.invoice_access(body)) with check(estiba_private.invoice_access(body));
create policy estiba_audit_read on public.estiba_audit for select to authenticated using(estiba_private.manager());
create policy estiba_audit_insert on public.estiba_audit for insert to authenticated with check(actor_id=auth.uid() and estiba_private.my_role() is not null and (project_id is null or estiba_private.project_access(project_id)));

-- Validaciones de forma, titularidad y autoría antes de cada escritura.
create function estiba_private.guard_record() returns trigger
language plpgsql security invoker set search_path=''
as $$
declare k text:=substring(TG_TABLE_NAME from 8); r text; b jsonb; x text; p jsonb;
begin
 perform pg_catalog.pg_advisory_xact_lock(827410923);
 perform pg_catalog.set_config('estiba.validated','0',true);
 r:=estiba_private.my_role();
 if auth.uid() is null or r is null then raise exception 'Sesión sin perfil activo.' using errcode='42501'; end if;
 if TG_OP='DELETE' then
  if k='audit' then raise exception 'La auditoría no se elimina.'; end if;
  if r<>'Gerente' then raise exception 'Solo gerencia puede eliminar registros.' using errcode='42501'; end if;
  return OLD;
 end if;
 b:=NEW.body-'hash'-'password'-'pass'-'_version';
 if coalesce(b->>'id','')<>NEW.id or jsonb_typeof(b)<>'object' then raise exception 'Identificador de registro inválido.'; end if;
 if length(NEW.id)>100 or NEW.id ~ '[/\\]' then raise exception 'Identificador no válido.'; end if;
 if TG_OP='UPDATE' and (NEW.id<>OLD.id or (coalesce(b->>'p','')<>coalesce(OLD.body->>'p',''))) then raise exception 'No se puede cambiar la obra o el identificador de un registro.'; end if;
 if k not in ('projects','items') then
  if coalesce(b->>'by','')='' then b:=jsonb_set(b,'{by}',to_jsonb(auth.uid()::text)); end if;
  if TG_OP='INSERT' and r<>'Gerente' and b->>'by'<>auth.uid()::text then raise exception 'No puedes registrar operaciones a nombre de otro usuario.' using errcode='42501'; end if;
  if TG_OP='UPDATE' and r<>'Gerente' and b->>'by' is distinct from OLD.body->>'by' then raise exception 'El autor de un registro no se cambia.'; end if;
  if k<>'audit' and coalesce(b->>'p','')='' then raise exception 'Selecciona una obra para el registro.'; end if;
 end if;
 if k='deliveries' then
  select body->>'p' into x from public.estiba_alloc where id=b->>'a';
  if x is null then raise exception 'Asignación de entrega no encontrada.'; end if;
  b:=jsonb_set(b,'{p}',to_jsonb(x));
 end if;
 if k in ('expenses','receipts','cash_transfers','cash_returns') then
  if jsonb_typeof(b->'amount') is distinct from 'number' or (b->>'amount')::numeric<=0 or round((b->>'amount')::numeric,2)<>(b->>'amount')::numeric then raise exception 'El importe debe ser positivo y tener como máximo 2 decimales.'; end if;
 end if;
 if k in ('parts','daily','moves','alloc','deliveries','requests') then
  if jsonb_typeof(b->'q') is distinct from 'number' or (b->>'q')::numeric<=0 then raise exception 'El metrado o cantidad debe ser mayor que cero.'; end if;
 end if;
 if k not in ('projects','parts','items') then
  if coalesce(b->>'d','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'La fecha debe tener formato AAAA-MM-DD.'; end if;
  perform (b->>'d')::date;
 end if;
 if k in ('moves','alloc','requests') and coalesce(b->>'i','')='' then raise exception 'Selecciona un recurso.'; end if;
 if k in ('daily','alloc','requests') and coalesce(b->>'b','')='' then raise exception 'Selecciona una partida.'; end if;
 if k in ('cash_transfers','cash_returns') and coalesce(b->>'user','')='' then raise exception 'Selecciona el coordinador titular de caja.'; end if;
 if k='cash_transfers' and not exists(select 1 from public.estiba_projects where id=b->>'p' and owner_id=(b->>'user')::uuid) then raise exception 'El desembolso debe asignarse al coordinador de esta obra.'; end if;
 if k='projects' then
  if coalesce(b->>'start','') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(b->>'end','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Completa las fechas de inicio y fin de obra.'; end if;
  if length(btrim(coalesce(b->>'name','')))<2 or length(btrim(coalesce(b->>'site','')))<2 then raise exception 'Completa el nombre y ubicación de la obra.'; end if;
  if (b->>'start')::date>(b->>'end')::date then raise exception 'El inicio de obra es posterior a su fin.'; end if;
  if coalesce(b->>'owner','')<>'' and not exists(select 1 from public.estiba_profiles where id=(b->>'owner')::uuid and active and role='Coordinador') then raise exception 'Asigna un coordinador activo.'; end if;
  if coalesce(b->>'storekeeper','')<>'' and not exists(select 1 from public.estiba_profiles where id=(b->>'storekeeper')::uuid and active and role='Logístico') then raise exception 'Asigna un logístico activo.'; end if;
 end if;
 if k='parts' then
  if jsonb_typeof(b->'price') is distinct from 'number' or (b->>'price')::numeric<0 or coalesce(b->>'code','')='' or coalesce(b->>'name','')='' or coalesce(b->>'unit','')='' then raise exception 'Revisa el código, descripción, unidad y precio de la partida.'; end if;
  if b ? 'cap' and b->'cap'<>'null'::jsonb and (b->>'cap')::numeric<0 then raise exception 'El costo objetivo no puede ser negativo.'; end if;
 end if;
 if k='items' and (coalesce(b->>'name','')='' or coalesce(b->>'unit','')='' or coalesce((b->>'min')::numeric,0)<0) then raise exception 'Recurso inválido: revisa nombre, unidad y stock mínimo.'; end if;
 if k='expenses' then
  if coalesce(b->>'paymentSource','') not in ('Caja','Empresa') then raise exception 'Indica si el pago proviene de Caja o Empresa.'; end if;
  if coalesce(b->>'detail','')='' or coalesce(b->>'cat','')='' then raise exception 'Completa categoría y concepto del gasto.'; end if;
  if r<>'Gerente' and (b->>'paymentSource'<>'Caja' or b->>'by'<>auth.uid()::text) then raise exception 'El coordinador registra gastos solo en su caja.' using errcode='42501'; end if;
 end if;
 if k in ('expenses','cash_transfers','cash_returns') and (b->>'d')::date>(now() at time zone 'America/Lima')::date then raise exception 'No se pueden registrar fondos, gastos o devoluciones con fecha futura.'; end if;
 if k='daily' then
  if (b->>'d')::date>(now() at time zone 'America/Lima')::date then raise exception 'No se admiten avances futuros.'; end if;
  if coalesce(b->>'note','')='' then raise exception 'Describe el trabajo ejecutado.'; end if;
 end if;
 if k='moves' then
  if coalesce(b->>'kind','') not in ('Ingreso','Salida') or coalesce((b->>'cost')::numeric,-1)<0 then raise exception 'Movimiento o costo unitario inválido.'; end if;
  if b->>'kind'='Salida' and (b->>'cost')::numeric<>0 then raise exception 'La salida de almacén no genera otra compra.'; end if;
  if coalesce(b->>'expenseId','')<>'' and b->>'kind'<>'Ingreso' then raise exception 'Solo un ingreso puede vincularse a un gasto previo.'; end if;
 end if;
 if k='requests' then
  if coalesce(b->>'status','') not in ('Pendiente','Comprado','Rechazado') then raise exception 'Estado de requerimiento inválido.'; end if;
  if r<>'Gerente' then
   if TG_OP='INSERT' and b->>'status'<>'Pendiente' then raise exception 'Un requerimiento nuevo debe estar pendiente.'; end if;
   if TG_OP='UPDATE' and (OLD.body->>'status'<>'Pendiente' or b->>'status' not in ('Pendiente','Comprado')) then raise exception 'Solo gerencia puede rechazar o corregir requerimientos atendidos.'; end if;
  end if;
 end if;
 if k='deliveries' and coalesce(b->>'status','') not in ('Pendiente','Completada') then raise exception 'Estado de entrega inválido.'; end if;
 if k='invoices' and (coalesce(b->>'kind','') not in ('move','expense','income') or coalesce(b->>'ref','')='' or coalesce(b->>'num','')='') then raise exception 'Comprobante sin operación o número válido.'; end if;
 if k in ('docs','invoices') then
  if coalesce(b->>'storagePath','')<>'' and (split_part(b->>'storagePath','/',1)<>b->>'p' or split_part(b->>'storagePath','/',2)<>k or split_part(b->>'storagePath','/',3)<>NEW.id) then raise exception 'La ruta del archivo no corresponde a esta obra y registro.'; end if;
  if coalesce(b->>'data','')<>'' then raise exception 'Los adjuntos deben subirse a Storage, no guardarse dentro del registro.'; end if;
 end if;
 NEW.body:=b;
 NEW.version:=case when TG_OP='INSERT' then 1 else OLD.version+1 end;
 NEW.updated_at:=now();
 return NEW;
end $$;

-- Verificaciones agregadas al final de la transacción. El lock serializa las
-- operaciones de esta instalación para que dos cajas/entregas no gasten el saldo.
create function estiba_private.verify_totals() returns trigger
language plpgsql security definer set search_path=''
as $$
declare x record;
begin
 if auth.uid() is null then raise exception 'Se requiere una sesión autenticada.' using errcode='42501'; end if;
 if pg_catalog.current_setting('estiba.validated',true)='1' then return null; end if;
 perform pg_catalog.set_config('estiba.validated','1',true);
 -- Cada metrado pertenece a la partida y la obra indicadas.
 if exists(select 1 from public.estiba_daily d left join public.estiba_parts b on b.id=d.part_id where b.id is null or b.project_id is distinct from d.project_id)
 or exists(select 1 from public.estiba_moves d join public.estiba_parts b on b.id=d.part_id where b.project_id is distinct from d.project_id)
 or exists(select 1 from public.estiba_alloc d join public.estiba_parts b on b.id=d.part_id where b.project_id is distinct from d.project_id)
 or exists(select 1 from public.estiba_requests d join public.estiba_parts b on b.id=d.part_id where b.project_id is distinct from d.project_id)
 or exists(select 1 from public.estiba_expenses d join public.estiba_parts b on b.id=d.part_id where b.project_id is distinct from d.project_id) then raise exception 'La partida no pertenece a la obra indicada.'; end if;
 if exists(select 1 from public.estiba_parts b join public.estiba_projects p on p.id=b.project_id where
  (coalesce(b.body->>'start','')<>'' and ((b.body->>'start')::date<(p.body->>'start')::date or (b.body->>'end')::date>(p.body->>'end')::date or (b.body->>'start')::date>(b.body->>'end')::date)) or
  ((coalesce(b.body->>'start','')='')<>(coalesce(b.body->>'end','')=''))) then raise exception 'El cronograma de partidas debe estar dentro del plazo de obra.'; end if;
 if exists(select 1 from public.estiba_daily d join public.estiba_projects p on p.id=d.project_id where (d.body->>'d')::date<(p.body->>'start')::date) then raise exception 'Un avance no puede preceder al inicio de la obra.'; end if;
 if exists(select 1 from public.estiba_parts b join public.estiba_daily d on d.part_id=b.id group by b.id,b.quantity having sum(d.quantity)>b.quantity) then raise exception 'Los avances acumulados exceden el metrado presupuestado.'; end if;
 -- El saldo de cada coordinador se calcula por obra, sin contar las entregas de caja como gasto.
 for x in
  select p,u,dt,sum(sum(delta)) over(partition by p,u order by dt) as balance from (
   select project_id p,user_id u,body->>'d' dt,amount delta from public.estiba_cash_transfers
   union all select project_id,user_id,body->>'d',-amount from public.estiba_cash_returns
   union all select project_id,actor_id,body->>'d',-amount from public.estiba_expenses where body->>'paymentSource'='Caja'
  ) ledger group by p,u,dt
 loop
  if x.balance<0 then raise exception 'Saldo de caja insuficiente. Revisa asignaciones, gastos y devoluciones.'; end if;
 end loop;
 if exists(select 1 from public.estiba_cash_transfers t join public.estiba_profiles u on u.id=t.user_id where u.role<>'Coordinador')
 or exists(select 1 from public.estiba_cash_returns t join public.estiba_profiles u on u.id=t.user_id where u.role<>'Coordinador')
 or exists(select 1 from public.estiba_expenses e join public.estiba_profiles u on u.id=e.actor_id where e.body->>'paymentSource'='Caja' and u.role<>'Coordinador') then raise exception 'La caja solo corresponde a perfiles Coordinador.'; end if;
 -- Stock y reservas separados por obra. Una entrega completada libera reserva
 -- y registra exactamente una salida por la misma cantidad/recurso.
 if exists(select 1 from public.estiba_moves m group by project_id,item_id having sum(case when body->>'kind'='Ingreso' then quantity else -quantity end)<0) then raise exception 'Stock insuficiente en la obra.'; end if;
 if exists(
  select 1 from public.estiba_alloc a left join (select allocation_id,sum(quantity) q,sum(case when body->>'status'='Completada' then quantity else 0 end) done from public.estiba_deliveries group by allocation_id) d on d.allocation_id=a.id
  where coalesce(d.q,0)>a.quantity
 ) then raise exception 'Las entregas exceden la cantidad reservada.'; end if;
 if exists(
  select 1 from public.estiba_deliveries d join public.estiba_alloc a on a.id=d.allocation_id
  left join public.estiba_moves m on m.body->>'delivery'=d.id
  where d.project_id is distinct from a.project_id or
   (d.body->>'status'='Completada' and (m.id is null or m.quantity<>d.quantity or m.project_id<>a.project_id or m.item_id<>a.item_id or m.body->>'kind'<>'Salida')) or
   (d.body->>'status'='Pendiente' and m.id is not null)
 ) then raise exception 'Una entrega completada necesita su salida de almacén correspondiente.'; end if;
 if exists(
  with inventory as (select project_id,item_id,sum(case when body->>'kind'='Ingreso' then quantity else -quantity end) qty from public.estiba_moves group by project_id,item_id),
  reservations as (select a.project_id,a.item_id,sum(a.quantity-coalesce(d.done,0)) qty from public.estiba_alloc a left join (select allocation_id,sum(quantity) done from public.estiba_deliveries where body->>'status'='Completada' group by allocation_id) d on d.allocation_id=a.id group by a.project_id,a.item_id)
  select 1 from reservations r left join inventory i on i.project_id=r.project_id and i.item_id=r.item_id where r.qty>coalesce(i.qty,0)
 ) then raise exception 'Las reservas superan el stock disponible en la obra.'; end if;
 if exists(select 1 from public.estiba_moves m left join public.estiba_expenses e on e.id=m.expense_id where m.expense_id is not null and (e.id is null or e.project_id<>m.project_id or e.body->>'paymentSource'<>'Caja')) then raise exception 'La compra pagada por caja debe referir un gasto de la misma obra.'; end if;
 if exists(select 1 from public.estiba_moves m join public.estiba_expenses e on e.id=m.expense_id group by e.id,e.amount having sum(m.quantity*(m.body->>'cost')::numeric)>e.amount) then raise exception 'Las recepciones vinculadas superan el importe pagado por caja.'; end if;
 if exists(select 1 from public.estiba_requests r left join public.estiba_moves m on m.id=r.body->>'move' where r.body->>'status'='Comprado' and (m.id is null or m.body->>'request' is distinct from r.id or m.project_id<>r.project_id or m.item_id<>r.item_id or m.quantity<>r.quantity or m.body->>'kind'<>'Ingreso')) then raise exception 'El requerimiento comprado necesita su recepción de almacén.'; end if;
 if exists(select 1 from public.estiba_invoices f where
  (f.body->>'kind'='expense' and not exists(select 1 from public.estiba_expenses e where e.id=f.body->>'ref' and e.project_id=f.project_id)) or
  (f.body->>'kind'='move' and not exists(select 1 from public.estiba_moves e where e.id=f.body->>'ref' and e.project_id=f.project_id)) or
  (f.body->>'kind'='income' and not exists(select 1 from public.estiba_receipts e where e.id=f.body->>'ref' and e.project_id=f.project_id))) then raise exception 'El comprobante debe corresponder a una operación de su obra.'; end if;
 return null;
end $$;

create function estiba_private.log_change() returns trigger
language plpgsql security definer set search_path=''
as $$
begin
 if auth.uid() is null then raise exception 'Se requiere sesión para registrar cambios.'; end if;
 insert into estiba_private.change_log(actor_id,entity,record_id,operation,old_record,new_record)
 values(auth.uid(),TG_TABLE_NAME,case when TG_OP='DELETE' then OLD.id::text else NEW.id::text end,TG_OP,
 case when TG_OP='INSERT' then null else to_jsonb(OLD) end,
 case when TG_OP='DELETE' then null else to_jsonb(NEW) end);
 return null;
end $$;

do $$
declare k text;
begin
 foreach k in array array['projects','items','parts','moves','alloc','deliveries','expenses','docs','audit','daily','requests','invoices','receipts','cash_transfers','cash_returns'] loop
  execute format('create trigger estiba_guard before insert or update or delete on public.estiba_%I for each row execute function estiba_private.guard_record()',k);
  execute format('create constraint trigger estiba_totals after insert or update or delete on public.estiba_%I deferrable initially deferred for each row execute function estiba_private.verify_totals()',k);
  execute format('create trigger estiba_change_log after insert or update or delete on public.estiba_%I for each row execute function estiba_private.log_change()',k);
 end loop;
end $$;

-- Control de reintentos: el mismo commit no vuelve a registrar movimientos.
create table public.estiba_commits(
 id uuid primary key,
 user_id uuid not null references public.estiba_profiles(id),
 fingerprint text not null,
 committed_at timestamptz not null default now()
);
alter table public.estiba_commits enable row level security;
create policy estiba_commit_read on public.estiba_commits for select to authenticated using(user_id=auth.uid() and estiba_private.my_role() is not null);
create policy estiba_commit_insert on public.estiba_commits for insert to authenticated with check(user_id=auth.uid() and estiba_private.my_role() is not null);

-- Snapshot filtrado por RLS. Ninguna función pública usa SECURITY DEFINER.
create function public.estiba_snapshot() returns jsonb
language plpgsql security invoker set search_path=''
as $$
declare result jsonb:='{}'; rows jsonb; k text; prop text; profile jsonb;
begin
 if estiba_private.my_role() is null then raise exception 'La cuenta no tiene un perfil activo en ESTIBA. Solicita a gerencia que la habilite.' using errcode='42501'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id::text,'name',name,'email',email,'role',role,'active',active,'_version',version) order by name),'[]'::jsonb) into rows from public.estiba_profiles;
 result:=jsonb_set(result,'{users}',rows);
 select jsonb_build_object('id',id::text,'name',name,'email',email,'role',role,'active',active,'_version',version) into profile from public.estiba_profiles where id=auth.uid();
 foreach k in array array['projects','items','parts','moves','alloc','deliveries','expenses','docs','audit','daily','requests','invoices','receipts','cash_transfers','cash_returns'] loop
  execute format('select coalesce(jsonb_agg(body || jsonb_build_object(''_version'',version) order by updated_at,id),''[]''::jsonb) from public.estiba_%I',k) into rows;
  prop:=case k when 'cash_transfers' then 'cashTransfers' when 'cash_returns' then 'cashReturns' else k end;
  result:=jsonb_set(result,array[prop],rows);
 end loop;
 return jsonb_build_object('db',result,'me',profile);
end $$;

create function public.estiba_commit(changes jsonb, request_id uuid) returns jsonb
language plpgsql security invoker set search_path=''
as $$
declare c jsonb; k text; table_name text; record_id text; expected bigint; v bigint; count_rows bigint; old_fingerprint text;
begin
 if estiba_private.my_role() is null then raise exception 'La sesión no tiene un perfil activo.' using errcode='42501'; end if;
 if jsonb_typeof(changes)<>'array' or jsonb_array_length(changes)>10000 then raise exception 'El lote debe contener hasta 10000 cambios.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(827410923);
 select fingerprint into old_fingerprint from public.estiba_commits where id=request_id and user_id=auth.uid();
 if found then
  if old_fingerprint<>md5(changes::text) then raise exception 'Identificador de reintento reutilizado con otro contenido.'; end if;
  return public.estiba_snapshot();
 end if;
 for c in select value from jsonb_array_elements(changes) loop
  k:=c->>'table'; record_id:=c->>'id'; expected:=coalesce((c->>'version')::bigint,0);
  if k not in ('projects','items','parts','moves','alloc','deliveries','expenses','docs','audit','daily','requests','invoices','receipts','cashTransfers','cashReturns') then raise exception 'Colección no permitida: %',k; end if;
  table_name:='estiba_'||case k when 'cashTransfers' then 'cash_transfers' when 'cashReturns' then 'cash_returns' else k end;
  if c->>'op'='delete' then
   execute format('delete from public.%I where id=$1 and version=$2',table_name) using record_id,expected;
  elsif c->>'op'='upsert' and expected=0 then
   execute format('insert into public.%I(id,body) values($1,$2)',table_name) using record_id,c->'body';
  elsif c->>'op'='upsert' then
   execute format('update public.%I set body=$1 where id=$2 and version=$3',table_name) using c->'body',record_id,expected;
  else raise exception 'Operación desconocida.';
  end if;
  get diagnostics count_rows=row_count;
  if count_rows<>1 then raise exception 'El registro cambió en otro equipo o ya no tienes permiso. Actualiza los datos antes de volver a guardar.' using errcode='40001'; end if;
 end loop;
 insert into public.estiba_commits(id,user_id,fingerprint) values(request_id,auth.uid(),md5(changes::text));
 -- Obliga a comprobar saldos y relaciones antes de formar la respuesta.
 set constraints all immediate;
 return public.estiba_snapshot();
end $$;

-- Adjuntos privados: la ruta es obra/colección/registro/autor/archivo.
-- Nunca se habilita acceso público al bucket.
insert into storage.buckets(id,name,public,file_size_limit)
values('estiba-adjuntos','estiba-adjuntos',false,20971520)
on conflict(id) do update set public=false,file_size_limit=20971520;
create function estiba_private.file_read(path text) returns boolean
language sql stable security definer set search_path=''
as $$ select auth.uid() is not null and (
 estiba_private.manager() or
 (split_part(path,'/',2)='invoices' and exists(select 1 from public.estiba_invoices f where f.body->>'storagePath'=path and estiba_private.invoice_access(f.body))) or
 (split_part(path,'/',2)='docs' and estiba_private.warehouse_access(split_part(path,'/',1))) or
 (split_part(path,'/',4)=auth.uid()::text and estiba_private.project_access(split_part(path,'/',1)))
) $$;
create policy estiba_storage_read on storage.objects for select to authenticated using(bucket_id='estiba-adjuntos' and estiba_private.file_read(name));
create policy estiba_storage_insert on storage.objects for insert to authenticated with check(bucket_id='estiba-adjuntos' and split_part(name,'/',4)=auth.uid()::text and split_part(name,'/',2) in ('docs','invoices') and estiba_private.project_access(split_part(name,'/',1)) and (split_part(name,'/',2)<>'docs' or estiba_private.warehouse_access(split_part(name,'/',1))));
create policy estiba_storage_delete on storage.objects for delete to authenticated using(bucket_id='estiba-adjuntos' and (estiba_private.manager() or (split_part(name,'/',4)=auth.uid()::text and estiba_private.project_access(split_part(name,'/',1)))));


-- La gestión de perfiles tiene su propia protección contra cambios concurrentes.
create function estiba_private.guard_profile() returns trigger
language plpgsql security invoker set search_path=''
as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(827410923);
 if TG_OP='UPDATE' then
  if NEW.id<>OLD.id then raise exception 'No se cambia el identificador Auth de una cuenta.'; end if;
  if NEW.role<>OLD.role and (exists(select 1 from public.estiba_projects where owner_id=OLD.id or storekeeper_id=OLD.id) or exists(select 1 from public.estiba_cash_transfers where user_id=OLD.id)) then raise exception 'No se puede cambiar el rol de una cuenta con obras o caja asignadas.'; end if;
 end if;
 if OLD.role='Gerente' and OLD.active and (TG_OP='DELETE' or NEW.role<>'Gerente' or not NEW.active) and not exists(select 1 from public.estiba_profiles where id<>OLD.id and role='Gerente' and active) then raise exception 'Debe quedar al menos un gerente activo.'; end if;
 return case when TG_OP='DELETE' then OLD else NEW end;
end $$;
create trigger estiba_guard_profile before update or delete on public.estiba_profiles for each row execute function estiba_private.guard_profile();

-- Quita la ejecución pública predeterminada; invocación solo autenticada.
revoke all on all functions in schema estiba_private from public,anon;
grant execute on all functions in schema estiba_private to authenticated,service_role;
revoke all on function public.estiba_snapshot() from public,anon;
revoke all on function public.estiba_commit(jsonb,uuid) from public,anon;
grant execute on function public.estiba_snapshot(),public.estiba_commit(jsonb,uuid) to authenticated;
grant select on public.estiba_profiles to authenticated;
grant all on public.estiba_profiles to service_role;
do $$
declare k text;
begin
 foreach k in array array['projects','items','parts','moves','alloc','deliveries','expenses','docs','audit','daily','requests','invoices','receipts','cash_transfers','cash_returns'] loop
  execute format('revoke all on public.estiba_%I from anon',k);
  execute format('grant select,insert,update,delete on public.estiba_%I to authenticated',k);
  execute format('grant all on public.estiba_%I to service_role',k);
 end loop;
end $$;
grant select,insert on public.estiba_commits to authenticated;
grant all on public.estiba_commits to service_role;
notify pgrst,'reload schema';
commit;
