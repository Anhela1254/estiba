import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
const db=new PGlite();
const log=[];const ok=(name)=>{log.push({name,passed:true});console.log('PASS',name)};
const fail=(name,e)=>{console.error('FAIL',name,e.message,e.where);process.exitCode=1;throw e};
const id={g:'00000000-0000-4000-8000-000000000001',c:'00000000-0000-4000-8000-000000000002',l:'00000000-0000-4000-8000-000000000003',o:'00000000-0000-4000-8000-000000000004'};
const setup=`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,service_role;grant execute on function auth.uid() to authenticated,service_role;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);create table storage.objects(id uuid primary key,bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant all on storage.objects to authenticated;`;
await db.exec(setup);await db.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url),'utf8'));ok('Instalación SQL completa');
for(const [key,userId] of Object.entries(id)){await db.query('insert into auth.users values($1,$2)',[userId,key+'@test.local']);await db.query('insert into public.estiba_profiles(id,name,email,role) values($1,$2,$3,$4)',[userId,'Usuario '+key,key+'@test.local',key==='g'?'Gerente':key==='l'?'Logístico':'Coordinador']);}
let serial=10;
async function as(user){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id[user]]);await db.exec('set role authenticated');}
const change=(table,body,version=0)=>({table,id:body.id,op:'upsert',body,version});
async function commit(user,changes,nonce){await as(user);return (await db.query('select public.estiba_commit($1::jsonb,$2::uuid) as result',[JSON.stringify(changes),nonce||'10000000-0000-4000-8000-'+String(++serial).padStart(12,'0')])).rows[0].result;}
async function snapshot(user){await as(user);return (await db.query('select public.estiba_snapshot() as result')).rows[0].result;}
async function denied(name,user,changes,pattern){try{await commit(user,changes);throw new Error('unexpected success');}catch(e){if(e.message==='unexpected success')fail(name,e);if(pattern&&!pattern.test(e.message))fail(name,e);ok(name);}}
const project={id:'p1',name:'Quichuas',site:'Huancavelica',owner:id.c,storekeeper:id.l,start:'2025-01-01',end:'2027-12-31',status:'En ejecución'};
const part={id:'b1',p:'p1',code:'01.01',name:'Concreto',unit:'m3',q:100,price:100,start:'2025-01-01',end:'2027-12-31'};
const item={id:'i1',name:'Cemento',unit:'bolsa',type:'Material',group:'Agregados',min:5};
const fund={id:'f1',p:'p1',user:id.c,amount:50000,d:'2026-01-01',note:'Caja inicial',by:id.g};
await commit('g',[change('projects',project),change('parts',part),change('items',item),change('cashTransfers',fund)]);ok('Gerencia crea obra, partida, recurso y caja de S/ 50000');
const expense={id:'e1',p:'p1',b:'b1',d:'2026-01-02',cat:'Materiales',sub:'Cemento',who:'Proveedor',detail:'Compra de cemento',amount:10000,by:id.c,paymentSource:'Caja'};
await commit('c',[change('expenses',expense)]);ok('Coordinador registra gasto propio');
await denied('Caja no permite exceder saldo','c',[change('expenses',{...expense,id:'e2',amount:40001})],/Saldo de caja/);
await denied('Caja impide gasto anterior al desembolso','c',[change('expenses',{...expense,id:'e3',amount:100,d:'2025-12-31'})],/Saldo de caja/);
await denied('La caja rechaza fondos futuros','g',[change('cashTransfers',{...fund,id:'futurefund',d:'2099-01-01'})],/fecha futura/);
await denied('La caja rechaza gastos futuros','c',[change('expenses',{...expense,id:'futureexpense',d:'2099-01-01'})],/fecha futura/);
await denied('Coordinador no asigna su propio dinero','c',[change('cashTransfers',{...fund,id:'f2',by:id.c})],/row-level security/);
await denied('Coordinador no imputa gasto como Empresa','c',[change('expenses',{...expense,id:'e4',paymentSource:'Empresa'})],/coordinador|row-level security/i);
await denied('Logística no registra gastos financieros','l',[change('expenses',{...expense,id:'e5',by:id.l})],/coordinador|row-level security/i);
await denied('Logística no registra avances físicos','l',[change('daily',{id:'d0',p:'p1',b:'b1',d:'2026-01-02',q:2,note:'No autorizado',by:id.l})],/row-level security/);
await denied('Otro coordinador no opera obra no asignada','o',[change('expenses',{...expense,id:'e6',by:id.o})],/row-level security/);
let ss=await snapshot('l');if(ss.db.expenses.length||ss.db.cashTransfers.length||ss.db.daily.length)throw Error('Leak');ok('RLS oculta caja, gastos y avances a logística');
ss=await snapshot('o');if(ss.db.projects.length||ss.db.parts.length||ss.db.expenses.length)throw Error('Leak');ok('RLS aísla obras ajenas');
await commit('c',[change('daily',{id:'d1',p:'p1',b:'b1',d:'2026-01-02',q:60,note:'Primera etapa',by:id.c})]);ok('Coordinador registra producción');
await denied('El metrado acumulado no excede presupuesto','c',[change('daily',{id:'d2',p:'p1',b:'b1',d:'2026-01-03',q:41,note:'Exceso',by:id.c})],/metrados|metrado/);
await denied('Un reporte por partida y fecha','c',[change('daily',{id:'d3',p:'p1',b:'b1',d:'2026-01-02',q:1,note:'Duplicado',by:id.c})],/duplicate key/);
const move={id:'m1',p:'p1',b:'b1',i:'i1',q:100,cost:100,d:'2026-01-02',kind:'Ingreso',by:id.l,note:'Compra pagada por coordinador',expenseId:'e1'};
await commit('l',[change('moves',move)]);ok('Logística vincula recepción a gasto Caja sin poder leer gastos');
await denied('No recibe por encima del gasto vinculado','l',[change('moves',{...move,id:'m2',q:1})],/superan el importe/);
await denied('No admite salida superior al stock de la obra','l',[change('moves',{...move,id:'m3',q:101,cost:0,kind:'Salida',expenseId:''})],/Stock insuficiente/);
const alloc={id:'a1',p:'p1',b:'b1',i:'i1',q:50,d:'2026-01-02',by:id.l};
await commit('l',[change('alloc',alloc)]);ok('Logística reserva recurso disponible');
await denied('Stock reservado no está libre para otras salidas','l',[change('moves',{...move,id:'m4',q:51,cost:0,kind:'Salida',expenseId:''})],/reservas/);
const delivery={id:'v1',p:'p1',a:'a1',q:25,d:'2026-01-03',status:'Completada',by:id.l,sender:'Logística',receiver:'Obra',actual:'2026-01-03'};
await denied('Entrega completada exige salida correlacionada','l',[change('deliveries',delivery)],/salida/);
await commit('l',[change('moves',{...move,id:'m5',q:25,cost:0,kind:'Salida',expenseId:'',delivery:'v1'}),change('deliveries',delivery)]);ok('Entrega y salida se confirman en una transacción');
ss=await snapshot('g');const d=ss.db.daily.find(x=>x.id==='d1');
await commit('c',[change('daily',{...d,q:65},d._version)]);ok('Corrección con versión actual');
await denied('Conflicto concurrente no sobrescribe cambios','c',[change('daily',{...d,q:66},d._version)],/cambió/);
const nonce='20000000-0000-4000-8000-000000000001';const ret=change('cashReturns',{id:'ret1',p:'p1',user:id.c,by:id.c,d:'2026-01-04',amount:100,note:'Devolución'});
await commit('c',[ret],nonce);await commit('c',[ret],nonce);ss=await snapshot('g');if(ss.db.cashReturns.length!==1)throw Error('Duplicate commit');ok('Reintento idempotente no duplica caja');
await denied('Lote rechazado revierte todas sus operaciones','c',[change('cashReturns',{...ret.body,id:'ret2',amount:100}),change('expenses',{...expense,id:'failbatch',amount:50000})],/Saldo/);
ss=await snapshot('g');if(ss.db.cashReturns.some(x=>x.id==='ret2'))throw Error('Partial commit');ok('Atomicidad comprobada tras error de saldo');
await db.exec('reset role');const logs=(await db.query('select count(*) n from estiba_private.change_log')).rows[0].n;if(+logs<10)throw Error('No audit');ok('Auditoría automática de cambios confirmada');
// Controles que también protegen llamadas directas al Data API.
await as('c');try{await db.query("update public.estiba_profiles set role='Gerente' where id=$1",[id.c]);throw Error('unexpected success');}catch(e){if(e.message==='unexpected success')throw e;ok('Coordinador no puede elevar su perfil mediante SQL');}
await db.exec('reset role');try{await db.query("update public.estiba_profiles set active=false where id=$1",[id.g]);throw Error('unexpected success');}catch(e){if(e.message==='unexpected success')throw e;ok('El último gerente activo no puede desactivarse');}
await db.query("update public.estiba_profiles set active=false where id=$1",[id.c]);await as('c');try{await db.query('select public.estiba_snapshot()');throw Error('unexpected success');}catch(e){if(e.message==='unexpected success')throw e;ok('Cuenta desactivada pierde acceso sin esperar a que venza el JWT');}
await db.exec('reset role');await db.query("update public.estiba_profiles set active=true where id=$1",[id.c]);
await commit('g',[change('projects',{...project,id:'p2',name:'Segunda obra',owner:id.o}),change('parts',{...part,id:'b2',p:'p2'})]);
await denied('Stock de una obra no financia salidas de otra','l',[change('moves',{...move,id:'m6',p:'p2',b:'b2',q:1,cost:0,kind:'Salida',expenseId:''})],/Stock insuficiente/);
await denied('Una recepción no puede usar gasto de otra obra','l',[change('moves',{...move,id:'m7',p:'p2',b:'b2',q:1})],/misma obra/);
await denied('Un adjunto no puede copiar la ruta privada de otro registro','c',[change('invoices',{id:'invoice-a',p:'p1',kind:'expense',ref:'e1',num:'F001',d:'2026-01-02',by:id.c,storagePath:'p1/invoices/secret-row/'+id.g+'/photo.jpg'})],/ruta del archivo/);
// Versión 3: los campos nuevos viajan en body; no requieren migrar el esquema instalado.
const p3={...project,id:'p3',name:'Obra v3',groups:{'01':'OBRAS PROVISIONALES','01.01':'CASETAS'},budgetSummary:{generales:5000}};
await commit('g',[change('projects',p3),change('parts',{...part,id:'n1',p:'p3',code:'01.01.01',q:105.5,start:'',end:''}),change('parts',{...part,id:'n2',p:'p3',code:'01.01.02',start:'',end:''})]);
await commit('g',[change('expenses',{id:'pay1',p:'p3',b:'',d:'2026-01-05',cat:'Gastos generales',sub:'Planilla',who:'Trabajador',position:'Residente',payType:'Mensual',period:'2026-01',payroll:'lote1',gross:4500,deductions:585,contributions:405,detail:'Planilla mensual 2026-01',amount:4905,docType:'Planilla',docNum:'',igv:0,resp:id.c,by:id.g,paymentSource:'Empresa'}),change('expenses',{id:'fac1',p:'p3',b:'n1',d:'2026-01-05',cat:'Materiales',sub:'Fierro',who:'Proveedor',detail:'Fierro',amount:1180,docType:'Factura',docNum:'F001-1',igv:180,resp:id.c,by:id.g,paymentSource:'Empresa'}),change('receipts',{id:'rec1',p:'p3',d:'2026-01-06',who:'Cliente',detail:'Valorización',incomeType:'Saldo inicial',amount:118000,docType:'Factura',igv:18000,by:id.g})]);
ss=await snapshot('g');if(ss.db.projects.find(x=>x.id==='p3').groups['01.01']!=='CASETAS'||ss.db.expenses.find(x=>x.id==='pay1').gross!==4500||ss.db.expenses.find(x=>x.id==='fac1').igv!==180)throw Error('Campos nuevos perdidos');ok('Planilla, IGV, títulos y responsable se guardan sin migrar el esquema');
const v=k=>{const r=ss.db.parts.find(x=>x.id===k);const {_version,...body}=r;return {body,_version};},proj3=(()=>{const {_version,...body}=ss.db.projects.find(x=>x.id==='p3');return {body,_version};})();
await commit('g',[change('projects',{...proj3.body,start:'2024-12-01'},proj3._version),change('parts',{...v('n1').body,q:120,start:'2024-12-15',end:'2025-02-01'},v('n1')._version),change('parts',{...part,id:'n3',p:'p3',code:'01.01.03',start:'',end:''}),{table:'parts',id:'n2',op:'delete',version:v('n2')._version}]);
ss=await snapshot('g');if(ss.db.parts.filter(x=>x.p==='p3').map(x=>x.id).sort().join()!=='n1,n3')throw Error('Reemplazo incompleto');ok('Sobrescribir presupuesto y ampliar plazo se confirma en una sola transacción');
await denied('La base impide retirar una partida con gastos','g',[{table:'parts',id:'n1',op:'delete',version:2}],/foreign key|violates/);
await db.exec('reset role');
await db.exec("set role anon");try{await db.query('select public.estiba_snapshot()');throw Error('unexpected success');}catch(e){if(e.message==='unexpected success')throw e;ok('Acceso anónimo rechazado');}
await db.close();
fs.writeFileSync(new URL('results.json', import.meta.url),JSON.stringify({passed:log.length,checks:log},null,2));
console.log('ALL TESTS PASSED',log.length);
