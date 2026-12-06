"use strict";
/* Intercambio de datos: no cambia la base hasta que el usuario revisa y confirma. */
const Transfer = (() => {
  const specs = {
    projects: { label: "Proyectos", keys: "id,name,site,owner,storekeeper,start,end,status,budgetSummary,budgetSource", required: "name,site,owner,start,end,status" },
    parts: { label: "Partidas y presupuesto", keys: "id,p,code,name,unit,q,price,cap,start,end,sourcePage,sourcePartial,sourceUid,sourceWbs", required: "code,name,unit,q,price" },
    schedule: { label: "Cronograma", keys: "p,code,name,start,end,sourceUid,sourceWbs", required: "start,end" },
    daily: { label: "Avances diarios", keys: "id,p,b,d,q,note,by", required: "b,d,q,note" },
    expenses: { label: "Gastos", keys: "id,p,b,d,cat,sub,who,detail,amount,by,paymentSource", required: "d,cat,sub,who,detail,amount" },
    cashTransfers: { label: "Asignaciones de caja", keys: "id,p,user,d,amount,note,by", required: "user,d,amount,note" },
    cashReturns: { label: "Devoluciones de caja", keys: "id,p,user,d,amount,note,by", required: "user,d,amount,note" },
    receipts: { label: "Cobros de clientes", keys: "id,p,d,who,detail,amount,by", required: "d,who,detail,amount" },
    items: { label: "Recursos del almacén", keys: "id,name,type,group,unit,min", required: "name,type,group,unit" },
    moves: { label: "Entradas y salidas", keys: "id,p,b,i,kind,q,cost,d,who,note,by,request,delivery,type,group,expenseId", required: "i,kind,q,d" },
    alloc: { label: "Asignaciones de recursos", keys: "id,p,b,i,q,d,by", required: "b,i,q,d" },
    deliveries: { label: "Entregas", keys: "id,a,q,d,status,sender,receiver,note,actual", required: "a,q,d,status,sender,receiver" },
    requests: { label: "Requerimientos", keys: "id,p,b,i,q,d,need,priority,note,status,by,manager,decision,reason,move", required: "b,i,q,need,priority,note" },
    invoices: { label: "Facturas y sustentos", keys: "id,p,kind,ref,num,d,by,filename,data,url,storagePath,mime,size", required: "kind,ref,num,d" },
    docs: { label: "Documentos", keys: "id,p,e,i,name,type,d,by,filename,data,url,storagePath,mime,size", required: "name,type,d" },
  };
  const sequence = ["projects","items","parts","cashTransfers","expenses","cashReturns","receipts","daily","requests","moves","alloc","deliveries","invoices","docs"];
  const role = () => me?.role;
  const manager = () => role() === "Gerente" || (typeof admin === "function" && admin());
  const permitted = (entity, writing = false) => {
    if (manager()) return true;
    if (entity === "backup" || ["projects","receipts"].includes(entity)) return false;
    if (role() === "Coordinador") return (writing ? ["daily","expenses","cashReturns"] : ["schedule","daily","expenses","cashTransfers","cashReturns"]).includes(entity);
    if (role() === "Logístico") return ["items","moves","alloc","deliveries","requests","invoices","docs"].includes(entity);
    return false;
  };
  const normalize = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  const aliases = {codigo:"code",descripcion:"name",unidad:"unit",metrado:"q",cantidad:"q",preciounitario:"price",preciounitarios:"price",precio:"price",importe:"amount",monto:"amount",fecha:"d",inicio:"start",inicioprogramado:"start",fin:"end",finprogramado:"end",termino:"end",proyecto:"p",obra:"p",partida:"b",codigopartida:"b",partidaid:"b",recurso:"i",recursoid:"i",coordinador:"user",usuario:"user",responsable:"owner",logistico:"storekeeper",almacenero:"storekeeper",autor:"by",categoria:"cat",subcategoria:"sub",proveedor:"who",concepto:"detail",fuente:"paymentSource",formapago:"paymentSource",movimiento:"kind",fechanecesaria:"need",prioridad:"priority",observacion:"note",observaciones:"note",nota:"note",stockminimo:"min",familia:"group",tipo:"type",estado:"status",numerofactura:"num",factura:"num",referencia:"ref",ubicacion:"site",costounitario:"cost",wbs:"sourceWbs",uid:"sourceUid"};
  let pending = null;
  const clone = x => JSON.parse(JSON.stringify(x));
  const assert = (condition, msg) => { if (!condition) throw Error(msg); };
  const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().slice(0,10) === s;
  function number(v, label, min = 0, positive = false) {
    if (typeof v === "number") { assert(Number.isFinite(v) && (positive ? v > min : v >= min), `${label}: valor fuera de rango.`); return v; }
    let s = String(v ?? "").trim().replace(/\s/g, "");
    assert(s && !/[eE]/.test(s), `${label}: indica un número sin moneda.`);
    if (s.includes(",") && s.includes(".")) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replaceAll(".", "").replace(",", ".") : s.replaceAll(",", "");
    else if (s.includes(",")) { assert(!/^\d{1,3},\d{3}$/.test(s), `${label}: «${s}» es ambiguo. Escribe 1000 o 1.00 sin separador de miles.`); s = s.replace(",", "."); }
    assert(/^-?\d+(\.\d+)?$/.test(s), `${label}: número no válido.`);
    const n = Number(s); assert(Number.isFinite(n) && (positive ? n > min : n >= min), `${label}: valor fuera de rango.`);return n;
  }
  function dateValue(v) {
    if (typeof v === "number") return new Date(Date.UTC(1899,11,30) + Math.floor(v) * 86400000).toISOString().slice(0,10);
    let s = String(v ?? "").trim();
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) s = s.slice(0,10);
    const m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);if (m) s = `${m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}`;
    assert(isDate(s), `Fecha no válida: ${s}. Usa AAAA-MM-DD o DD/MM/AAAA.`);return s;
  }
  function parseCSV(text) {
    text = text.replace(/^\uFEFF/, "");
    const first = text.split(/\r?\n/)[0];
    let quote = false; const scores = {",":0,";":0,"\t":0};
    for (let i=0;i<first.length;i++) {const c=first[i];if(c==='"')quote=!quote;else if(!quote && c in scores)scores[c]++;}
    const separator = Object.keys(scores).sort((a,b)=>scores[b]-scores[a])[0];
    let rows=[],row=[],cell="",inside=false,closed=false;
    for(let i=0;i<text.length;i++) {
      const c=text[i];
      if(inside) { if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{inside=false;closed=true;}}else cell+=c;continue; }
      if(c==='"'){assert(!cell && !closed,"CSV: comillas inesperadas.");inside=true;continue;}
      if(c===separator){row.push(cell);cell="";closed=false;continue;}
      if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.trim()))rows.push(row);row=[];cell="";closed=false;continue;}
      assert(!closed||/\s/.test(c),"CSV: carácter inesperado después de las comillas.");if(!closed)cell+=c;
    }
    assert(!inside,"CSV: falta cerrar comillas.");row.push(cell);if(row.some(x=>x.trim()))rows.push(row);
    assert(rows.length>1,"El archivo necesita encabezados y al menos una fila.");assert(rows.length<=10001,"Máximo 10 000 filas por importación.");return rows;
  }
  function parseXML(text) {
    assert(!/<!DOCTYPE|<!ENTITY/i.test(text),"XML con entidades externas no admitido.");
    const doc = new DOMParser().parseFromString(text,"application/xml");assert(!doc.querySelector("parsererror"),"XML no válido.");return doc;
  }
  const descendants = (node, name) => [...node.getElementsByTagNameNS("*",name)];
  const textOf = (node,name) => descendants(node,name)[0]?.textContent || "";
  async function readXLSX(file, entity) {
    assert(typeof JSZip !== "undefined","No se cargó el lector de Excel.");
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    let expanded=0;for(const entry of Object.values(zip.files))expanded += entry._data?.uncompressedSize||0;
    assert(expanded<=80*1024*1024,"Excel excede 80 MB al descomprimir.");
    async function xml(path, required=true) { const f=zip.file(path);assert(f||!required,`Excel incompleto: falta ${path}.`);return f?parseXML(await f.async("string")):null; }
    const book=await xml("xl/workbook.xml"),rels=await xml("xl/_rels/workbook.xml.rels"),str=await xml("xl/sharedStrings.xml",false);
    const strings=str?descendants(str,"si").map(si=>descendants(si,"t").map(t=>t.textContent).join("")):[];
    const sheets=descendants(book,"sheet"), labels=[entity,specs[entity]?.label,entity==="parts"?"Partidas":"",entity==="schedule"?"Cronograma":"",entity==="budgetSummary"?"Resumen presupuesto":""].map(normalize);
    const sheet=sheets.find(s=>labels.includes(normalize(s.getAttribute("name"))))||sheets[0];assert(sheet,"Excel sin hojas.");
    const rid=sheet.getAttribute("r:id")||sheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id");
    const relation=descendants(rels,"Relationship").find(r=>r.getAttribute("Id")===rid);assert(relation,"No se encuentra la hoja Excel.");
    assert(relation.getAttribute("TargetMode")!=="External","No se admiten hojas externas.");
    let target=relation.getAttribute("Target");target=target.startsWith("/")?target.slice(1):"xl/"+target;
    const segments=[];for(const s of target.split("/")){if(s==="..")segments.pop();else if(s!==".")segments.push(s);}target=segments.join("/");
    const sheetXml=await xml(target), rows=[];
    for(const row of descendants(sheetXml,"row")){
      const cells=[];
      for(const c of descendants(row,"c")){
        const letters=(c.getAttribute("r")||"").replace(/[0-9]/g,"");let index=0;for(const letter of letters)index=index*26+letter.charCodeAt(0)-64;index=index?index-1:cells.length;
        assert(index<100,"Excel: máximo 100 columnas.");
        const type=c.getAttribute("t"),v=textOf(c,"v");
        assert(!descendants(c,"f").length || v!=="","Excel tiene fórmulas sin resultado. Abre, recalcula y guarda el libro.");
        cells[index]=type==="s"?(strings[Number(v)]??""):type==="inlineStr"?descendants(c,"t").map(t=>t.textContent).join(""):type==="b"?(v==="1"?"true":"false"):(v!==""&&(!type||type==="n")?Number(v):v);
      }
      if(cells.some(v=>v!==""&&v!=null))rows.push(cells);
      assert(rows.length<=10001,"Máximo 10 000 filas por importación.");
    }
    assert(rows.length>1,"La hoja seleccionada está vacía.");
    if(["1","true"].includes(descendants(book,"workbookPr")[0]?.getAttribute("date1904"))){
      const dateColumns=rows[0].map((head,i)=>["start","end","d","need","actual","decision"].includes(aliases[normalize(head)]||String(head))?i:-1).filter(i=>i>=0);
      for(const row of rows.slice(1))for(const i of dateColumns)if(typeof row[i]==="number")row[i]+=1462;
    }
    return {rows,sheet:sheet.getAttribute("name"),sheetNames:sheets.map(s=>s.getAttribute("name"))};
  }
  function objects(rows, entity) {
    const known=specs[entity].keys.split(",");
    const headers=rows[0].map(v=>{const key=known.find(k=>normalize(k)===normalize(v))||aliases[normalize(v)];return key||String(v).trim();});
    assert(new Set(headers.filter(Boolean)).size===headers.filter(Boolean).length,"Hay encabezados repetidos después de normalizarlos.");
    return rows.slice(1).map((values,index)=>{const obj={};headers.forEach((key,i)=>{if(key)obj[key]=typeof values[i]==="string"?values[i].trim():values[i]??"";});obj.__line=index+2;return obj;});
  }
  function projectXML(text) {
    const doc=parseXML(text),rows=[];assert(descendants(doc,"Project").length||doc.documentElement.localName==="Project","No es un XML de Microsoft Project (MSPDI).");
    for(const t of descendants(doc,"Task")) {
      if(textOf(t,"Summary")==="1"||textOf(t,"Milestone")==="1"||textOf(t,"UID")==="0")continue;
      rows.push({code:textOf(t,"WBS"),name:textOf(t,"Name"),start:textOf(t,"Start"),end:textOf(t,"Finish"),sourceUid:textOf(t,"UID"),sourceWbs:textOf(t,"WBS"),__line:rows.length+2,__xml:true});
    }
    assert(rows.length,"XML sin tareas de detalle.");return rows;
  }
  const rowProject = (kind, r, state) => kind==="projects"?r.id:kind==="deliveries"?(state.alloc.find(a=>a.id===r.a)?.p||""):r.p;
  function visible(kind) {
    const data=kind==="schedule"?db.parts:db[kind]||[];
    return data.filter(r=>{
      if(kind==="items")return true;
      const p=rowProject(kind,r,db);if(p && !allowed(p))return false;
      if(role()==="Coordinador"&&["expenses","cashTransfers","cashReturns"].includes(kind))return (r.user||r.by)===me.id;
      if(kind==="invoices"&&!manager())return role()==="Logístico"?r.kind==="move":r.by===me.id;
      return true;
    }).map(r=>{
      const out={};for(const k of specs[kind].keys.split(","))if(r[k]!==undefined)out[k]=r[k];
      if(!manager() && kind==="parts"){delete out.price;delete out.cap;}
      if(out.storagePath)delete out.data;
      return out;
    });
  }
  function userId(v,state,mapping) {
    const id=mapping?.[v]||v;
    const user=state.users.find(u=>u.active&&(u.id===id||u.email?.toLowerCase()===String(id).toLowerCase()));assert(user,`Usuario no disponible: ${v}. Crea/activa la cuenta y usa su correo o ID.`);return user.id;
  }
  function projectId(v,state,defaultP) {
    const value=String(v||defaultP||"");const found=state.projects.filter(p=>p.id===value||p.name===value);assert(found.length===1,`Proyecto no encontrado o ambiguo: ${value||"sin seleccionar"}.`);return found[0].id;
  }
  function partId(v,p,state,optional=false) {
    if(!v&&optional)return "";
    const found=state.parts.filter(b=>b.p===p&&(b.id===v||b.code===String(v)));assert(found.length===1,`Partida no encontrada en la obra: ${v||"sin código"}.`);return found[0].id;
  }
  function itemId(v,state,optional=false) {
    if(!v&&optional)return "";
    const found=state.items.filter(i=>i.id===v||normalize(i.name)===normalize(v));assert(found.length===1,`Recurso no encontrado o ambiguo: ${v}.`);return found[0].id;
  }
  function validateRow(entity,input,state,opts) {
    assert(permitted(entity,true),"El perfil no permite importar este conjunto.");
    const spec=specs[entity],r={};
    for(const k of spec.keys.split(","))if(input[k]!==undefined&&input[k]!==null&&input[k]!=="")r[k]=input[k];
    for(const k of spec.required.split(","))assert(r[k]!==undefined&&String(r[k]).trim()!=="",`Falta «${k}».`);
    for(const k of Object.keys(r))if(typeof r[k]==="string")assert(r[k].length<=(k==="data"?28000000:10000),`«${k}» supera el tamaño permitido.`);
    if(entity==="projects"){
      if(r.budgetSummary){if(typeof r.budgetSummary==="string")r.budgetSummary=JSON.parse(r.budgetSummary);r.budgetSummary=validateBudgetSummary(r.budgetSummary);}
      r.owner=userId(r.owner,state,opts.userMap);assert(state.users.find(u=>u.id===r.owner)?.role==="Coordinador","El responsable del proyecto debe ser Coordinador.");
      r.storekeeper=r.storekeeper?userId(r.storekeeper,state,opts.userMap):"";if(r.storekeeper)assert(state.users.find(u=>u.id===r.storekeeper)?.role==="Logístico","El encargado de almacén debe tener perfil Logístico.");
      assert(["Planificado","En ejecución","Finalizado"].includes(r.status),"Estado de proyecto no reconocido.");
    } else if(entity!=="items"&&entity!=="deliveries")r.p=projectId(r.p,state,opts.p);
    if(r.p)assert(manager()||state.projects.some(p=>p.id===r.p&&(p.owner===me.id||p.storekeeper===me.id)),"Proyecto fuera de tu perfil.");
    if(entity==="schedule"){
      let matches=state.parts.filter(b=>b.p===r.p && b.code===String(r.code));
      if(input.__xml && r.name)matches=matches.filter(b=>normalize(b.name)===normalize(r.name));
      if(matches.length!==1 && r.name)matches=state.parts.filter(b=>b.p===r.p && normalize(b.name)===normalize(r.name));
      assert(matches.length===1,`No se puede asociar «${r.code||r.name}»: usa el código de partida correcto. Los nombres repetidos necesitan código.`);
      const b=matches[0];r.id=b.id;r.code=b.code;r.name=b.name;
    }
    if(["parts","items"].includes(entity))r.name=String(r.name).trim();
    if(entity==="parts"){r.code=String(r.code).trim();r.q=number(r.q,"Metrado",0,true);r.price=number(r.price,"Precio");if(r.cap!=null)r.cap=number(r.cap,"Costo objetivo");}
    if(r.b!==undefined||["daily","alloc","requests"].includes(entity))r.b=partId(r.b,r.p,state,["expenses","moves"].includes(entity));
    if(r.i!==undefined||["moves","alloc","requests"].includes(entity))r.i=itemId(r.i,state,entity==="docs");
    for(const k of ["start","end","d","need","actual","decision"])if(r[k])r[k]=dateValue(r[k]);
    if(["parts","schedule","projects"].includes(entity)){
      assert(!!r.start===!!r.end,"Completa ambas fechas o deja ambas vacías.");if(r.start)assert(r.start<=r.end,"El fin debe ser igual o posterior al inicio.");
      if(r.p&&r.start){const p=state.projects.find(x=>x.id===r.p);assert(r.start>=p.start&&r.end<=p.end,"El cronograma está fuera del plazo de la obra.");}
    }
    if(["daily","moves","alloc","requests","deliveries"].includes(entity))r.q=number(r.q,"Cantidad",0,true);
    if(["expenses","receipts","cashTransfers","cashReturns"].includes(entity)){const amount=number(r.amount,"Importe",0,true);assert(Math.abs(amount*100-Math.round(amount*100))<1e-6,"El importe debe tener como máximo dos decimales.");r.amount=Math.round(amount*100)/100;}
    if(["daily","expenses","moves","alloc","requests","receipts","cashTransfers","cashReturns","invoices"].includes(entity)){
      r.by=r.by?userId(r.by,state,opts.userMap):me.id;
      if(!manager())assert(r.by===me.id,"Solo puedes importar registros de tu autoría.");
    }
    if(["cashTransfers","cashReturns"].includes(entity)){r.user=userId(r.user,state,opts.userMap);assert(state.users.find(u=>u.id===r.user)?.role==="Coordinador","La caja corresponde a un coordinador.");assert(state.projects.find(p=>p.id===r.p)?.owner===r.user,"El coordinador no está asignado a esta obra.");if(!manager())assert(r.user===me.id,"Solo puedes devolver tu propia caja.");}
    if(entity==="expenses"){
      assert(["Materiales","Personal","Equipos y maquinaria","Impuestos","Pólizas y seguros","Otros"].includes(r.cat),"Categoría de gasto no reconocida.");r.paymentSource=r.paymentSource||(manager()?"Empresa":"Caja");assert(["Caja","Empresa"].includes(r.paymentSource),"Fuente de pago: Caja o Empresa.");
      if(!manager())assert(r.paymentSource==="Caja","El coordinador registra gastos de su caja.");
    }
    if(entity==="daily"){assert(r.d<=today(),"No se pueden importar avances con fecha futura.");assert(r.d>=state.projects.find(p=>p.id===r.p).start,"Avance anterior al inicio de la obra.");}
    if(["expenses","cashTransfers","cashReturns","receipts","moves"].includes(entity))assert(r.d<=today(),"La operación no puede tener fecha futura.");
    if(entity==="items"){assert(["Material","Equipo","Herramienta","Producto"].includes(r.type),"Tipo de recurso no reconocido.");r.min=r.min==null?0:number(r.min,"Stock mínimo");}
    if(entity==="moves"){
      assert(["Ingreso","Salida"].includes(r.kind),"Movimiento debe ser Ingreso o Salida.");r.cost=r.cost==null?0:number(r.cost,"Costo unitario");
      if(r.kind==="Salida")r.cost=0;
      const item=state.items.find(i=>i.id===r.i);r.type=item.type;r.group=item.group;
    }
    if(entity==="requests"){
      r.d=r.d||today();r.status=r.status||"Pendiente";
      assert(["Normal","Alta","Urgente"].includes(r.priority),"Prioridad no reconocida.");assert(["Pendiente","Comprado","Rechazado"].includes(r.status),"Estado de requerimiento no reconocido.");
      if(!manager())assert(r.status==="Pendiente"&&!r.move&&!r.manager,"Los requerimientos operativos se importan pendientes de atención.");
      if(r.manager)r.manager=userId(r.manager,state,opts.userMap);
    }
    if(entity==="deliveries"){
      const a=state.alloc.find(a=>a.id===r.a);assert(a,"Asignación de recursos no encontrada.");assert(manager()||allowed(a.p),"Entrega fuera de tu obra.");assert(["Pendiente","Completada"].includes(r.status),"Estado de entrega no reconocido.");
    }
    if(entity==="invoices"){
      assert(["move","expense","income"].includes(r.kind),"Clase de sustento desconocida.");assert(manager()||r.kind==="move"||r.by===me.id,"No puedes importar ese sustento.");
      const target={move:"moves",expense:"expenses",income:"receipts"}[r.kind];const linked=state[target].find(x=>x.id===r.ref);assert(linked&&linked.p===r.p,"La factura no coincide con una operación de la obra.");
    }
    if(entity==="docs"&&r.e){const delivery=state.deliveries.find(d=>d.id===r.e),allocation=delivery&&state.alloc.find(a=>a.id===delivery.a);assert(allocation&&allocation.p===r.p,"El documento no coincide con una entrega de la obra.");}
    if(["docs","invoices"].includes(entity)){
      if(r.by)r.by=userId(r.by,state,opts.userMap);
      if(r.url)assert(/^https:\/\//i.test(r.url),"Los enlaces de documentos deben usar HTTPS.");
      if(r.data&&!r.storagePath)assert(/^data:(image\/(jpeg|png|webp)|application\/pdf);base64,[A-Za-z0-9+/=\r\n]+$/.test(r.data),"Adjunto no permitido: usa PDF, JPG, PNG o WebP.");
      assert(r.url||r.data||r.storagePath,"El documento necesita un archivo o enlace.");
    }
    if(r.id)assert(/^[A-Za-z0-9_.:-]{1,150}$/.test(r.id),"Identificador no válido.");
    if(r.storagePath)delete r.data;
    return r;
  }
  function keyFor(entity,r) {
    if(entity==="parts"||entity==="schedule")return `${r.p}|${String(r.code).trim().toLowerCase()}`;
    if(entity==="daily")return `${r.p}|${r.b}|${r.d}`;
    if(entity==="items")return normalize(r.name);
    return r.id||"";
  }
  function totalsValidate(state) {
    const cents = value => Math.round(Number(value) * 100);
    for(const b of state.parts){
      const q=state.daily.filter(r=>r.b===b.id).reduce((a,r)=>a+Number(r.q),0);
      assert(q<=Number(b.q)+1e-7,`El avance acumulado supera el metrado de ${b.code}.`);
      const p=state.projects.find(p=>p.id===b.p);assert(p,`La partida ${b.code} no tiene proyecto.`);
      if(b.start)assert(b.start>=p.start&&b.end<=p.end,`La partida ${b.code} queda fuera del plazo de la obra.`);
    }
    for(const a of state.alloc){
      const entries=state.deliveries.filter(d=>d.a===a.id),delivered=entries.reduce((n,d)=>n+Number(d.q),0);
      assert(delivered<=Number(a.q)+1e-7,`Las entregas exceden la asignación ${a.id}.`);
    }
    for(const delivery of state.deliveries){
      const a=state.alloc.find(a=>a.id===delivery.a);assert(a,`Entrega sin asignación: ${delivery.id}.`);
      const actual=state.moves.filter(m=>m.delivery===delivery.id&&m.kind==="Salida"&&m.p===a.p&&m.i===a.i).reduce((n,m)=>n+m.q,0);
      if(delivery.status==="Completada")assert(Math.abs(actual-delivery.q)<1e-7,`La entrega ${delivery.id} necesita su salida de almacén por la misma cantidad.`);
    }
    for(const expense of state.expenses){
      const linked=state.moves.filter(m=>m.expenseId===expense.id);
      if(linked.length){assert(expense.paymentSource==="Caja",`La compra ${expense.id} debe proceder de Caja.`);assert(linked.every(m=>m.p===expense.p&&m.kind==="Ingreso"),"La compra y recepción deben pertenecer a la misma obra.");assert(linked.reduce((n,m)=>n+cents(m.q*m.cost),0)<=cents(expense.amount),`Las recepciones superan el gasto ${expense.id}.`);}
    }
    for(const move of state.moves)if(move.expenseId)assert(state.expenses.some(e=>e.id===move.expenseId),`Gasto vinculado no encontrado: ${move.expenseId}.`);
    for(const p of state.projects){
      const cashEvents=[...state.cashTransfers.filter(x=>x.p===p.id).map(x=>({d:x.d,user:x.user,amount:cents(x.amount)})),...state.expenses.filter(x=>x.p===p.id&&x.paymentSource==="Caja").map(x=>({d:x.d,user:x.by,amount:-cents(x.amount)})),...state.cashReturns.filter(x=>x.p===p.id).map(x=>({d:x.d,user:x.user,amount:-cents(x.amount)}))];
      const users=new Set(cashEvents.map(x=>x.user));
      for(const user of users){
        let balance=0;const byDate=new Map();for(const e of cashEvents.filter(x=>x.user===user))byDate.set(e.d,(byDate.get(e.d)||0)+e.amount);
        for(const d of [...byDate.keys()].sort()){balance+=byDate.get(d);assert(balance>=0,`Caja insuficiente al ${d} para ${state.users.find(u=>u.id===user)?.name||user} en ${p.name}.`);}
      }
      for(const i of state.items){
        const moves=state.moves.filter(m=>m.p===p.id&&m.i===i.id),stock=moves.reduce((a,m)=>a+(m.kind==="Ingreso"?m.q:-m.q),0);
        let balance=0;const dates=new Map();for(const m of moves)dates.set(m.d,(dates.get(m.d)||0)+(m.kind==="Ingreso"?m.q:-m.q));
        for(const d of [...dates.keys()].sort()){balance+=dates.get(d);assert(balance>=-1e-7,`Stock negativo de ${i.name} al ${d} en ${p.name}.`);}
        const reserved=state.alloc.filter(a=>a.p===p.id&&a.i===i.id).reduce((n,a)=>n+a.q-state.deliveries.filter(d=>d.a===a.id&&d.status==="Completada").reduce((n,d)=>n+d.q,0),0);
        assert(stock-reserved>=-1e-7,`Las reservas exceden las existencias de ${i.name} en ${p.name}.`);
      }
    }
  }
  function validateBudgetSummary(raw) {
    assert(raw&&typeof raw==="object"&&!Array.isArray(raw),"Resumen contractual no válido.");
    const out={};for(const key of ["directo","generales","utilidad","subtotal","igv","total"])out[key]=number(raw[key],"Resumen: "+key);
    assert(Math.abs(out.directo+out.generales+out.utilidad-out.subtotal)<0.02,"El subtotal contractual no cuadra.");
    assert(Math.abs(out.subtotal+out.igv-out.total)<0.02,"El total contractual no cuadra.");return out;
  }
  function previewValues(kind,r){
    if(kind==="parts")return `${r.q} ${r.unit} · S/ ${r.price} · ${r.name}${r.start?" · "+r.start+" → "+r.end:" · sin programación"}`;
    if(kind==="schedule")return `${r.start} → ${r.end} · ${r.name}`;
    if(r.amount!==undefined)return `S/ ${r.amount.toFixed(2)} · ${r.d} · ${r.paymentSource||""} · ${r.detail||r.note||""}`;
    if(r.q!==undefined)return `${r.q} · ${r.d||r.need||""} · ${r.kind||r.status||""} · ${r.note||""}`;
    return [r.name,r.num,r.start,r.end,r.d,r.status].filter(Boolean).join(" · ");
  }
  function plan(entity, rows, options = {}) {
    const state=clone(db), errors=[],changes=[];for(const kind of sequence)if(!Array.isArray(state[kind]))state[kind]=[];
    const apply=(kind,records)=>{
      const seen=new Set();
      records.forEach((input,index)=>{try{
        const row=validateRow(kind,input,state,options),target=kind==="schedule"?"parts":kind,key=keyFor(kind,row);
        const duplicate=key||row.id;assert(!duplicate||!seen.has(duplicate),"Registro repetido dentro del archivo.");if(duplicate)seen.add(duplicate);
        let current=row.id?state[target].find(x=>x.id===row.id):null;
        const natural=key?state[target].find(x=>keyFor(kind,x)===key):null;
        assert(!current||!natural||current.id===natural.id,"El ID y el código corresponden a registros diferentes.");current=current||natural;
        if(current){
          assert(options.mode==="update"||kind==="schedule",`Ya existe ${key||row.id}. Elige «Actualizar por ID/código».`);
          if(!manager()&&current.by)assert(current.by===me.id,"No puedes modificar registros de otro usuario.");
          if(row.p)assert(current.p===row.p,"No se puede trasladar un registro existente a otra obra.");
          if(kind==="parts")assert(row.q>=(state.daily.filter(d=>d.b===current.id).reduce((a,d)=>a+d.q,0)),"El nuevo metrado es menor que lo ejecutado.");
          Object.assign(current,row,{id:current.id});changes.push({kind,action:"Actualizar",id:current.id,label:row.code||row.name||row.detail||row.note||row.id,details:previewValues(kind,row)});
        } else {
          assert(kind!=="schedule","La programación necesita una partida existente.");row.id=row.id||uid();state[target].push(row);changes.push({kind,action:"Crear",id:row.id,label:row.code||row.name||row.detail||row.note||row.id,details:previewValues(kind,row)});
        }
      }catch(err){errors.push({line:input?.__line||index+2,entity:kind,message:err.message});}});
    };
    if(entity==="backup"){
      assert(manager(),"Solo gerencia puede restaurar respaldos.");
      const map={};for(const old of rows.users||[]){const current=state.users.find(u=>u.email?.toLowerCase()===String(old.email).toLowerCase());if(current)map[old.id]=current.id;}
      options={...options,userMap:map};for(const kind of sequence)if(rows.tables[kind])apply(kind,rows.tables[kind]);
    }else apply(entity,rows);
    if(!errors.length)try{
      if(options.budgetSummary){
        assert(manager()&&entity==="parts","Solo gerencia importa el resumen contractual con las partidas.");
        const p=projectId(options.p,state,"");assert(rows.every(r=>!r.p||projectId(r.p,state,p)===p),"El resumen contractual requiere una sola obra de destino.");
        const summary=validateBudgetSummary(options.budgetSummary);
        const direct=rows.reduce((n,r)=>{const amount=number(r.q,"Metrado")*number(r.price,"Precio");return n+Math.round((amount+Number.EPSILON*Math.abs(amount))*100);},0)/100;
        assert(Math.abs(direct-summary.directo)<0.011,"El costo directo de las partidas importadas no coincide con el resumen contractual.");
        Object.assign(state.projects.find(x=>x.id===p),{budgetSummary:summary,budgetSource:String(options.budgetSource||"")});
      }
      totalsValidate(state);
    }catch(err){errors.push({line:"Conjunto",entity,message:err.message});}
    return {next:state,errors,changes};
  }
  function csvCell(value) {
    let s=typeof value==="object"&&value!==null?JSON.stringify(value):String(value??"");if(/^[=+@\t\r]/.test(s)||(/^\s*-/.test(s)&&typeof value!=="number"))s="'"+s;
    return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;
  }
  function csvText(rows,keys) {return "\uFEFF"+[keys,...rows.map(r=>keys.map(k=>r[k]??""))].map(row=>row.map(csvCell).join(",")).join("\r\n");}
  function download(name,content,type="text/plain;charset=utf-8") {const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);}
  function backup() {
    assert(manager(),"Solo gerencia exporta el respaldo completo.");
    const tables={};for(const kind of sequence)tables[kind]=visible(kind);
    return {format:"estiba.backup.v2",version:2,exportedAt:new Date().toISOString(),users:db.users.map(({id,name,email,role,active})=>({id,name,email,role,active})),tables,audit:clone(db.audit||[]),notice:"No contiene contraseñas, claves de Supabase ni sesiones. Los archivos de Storage se respaldan por separado; se conservan sus rutas."};
  }
  function screen() {
    const choices=Object.keys(specs).filter(k=>permitted(k));
    const options=choices.map(k=>`<option value="${k}">${h(specs[k].label)}</option>`).join("");
    const projectOptions=projects().map(p=>`<option value="${h(p.id)}">${h(p.name)}</option>`).join("");
    let html=head("Importar y exportar datos")+'<div class="panel"><p>Importa CSV, Excel (.xlsx), respaldos JSON o cronogramas de Microsoft Project (.xml). Con el servidor local de conversión también puedes cargar presupuestos S10 en PDF y archivos MPP. Revisa el resultado antes de guardar.</p><div class="formgrid">'+
      '<label>Conjunto de datos<select id="dataEntity">'+options+(manager()?'<option value="backup">Respaldo completo JSON</option>':'')+'</select></label>'+
      '<label>Obra de destino<select id="dataProject"><option value="">Usar la obra indicada en cada fila</option>'+projectOptions+'</select></label>'+
      '<label>Registros existentes<select id="dataMode"><option value="create">Crear nuevos; bloquear duplicados</option><option value="update">Actualizar por ID/código y crear nuevos</option></select></label>'+
      '<label>Archivo<input id="dataFile" type="file" accept=".csv,.xlsx,.json,.xml,.pdf,.mpp"></label></div><div class="actions">'+button("Previsualizar importación","dataPreview","","primary")+button("Descargar plantilla CSV","dataTemplate")+'</div><p class="hint">Para MPP/PDF directo inicia iniciar.py; requiere las dependencias de conversión y Java. En un alojamiento estático usa XML/CSV/XLSX o los datos ya convertidos. Los archivos QUICHUAS ya convertidos están en la carpeta data. Fechas: AAAA-MM-DD. Usa metrado y precio separados; no importes subtotales como partidas.</p></div>';
    html+='<div class="panel"><h2>Exportar información</h2><p>Se exportan las filas visibles para tu perfil y la obra seleccionada. El respaldo completo es exclusivo de gerencia.</p><div class="actions">'+button("Exportar conjunto en Excel","dataXlsx")+button("Exportar conjunto en CSV","dataCsv")+(manager()?button("Descargar respaldo JSON","dataBackup")+button("Excel de todos los módulos","dataAllXlsx"):'')+'</div></div>';
    if(pending){
      const result=pending.result;html+='<section class="panel"><h2>Vista previa · '+h(pending.filename)+'</h2><p>'+result.changes.length+' registros preparados · '+result.errors.length+' errores. '+(pending.sheet?'Hoja: '+h(pending.sheet)+'. ':'')+'Ningún dato se ha guardado todavía.</p>';
      if(result.errors.length)html+=table(["Fila","Módulo","Error"],result.errors.slice(0,100).map(e=>[h(e.line),h(specs[e.entity]?.label||e.entity),h(e.message)]));
      html+=table(["Acción","Módulo","Referencia","Datos a guardar"],result.changes.slice(0,100).map(x=>[h(x.action),h(specs[x.kind]?.label||x.kind),h(x.label),h(x.details)]));
      if(result.changes.length>100)html+='<p class="hint">Se muestran los primeros 100 registros de '+result.changes.length+'.</p>';
      html+='<div class="actions">'+(!result.errors.length&&result.changes.length?button("Confirmar importación","dataApply","","primary"):'')+button("Descartar vista previa","dataDiscard")+'</div></section>';
    }
        if(pending?.options.budgetSummary){const totals=pending.options.budgetSummary;html+='<section class="panel"><h2>Resumen contractual que se incorporará a la obra</h2>'+table(["Concepto","Importe"],Object.entries(totals).map(([k,v])=>[h(k),money(v)]))+'<p class="hint">Estos importes son datos del presupuesto; no se registran como gastos ejecutados.</p></section>';}
    return html;
  }
  const selected = () => ({entity:document.querySelector("#dataEntity")?.value,p:document.querySelector("#dataProject")?.value||"",mode:document.querySelector("#dataMode")?.value||"create"});
  function refreshSelection(options) {render();for(const [id,key] of [["dataEntity","entity"],["dataProject","p"],["dataMode","mode"]]){const node=document.getElementById(id);if(node)node.value=options[key]||"";}}
  async function action(cmd) {
    if(!cmd.startsWith("data"))return false;
    const options=selected(),{entity,p}=options;
    if(cmd==="dataDiscard"){pending=null;refreshSelection(options);return true;}
    if(cmd==="dataBackup"){download("DAHEMI_respaldo_"+today()+".json",JSON.stringify(backup(),null,2),"application/json");return true;}
    if(cmd==="dataAllXlsx"){
      assert(manager(),"Se requiere gerencia.");const sheets={};for(const kind of sequence){const keys=specs[kind].keys.split(",").filter(k=>!["data","budgetSummary"].includes(k));sheets[specs[kind].label.slice(0,31)]=[keys,...visible(kind).map(r=>keys.map(k=>r[k]??""))];}sheets["Resumen contractual"]=[["Proyecto","Directo","Generales","Utilidad","Subtotal","IGV","Total","Fuente"],...db.projects.filter(p=>p.budgetSummary).map(p=>[p.name,...["directo","generales","utilidad","subtotal","igv","total"].map(k=>p.budgetSummary[k]),p.budgetSource||""])];await downloadBook(sheets,"DAHEMI_todos_los_modulos.xlsx");return true;
    }
    assert(entity==="backup"||specs[entity],"Selecciona un conjunto de datos.");
    if(cmd==="dataTemplate"){
      assert(entity!=="backup","El respaldo JSON se genera con Descargar respaldo JSON.");assert(permitted(entity,true),"Tu perfil solo puede consultar este conjunto.");download("plantilla_"+entity+".csv",csvText([],specs[entity].keys.split(",")),"text/csv;charset=utf-8");return true;
    }
    if(cmd==="dataCsv"||cmd==="dataXlsx"){
      assert(entity!=="backup","Usa Descargar respaldo JSON.");assert(permitted(entity),"Conjunto no permitido.");let rows=visible(entity);if(p)rows=rows.filter(r=>!r.p||r.p===p);
      const keys=specs[entity].keys.split(",").filter(k=>!["data","budgetSummary"].includes(k));
      if(cmd==="dataCsv")download("DAHEMI_"+entity+"_"+today()+".csv",csvText(rows,keys),"text/csv;charset=utf-8");
      else await downloadBook({[specs[entity].label]:[keys,...rows.map(r=>keys.map(k=>r[k]??""))]},"DAHEMI_"+entity+".xlsx");return true;
    }
    if(cmd==="dataPreview"){
      pending=null;
      assert(permitted(entity,true),"Tu perfil no permite importar este conjunto.");const file=document.querySelector("#dataFile")?.files[0];assert(file,"Selecciona un archivo.");assert(file.size<=(file.name.toLowerCase().endsWith(".json")?100:20)*1024*1024,"Máximo 20 MB (100 MB para un respaldo JSON).");let rows,sheet="";const ext=file.name.toLowerCase().split(".").pop();
      if(ext==="xlsx"){assert(entity!=="backup","El respaldo completo debe ser JSON.");const book=await readXLSX(file,entity);rows=objects(book.rows,entity);sheet=book.sheet;
        if(entity==="parts"&&book.sheetNames.some(n=>normalize(n)===normalize("Resumen presupuesto"))){const summary=await readXLSX(file,"budgetSummary");options.budgetSummary=Object.fromEntries(summary.rows.slice(1).map(r=>[r[0],r[1]]));options.budgetSource=file.name;}
      }
      else if(ext==="csv"){assert(entity!=="backup","El respaldo completo debe ser JSON.");rows=objects(parseCSV(await file.text()),entity);}
      else if(ext==="xml"){assert(entity==="schedule","Selecciona Cronograma para importar XML de Project.");rows=projectXML(await file.text());}
      else if(ext==="mpp"||ext==="pdf"){
        assert((ext==="mpp"&&entity==="schedule")||(ext==="pdf"&&entity==="parts"),"Selecciona Cronograma para MPP o Partidas y presupuesto para PDF.");
        assert(location.protocol!=="file:","Para convertir MPP/PDF abre el sistema con iniciar.py. También puedes usar los CSV/XLSX/XML de la carpeta data.");
        const response=await fetch("/api/convert",{method:"POST",headers:{"Content-Type":"application/octet-stream","X-Estiba-Convert":"1","X-Estiba-Format":ext},body:file});
        if(!response.ok){let message="";try{message=(await response.json()).error||"";}catch(_){}throw Error(message||"Este alojamiento no tiene conversor MPP/PDF. Inicia iniciar.py o usa XML/CSV/XLSX.");}
        const result=await response.json();rows=ext==="mpp"?result.tasks.map(t=>({...t,__xml:true})):result.parts;sheet=result.note||"Conversión local";if(ext==="pdf"&&result.source?.totals){options.budgetSummary=result.source.totals;options.budgetSource=file.name;}
      }
      else if(ext==="json"){
        const obj=JSON.parse(await file.text());if(entity==="parts"&&obj.source?.totals){options.budgetSummary=obj.source.totals;options.budgetSource=obj.source.source||file.name;}
        if(entity==="backup"){
          assert(obj.format==="estiba.backup.v2"&&obj.tables&&Array.isArray(obj.users),"Respaldo JSON no compatible. Usa un respaldo exportado por esta versión.");
          for(const kind of sequence){assert(!obj.tables[kind]||Array.isArray(obj.tables[kind]),"Tabla no válida: "+kind);assert((obj.tables[kind]?.length||0)<=10000,"Máximo 10 000 filas por tabla.");}rows=obj;
        }else rows=Array.isArray(obj)?obj:obj[entity]||obj.tables?.[entity]||(entity==="schedule"?obj.tasks?.filter(t=>!t.summary&&!t.milestone).map(t=>({...t,__xml:true})):undefined);
      }else throw Error("Formato no compatible. Convierte MPP a XML; utiliza CSV, XLSX o JSON para los datos.");
      assert(entity==="backup"||Array.isArray(rows),"No se encontraron filas para ese conjunto.");assert(entity==="backup"||rows.length<=10000,"Máximo 10 000 filas por importación.");
      const result=plan(entity,rows,options);pending={rows:clone(rows),options,entity,result,filename:file.name,sheet};refreshSelection(options);return true;
    }
    if(cmd==="dataApply"){
      assert(pending&&!pending.result.errors.length,"Primero prepara una vista previa sin errores.");const batch=pending;
      popup("Confirmar importación",'<p class="wide">Archivo: '+h(batch.filename)+'<br>Registros: '+batch.result.changes.length+'<br>Se validará nuevamente el saldo, las existencias y los permisos antes de guardar.</p>',()=>{
        const result=plan(batch.entity,batch.rows,batch.options);assert(!result.errors.length,result.errors.map(e=>`Fila ${e.line}: ${e.message}`).slice(0,10).join("\n"));db=result.next;pending=null;return "Importación · "+batch.filename+" · "+result.changes.length+" registros";
      });return true;
    }
    return false;
  }
  return {screen,action,parseCSV,readXLSX,objects,projectXML,plan,number,dateValue,csvText,backup,specs,normalize};
})();
function importExportScreen(){return Transfer.screen();}
async function transferAction(cmd,id){return Transfer.action(cmd,id);}
