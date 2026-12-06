import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
const storage = () => {const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
const user={id:'00000000-0000-4000-8000-000000000001',name:'Gerente',email:'test@test.local',role:'Gerente',active:true,_version:1};
let authoritative={db:{users:[user]},me:user},failCommit=false;const requests=[];
const sandbox={window:{ESTIBA_CONFIG:{}},localStorage:storage(),sessionStorage:storage(),URL,AbortSignal,crypto:webcrypto,atob,console,fetch:async(url,opts={})=>{
 const body=opts.body?JSON.parse(opts.body):null;requests.push({url,body});
 if(url.includes('/token?grant_type=password'))return new Response(JSON.stringify({access_token:'testtoken',refresh_token:'refresh',expires_in:3600,user:{id:user.id}}));
 if(url.includes('/estiba_snapshot'))return new Response(JSON.stringify(authoritative));
 if(url.includes('/estiba_commit')){if(failCommit)throw Error('Network gone');return new Response(JSON.stringify(authoritative));}
 return new Response('{}');
}};
vm.createContext(sandbox);vm.runInContext(fs.readFileSync(new URL('../../supabase.js',import.meta.url),'utf8'),sandbox);
const cloud=sandbox.window.EstibaCloud;
assert.throws(()=>cloud.configure('https://example.supabase.co','sb_secret_xxx'),/secreta/);console.log('PASS Clave secreta rechazada');
cloud.configure('https://example.supabase.co','sb_publishable_test');assert.equal(cloud.isConfigured(),true);console.log('PASS Configuración pública');
const before=await cloud.login('test@test.local','password');assert.equal(before.me.id,user.id);console.log('PASS Login con Auth y snapshot');
const next=structuredClone(before.db);next.projects.push({id:'p',name:'Proyecto',site:'Lima',start:'2026-01-01',end:'2026-12-31'});
failCommit=true;await assert.rejects(()=>cloud.save(next,before.db),/confirmado/);assert(cloud.hasPendingCommit());console.log('PASS Error de red conserva commit pendiente');
const priorRequests=requests.filter(r=>r.url.includes('/estiba_commit'));assert.equal(priorRequests.length,2);assert.equal(priorRequests[0].body.request_id,priorRequests[1].body.request_id);console.log('PASS Reintento usa identificador idéntico');
const another=structuredClone(next);another.projects[0].id='otro';await assert.rejects(()=>cloud.save(another,before.db),/pendiente/);console.log('PASS Nueva operación bloqueada hasta conciliar');
failCommit=false;authoritative={db:next,me:user};const recovered=await cloud.load();assert.equal(recovered.db.projects[0].id,'p');assert(!cloud.hasPendingCommit());
const recoveredRequest=requests.filter(r=>r.url.includes('/estiba_commit')).at(-1);assert.equal(recoveredRequest.body.request_id,priorRequests[0].body.request_id);assert.deepEqual(recoveredRequest.body.changes,priorRequests[0].body.changes);console.log('PASS Actualizar concilia exactamente el commit pendiente');
assert(!JSON.stringify(cloud.getConfig()).includes('password'));assert(![...Object.values(before.db)].flat().some(x=>x.hash));console.log('PASS Sin contraseñas/hash en snapshot');
cloud.clearConfig();assert.equal(cloud.isConfigured(),false);console.log('PASS Demo explícita limpia configuración activa');
