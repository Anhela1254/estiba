/* ESTIBA Cloud · Supabase Auth / PostgREST / Storage.
 * No clave secreta ni contraseñas persistidas. Requiere config.js antes de este archivo.
 */
(() => {
  "use strict";
  const CONFIG_KEY = "estiba.supabase.config.v2";
  const SESSION_KEY = "estiba.supabase.session.v2";
  const PENDING_KEY = "estiba.supabase.pending.v2";
  const COLLECTIONS = ["projects", "items", "parts", "cashTransfers", "expenses", "cashReturns", "moves", "alloc", "deliveries", "daily", "requests", "receipts", "docs", "invoices", "audit"];
  const emptyDB = () => Object.fromEntries(["users", ...COLLECTIONS].map(k => [k, []]));
  let currentSession = null, refreshPromise = null;
  const fileCache = new Map();
  const profileVersions = new Map();
  const clone = x => JSON.parse(JSON.stringify(x));
  function stored(key, area = localStorage) { try { return JSON.parse(area.getItem(key) || "null"); } catch { return null; } }
  function getConfig() {
    const s = stored(CONFIG_KEY);
    if (s) return {url: s.url || "", key: s.key || "", usersFunction: s.usersFunction || "estiba-users"};
    const c = window.ESTIBA_CONFIG || {};
    return {url: c.supabaseUrl || c.url || "", key: c.supabaseKey || c.key || "", usersFunction: c.usersFunction || "estiba-users"};
  }
  const isConfigured = () => !!(getConfig().url && getConfig().key);
  function configure(url, key) {
    url = String(url || "").trim().replace(/\/+$/, ""); key = String(key || "").trim();
    if (!url && !key) return clearConfig();
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname))) throw Error("La URL de Supabase debe usar HTTPS.");
    if (parsed.pathname !== "/" || parsed.search || parsed.hash || parsed.username || parsed.password) throw Error("Copia la URL base del proyecto, sin rutas ni parámetros.");
    if (key.startsWith("sb_secret_")) throw Error("No uses una clave secreta. Copia la clave publicable sb_publishable_.");
    if (!key.startsWith("sb_publishable_")) {
      try {
        const payload = JSON.parse(atob(key.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));
        if (payload.role !== "anon") throw Error("role");
      } catch { throw Error("Usa una clave publicable sb_publishable_ o la clave anon heredada. Nunca service_role."); }
    }
    localStorage.setItem(CONFIG_KEY, JSON.stringify({url, key, usersFunction:getConfig().usersFunction}));
    currentSession = null; sessionStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(PENDING_KEY); fileCache.clear();
  }
  function clearConfig() {
    // Una configuración vacía explícita permite probar la demo aunque config.js tenga valores.
    localStorage.setItem(CONFIG_KEY, JSON.stringify({url:"",key:""}));
    currentSession = null; sessionStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(PENDING_KEY); fileCache.clear();
  }
  function saveSession(s) {
    currentSession = {access_token:s.access_token,refresh_token:s.refresh_token,expires_at:s.expires_at || Math.floor(Date.now()/1000)+(s.expires_in || 3600),user:s.user,url:getConfig().url};
    sessionStorage.setItem(SESSION_KEY,JSON.stringify(currentSession));
  }
  function humanError(raw,status) {
    let msg = raw?.message || raw?.msg || raw?.error_description || raw?.error || `Supabase respondió ${status}.`;
    if (typeof msg !== "string") msg = JSON.stringify(msg);
    if (/invalid login credentials/i.test(msg)) msg="Correo o contraseña incorrectos.";
    if (/email not confirmed/i.test(msg)) msg="Confirma el correo de la cuenta antes de ingresar.";
    if (/row.level security|permission denied/i.test(msg)) msg="Tu perfil no tiene permiso para esta operación u obra.";
    if (/does not exist|schema cache/i.test(msg) && /estiba_/i.test(msg)) msg="Falta instalar la base de datos. Ejecuta supabase/schema.sql en el SQL Editor del proyecto.";
    if (/duplicate key/i.test(msg)) msg="Ya existe un registro con ese identificador o código. Actualiza los datos y revisa los duplicados.";
    const e=new Error(msg); e.status=status; e.code=raw?.code; return e;
  }
  async function request(path,{method="GET",body,auth=true,raw=false,retry=true,headers={}}={}) {
    const config=getConfig();
    if (!isConfigured()) throw Error("Primero configura la URL y clave pública de Supabase.");
    if (auth) await ensureSession();
    const h={apikey:config.key,...headers};
    if(auth)h.Authorization=`Bearer ${currentSession.access_token}`;
    if(body!==undefined&&!raw)h["Content-Type"]="application/json";
    let response;
    try {
      response=await fetch(config.url+path,{method,headers:h,body:body===undefined?undefined:raw?body:JSON.stringify(body),signal:AbortSignal.timeout(30000),cache:"no-store"});
    } catch (e) { const err=Error("No se pudo contactar con Supabase. Revisa la conexión y vuelve a intentar. El cambio no se ha confirmado.");err.network=true;throw err; }
    const txt=await response.text();let data;
    try{data=txt?JSON.parse(txt):null;}catch{data={message:txt.slice(0,300)};}
    if(response.status===401&&auth&&retry){await refresh();return request(path,{method,body,auth,raw,retry:false,headers});}
    if(!response.ok)throw humanError(data,response.status);
    return data;
  }
  async function refresh() {
    if(refreshPromise)return refreshPromise;
    refreshPromise=(async()=>{
      if(!currentSession?.refresh_token)throw Error("La sesión venció. Vuelve a iniciar sesión.");
      try{
        const s=await request("/auth/v1/token?grant_type=refresh_token",{method:"POST",auth:false,body:{refresh_token:currentSession.refresh_token}});
        saveSession(s);
      }catch(e){if(!e.network){currentSession=null;sessionStorage.removeItem(SESSION_KEY);}throw e;}
    })();
    try{await refreshPromise;}finally{refreshPromise=null;}
  }
  async function ensureSession(){
    if(!currentSession){const s=stored(SESSION_KEY,sessionStorage);if(s?.url===getConfig().url)currentSession=s;}
    if(!currentSession?.access_token)throw Error("Inicia sesión con tu cuenta Supabase.");
    if(currentSession.expires_at*1000<Date.now()+60000)await refresh();
  }
  const encodePath = p=>p.split("/").map(encodeURIComponent).join("/");
  async function signFile(path){
    const cached=fileCache.get(path);
    if(cached&&cached.until>Date.now())return cached.url;
    const r=await request("/storage/v1/object/sign/estiba-adjuntos/"+encodePath(path),{method:"POST",body:{expiresIn:3600}});
    let url=r.signedURL||r.signedUrl;
    if(!url)throw Error("Storage no devolvió un enlace para el adjunto.");
    if(!/^https?:\/\//.test(url))url=getConfig().url+(url.startsWith("/storage/v1/")?"":"/storage/v1")+url;
    fileCache.set(path,{url,until:Date.now()+3300000});return url;
  }
  async function hydrate(result){
    if(!result?.db||!result.me?.active)throw Error("La cuenta no tiene un perfil activo en ESTIBA.");
    result.db={...emptyDB(),...result.db};
    profileVersions.clear();
    for(const user of result.db.users)profileVersions.set(user.id,user._version);
    const records=[...result.db.docs,...result.db.invoices].filter(r=>r.storagePath);
    // Cuatro cargas simultáneas evitan saturar Storage con historiales grandes.
    let index=0;
    await Promise.all(Array.from({length:Math.min(4,records.length)},async()=>{while(index<records.length){const r=records[index++];try{r.data=await signFile(r.storagePath);delete r.attachmentError;}catch(e){r.data="";r.attachmentError=e.message;}}}));
    return result;
  }
  async function load(){
    const pending=stored(PENDING_KEY,sessionStorage);
    if(pending){
      try{
        const recovered=await request("/rest/v1/rpc/estiba_commit",{method:"POST",body:{changes:JSON.parse(pending.fingerprint),request_id:pending.id}});
        sessionStorage.removeItem(PENDING_KEY);
        return hydrate(recovered);
      }catch(e){
        if(e.network)throw Error("El guardado anterior aún no se ha podido confirmar. Mantén esta sesión y pulsa Actualizar cuando vuelva la conexión.");
        sessionStorage.removeItem(PENDING_KEY);
        // Una respuesta definitiva de rechazo asegura que no hubo escritura parcial.
        const result=await request("/rest/v1/rpc/estiba_snapshot",{method:"POST",body:{}});
        result.pendingRejection=e.message;
        return hydrate(result);
      }
    }
    return hydrate(await request("/rest/v1/rpc/estiba_snapshot",{method:"POST",body:{}}));
  }
  async function login(email,password){
    const s=await request("/auth/v1/token?grant_type=password",{method:"POST",auth:false,body:{email:String(email).trim().toLowerCase(),password}});
    saveSession(s);
    try{return await load();}catch(e){currentSession=null;sessionStorage.removeItem(SESSION_KEY);throw e;}
  }
  async function restore(){
    if(!isConfigured())return null;
    const s=stored(SESSION_KEY,sessionStorage);
    if(!s||s.url!==getConfig().url)return null;
    currentSession=s;
    try{return await load();}catch(e){if(e.status===401||e.status===400){currentSession=null;sessionStorage.removeItem(SESSION_KEY);return null;}throw e;}
  }
  async function logout(){
    try{if(currentSession||stored(SESSION_KEY,sessionStorage))await request("/auth/v1/logout?scope=local",{method:"POST"});}
    finally{currentSession=null;sessionStorage.removeItem(SESSION_KEY);sessionStorage.removeItem(PENDING_KEY);fileCache.clear();}
  }
  function clean(row){
    const r=clone(row);
    delete r._version;delete r.hash;delete r.password;delete r.pass;delete r.attachmentError;
    if(r.storagePath)delete r.data;
    return r;
  }
  function stable(value){
    if(Array.isArray(value))return "["+value.map(stable).join(",")+"]";
    if(value&&typeof value==="object")return "{"+Object.keys(value).sort().map(k=>JSON.stringify(k)+":"+stable(value[k])).join(",")+"}";
    return JSON.stringify(value);
  }
  async function uploadRecord(row,table){
    if(!row.data?.startsWith("data:"))return;
    const blob=await(await fetch(row.data)).blob();
    const max=table==="invoices"?5*1024*1024:20*1024*1024;
    if(blob.size>max)throw Error(`El adjunto supera ${max/1024/1024} MB.`);
    if(table==="invoices"&&!["image/jpeg","image/png","image/webp","application/pdf"].includes(blob.type))throw Error("El comprobante debe ser JPG, PNG, WebP o PDF.");
    const ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","application/pdf":"pdf"}[blob.type]||"bin";
    const path=[row.p,table,row.id,currentSession.user.id,crypto.randomUUID()+"."+ext].join("/");
    await request("/storage/v1/object/estiba-adjuntos/"+encodePath(path),{method:"POST",body:blob,raw:true,headers:{"Content-Type":blob.type||"application/octet-stream","x-upsert":"false"}});
    row.storagePath=path;row.mime=blob.type;row.size=blob.size;delete row.data;
  }
  async function save(db,before){
    await ensureSession();
    if(stored(PENDING_KEY,sessionStorage)){
      const e=Error("Hay un guardado pendiente de confirmar. Pulsa Actualizar antes de registrar otra operación para evitar duplicados.");e.code="PENDING_COMMIT";throw e;
    }
    const prev=before||emptyDB(),next=clone(db),meId=currentSession.user.id;
    // Auth se administra por la función de servidor, nunca por un JSON de respaldo.
    if(stable((next.users||[]).map(clean))!==stable((prev.users||[]).map(clean)))throw Error("Los perfiles se administran con Gestionar usuarios, no mediante importación de datos.");
    const changes=[];
    for(const table of COLLECTIONS){
      const old=new Map((prev[table]||[]).map(r=>[r.id,r]));
      for(const source of next[table]||[]){
        let record=clean(source);const previous=old.get(record.id);
        if(previous&&stable(record)===stable(clean(previous)))continue;
        if(!record.id)throw Error("Un registro no tiene identificador.");
        if(table==="deliveries"&&!record.p)record.p=next.alloc.find(a=>a.id===record.a)?.p;
        if(!["projects","parts","items"].includes(table)&&!record.by)record.by=meId;
        if(table==="expenses"&&!record.paymentSource)record.paymentSource="Empresa";
        if(["docs","invoices"].includes(table))await uploadRecord(record,table);
        changes.push({table,id:record.id,op:"upsert",version:previous?Number(previous._version):0,body:record});
        if(previous&&!Number.isFinite(Number(previous._version)))throw Error("Falta la versión del registro. Actualiza los datos antes de guardar.");
      }
    }
    for(const table of [...COLLECTIONS].reverse()){
      const ids=new Set((next[table]||[]).map(r=>r.id));
      for(const row of prev[table]||[])if(!ids.has(row.id))changes.push({table,id:row.id,op:"delete",version:Number(row._version)});
    }
    if(!changes.length)return {db,me:next.users.find(u=>u.id===meId)};
    const fingerprint=stable(changes),pending=stored(PENDING_KEY,sessionStorage);
    const requestId=pending?.fingerprint===fingerprint?pending.id:crypto.randomUUID();
    sessionStorage.setItem(PENDING_KEY,JSON.stringify({id:requestId,fingerprint}));
    let result;
    try{
      try{result=await request("/rest/v1/rpc/estiba_commit",{method:"POST",body:{changes,request_id:requestId}});}
      catch(e){if(!e.network)throw e;result=await request("/rest/v1/rpc/estiba_commit",{method:"POST",body:{changes,request_id:requestId}});}
    }catch(e){if(!e.network)sessionStorage.removeItem(PENDING_KEY);throw e;}
    sessionStorage.removeItem(PENDING_KEY);
    return hydrate(result);
  }
  async function manageUser(input){
    await request("/functions/v1/"+encodeURIComponent(getConfig().usersFunction),{method:"POST",body:{...input,expected_version:input.id?profileVersions.get(input.id):undefined,email:String(input.email||"").trim().toLowerCase()}});
    return load();
  }
  async function probe(){await request("/auth/v1/settings",{auth:false});return {ok:true,url:getConfig().url};}
  window.EstibaCloud=Object.freeze({isConfigured,getConfig,configure,clearConfig,login,logout,restore,load,save,manageUser,probe,signFile,emptyDB,hasPendingCommit:()=>!!stored(PENDING_KEY,sessionStorage)});
})();
