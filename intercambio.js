"use strict";
/* Intercambio de datos: no cambia la base hasta que el usuario revisa y confirma. */
const Transfer = (() => {
  const specs = {
    projects: { label: "Proyectos", keys: "id,name,site,owner,storekeeper,start,end,status,budgetSummary,budgetSource,groups", required: "name,site,owner,start,end,status" },
    parts: { label: "Partidas y presupuesto", keys: "id,p,code,name,unit,q,price,cap,start,end,sourcePage,sourcePartial,sourceUid,sourceWbs", required: "code,name,unit,q" },
    schedule: { label: "Cronograma", keys: "p,code,name,start,end,sourceUid,sourceWbs", required: "start,end" },
    daily: { label: "Avances diarios", keys: "id,p,b,d,q,note,by", required: "b,d,q,note" },
    expenses: { label: "Gastos", keys: "id,p,b,d,cat,sub,who,detail,amount,by,paymentSource,resp,docType,docNum,igv,period,payType,payroll,position,gross,deductions,contributions", required: "d,cat,sub,who,detail,amount" },
    cashTransfers: { label: "Asignaciones de caja", keys: "id,p,user,d,amount,note,by", required: "user,d,amount,note" },
    cashReturns: { label: "Devoluciones de caja", keys: "id,p,user,d,amount,note,by", required: "user,d,amount,note" },
    receipts: { label: "Cobros de clientes", keys: "id,p,d,who,detail,amount,by,incomeType,docType,docNum,igv", required: "d,who,detail,amount" },
    items: { label: "Recursos del almacén", keys: "id,name,type,group,unit,min", required: "name,type,group,unit" },
    moves: { label: "Entradas y salidas", keys: "id,p,b,i,kind,q,cost,d,who,note,by,request,delivery,type,group,expenseId,docType,docNum,igv", required: "i,kind,q,d" },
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
  // El mismo encabezado significa cosas distintas según el archivo.
  const entityAliases = {
    parts: {item:"code",items:"code",itm:"code",partida:"name",partidas:"name",descripciondelapartida:"name",descripcionpartida:"name",especificaciones:"name",und:"unit",unid:"unit",um:"unit",met:"q",metrados:"q",metradototal:"q",cant:"q",cantidadtotal:"q",total:"q",precio:"price",precios:"price",pu:"price",punit:"price",punitario:"price",preciounit:"price",preciounitarios:"price",costounitario:"price",parcial:"sourcePartial",parcials:"sourcePartial",subtotal:"sourcePartial",importe:"sourcePartial",monto:"sourcePartial",costoobjetivo:"cap"},
    schedule: {edt:"code",wbs:"code",numerodeesquema:"code",item:"code",partida:"name",nombre:"name",nombredetarea:"name",nombredelatarea:"name",tarea:"name",actividad:"name",taskname:"name",comienzo:"start",comienzoprogramado:"start",finalizacion:"end",finish:"end",idunico:"sourceUid"},
    expenses: {responsable:"resp",usuarioresponsable:"resp",tipo:"sub",tipodegasto:"sub",tipocomprobante:"docType",comprobante:"docNum",numerocomprobante:"docNum",factura:"docNum",periodo:"period",sueldobruto:"gross",descuentos:"deductions",aportes:"contributions",cargo:"position"},
    receipts: {cliente:"who",tipodeingreso:"incomeType",tipocomprobante:"docType",comprobante:"docNum",factura:"docNum"},
    moves: {tipocomprobante:"docType",comprobante:"docNum",factura:"docNum"},
    items: {nombre:"name",descripcion:"name"}, projects: {nombre:"name",responsable:"owner",coordinador:"owner"},
  };
  const fieldLabels = {name:"Descripción",unit:"Unidad",q:"Metrado",price:"Precio",cap:"Costo objetivo",start:"Inicio",end:"Fin",code:"Código",amount:"Importe",d:"Fecha",detail:"Concepto",who:"Proveedor",note:"Nota",status:"Estado",cat:"Categoría",sub:"Tipo",min:"Stock mínimo",kind:"Movimiento",cost:"Costo unitario",docType:"Comprobante",docNum:"N.º comprobante",igv:"IGV",type:"Clase",group:"Familia",paymentSource:"Origen",site:"Ubicación"};
  const technical = new Set(["sourcePage","sourcePartial","sourceUid","sourceWbs","budgetSource"]);
  const headerKey = (v, entity) => { const n=normalize(v); return n&&(specs[entity].keys.split(",").find(k=>normalize(k)===n)||entityAliases[entity]?.[n]||aliases[n])||""; };
  let pending = null, chosen = {entity:"parts",p:"",mode:"overwrite",extend:true}, lastFile = null;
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
    if (typeof v === "number") { assert(v>20000&&v<80000,`Fecha no válida: ${v}.`); } if (typeof v === "number") return new Date(Date.UTC(1899,11,30) + Math.floor(v) * 86400000).toISOString().slice(0,10);
    let s = String(v ?? "").trim();
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) s = s.slice(0,10);
    // Project en español exporta «lun 05/01/26» o «05/01/26 08:00».
    s = s.replace(/^[a-záéíóú]{2,10}\.?\s+(?=\d)/i,"").replace(/\s+\d{1,2}:\d{2}.*$/,"").replace(/^(\d{1,2}[\/.-]\d{1,2}[\/.-])(\d{2})$/,"$120$2");
    const m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);if (m) s = `${m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}`;
    assert(isDate(s), `Fecha no válida: ${s}. Usa AAAA-MM-DD o DD/MM/AAAA.`);return s;
  }
  function parseCSV(text) {
    text = text.replace(/^\uFEFF/, "");
    const first = text.split(/\r?\n/).slice(0,30).join(" ");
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
    assert(rows.length>1,"El archivo necesita encabezados y al menos una fila.");assert(rows.length<=30000,"El archivo tiene demasiadas filas. Divídelo en partes.");return rows;
  }
  function parseXML(text) {
    assert(!/<!DOCTYPE|<!ENTITY/i.test(text),"XML con entidades externas no admitido.");
    const doc = new DOMParser().parseFromString(text,"application/xml");assert(!doc.querySelector("parsererror"),"XML no válido.");return doc;
  }
  const descendants = (node, name) => [...node.getElementsByTagNameNS("*",name)];
  const textOf = (node,name) => descendants(node,name)[0]?.textContent || "";
  async function readXLSX(file, entity, wanted = "") {
    assert(typeof JSZip !== "undefined","No se cargó el lector de Excel.");
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    let expanded=0;for(const entry of Object.values(zip.files))expanded += entry._data?.uncompressedSize||0;
    assert(expanded<=80*1024*1024,"Excel excede 80 MB al descomprimir.");
    async function xml(path, required=true) { const f=zip.file(path);assert(f||!required,`Excel incompleto: falta ${path}.`);return f?parseXML(await f.async("string")):null; }
    const book=await xml("xl/workbook.xml"),rels=await xml("xl/_rels/workbook.xml.rels"),str=await xml("xl/sharedStrings.xml",false);
    const strings=str?descendants(str,"si").map(si=>descendants(si,"t").map(t=>t.textContent).join("")):[];
    const sheets=descendants(book,"sheet"), labels=[entity,specs[entity]?.label,entity==="parts"?"Partidas":"",entity==="schedule"?"Cronograma":"",entity==="budgetSummary"?"Resumen presupuesto":""].map(normalize);
    const sheet=sheets.find(s=>wanted&&s.getAttribute("name")===wanted)||sheets.find(s=>labels.includes(normalize(s.getAttribute("name"))))||sheets[0];assert(sheet,"Excel sin hojas.");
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
        if(index>=100)continue;
        const type=c.getAttribute("t"),v=textOf(c,"v");
        assert(!descendants(c,"f").length || v!=="" || type==="str" || type==="s","Excel tiene fórmulas sin resultado. Abre, recalcula y guarda el libro.");
        cells[index]=type==="s"?(strings[Number(v)]??""):type==="inlineStr"?descendants(c,"t").map(t=>t.textContent).join(""):type==="e"?"":type==="b"?(v==="1"?"true":"false"):(v!==""&&(!type||type==="n")?Number(v):v);
      }
      if(cells.some(v=>v!==""&&v!=null)){cells.line=Number(row.getAttribute("r"))||rows.length+1;rows.push(cells);}
      assert(rows.length<=30000,"La hoja tiene demasiadas filas. Divídela en partes.");
    }
    assert(rows.length>1||entity==="parts","La hoja seleccionada está vacía.");
    if(rows.length&&["1","true"].includes(descendants(book,"workbookPr")[0]?.getAttribute("date1904"))){
      const dateColumns=rows[0].map((head,i)=>["start","end","d","need","actual","decision"].includes(aliases[normalize(head)]||String(head))?i:-1).filter(i=>i>=0);
      for(const row of rows.slice(1))for(const i of dateColumns)if(typeof row[i]==="number")row[i]+=1462;
    }
    return {rows,sheet:sheet.getAttribute("name"),sheetNames:sheets.map(s=>s.getAttribute("name"))};
  }
  function objects(rows, entity) {
    // Los reportes traen títulos antes de la tabla: se busca la fila de encabezados.
    const need=specs[entity].required.split(","),score=row=>new Set([...row].map(v=>headerKey(v,entity)).filter(k=>k)).size;
    let at=0,best=score(rows[0]);
    for(let i=1;i<Math.min(rows.length,40);i++){const s=score(rows[i]);if(s>best&&s>=Math.min(2,need.length)){best=s;at=i;}}
    rows=rows.slice(at);
    const headers=[...rows[0]].map(v=>headerKey(v,entity)||String(v??"").trim());
    assert(new Set(headers.filter(Boolean)).size===headers.filter(Boolean).length,"Hay encabezados repetidos después de normalizarlos.");
    return rows.slice(1).map((values,index)=>{const obj={};headers.forEach((key,i)=>{if(key)obj[key]=typeof values[i]==="string"?values[i].trim():values[i]??"";});obj.__line=values.line||at+index+2;return obj;});
  }
  /* Presupuesto o planilla de metrados con títulos: 01, 01.01, 01.01.01…
     Título: tiene código y descripción, sin unidad. Partida: además tiene unidad y metrado.
     Las filas sin código (medidas, observaciones, pies de página) se usan solo para sumar
     el metrado cuando la partida no lo trae en su propia fila. */
  const isCode = v => /^\d{1,3}(\.\d{1,3})*\.?$/.test(v);
  function codeValue(v) {
    if(typeof v==="number"){if(!(v>0)||v>=1000)return "";const [a,b]=String(v).split(".");return a.padStart(2,"0")+(b?"."+(b.length%2?b+"0":b).match(/../g).join("."):"");}
    const s=String(v??"").trim();return isCode(s)?s.replace(/\.$/,""):"";
  }
  function budgetSheet(rows) {
    let head=null;
    for(let i=0;i<Math.min(rows.length,60)&&!head;i++){
      const labels=[...rows[i]].map(normalize),map=[...rows[i]].map(v=>headerKey(v,"parts")),next=rows[i+1]?[...rows[i+1]]:[];
      if(!map.includes("code")||!map.includes("name"))continue;
      let skip=1;const codeAt=map.indexOf("code");
      // Encabezado en dos filas (celdas combinadas): manda el de abajo cuando se reconoce.
      if((next[codeAt]===undefined||next[codeAt]==="")&&next.some(v=>headerKey(v,"parts"))&&!next.some(v=>typeof v==="number")){
        next.forEach((v,c)=>{const k=headerKey(v,"parts");if(k){map[c]=k;labels[c]=normalize(v);}});skip=2;
      }
      // Entre varias columnas posibles de metrado: «Metrado», luego «Total» y por último «Cantidad».
      // Si hay precios, «Total» es dinero.
      const priced=map.includes("price"),rank=c=>/metrado|^q$/.test(labels[c])?3:/total/.test(labels[c])?2:1,cols={};
      map.forEach((k,c)=>{
        if(k==="q"&&priced&&labels[c]==="total")k="sourcePartial";
        if(k&&(cols[k]===undefined||k==="q"&&rank(c)>rank(cols.q)))cols[k]=c;
      });
      if(cols.q!==undefined||cols.unit!==undefined)head={i,skip,cols};
    }
    assert(head,"No se encontró la tabla del presupuesto. La hoja necesita columnas de ítem, descripción, unidad y metrado.");
    const out=[],groups={},skipped=[],num=v=>{if(v===undefined||v===null||v==="")return null;try{return number(v,"",-1e15);}catch(_){return null;}};
    let last=null;
    rows.slice(head.i+head.skip).forEach((cells,n)=>{
      const cell=k=>head.cols[k]===undefined?undefined:typeof cells[head.cols[k]]==="string"?cells[head.cols[k]].trim():cells[head.cols[k]];
      const line=cells.line||head.i+head.skip+n+1,raw=cell("code");let code=codeValue(raw);
      if(!code&&raw&&cell("unit")&&(cell("q")||cell("q")===0))code=String(raw).trim();
      if(!code){if(last&&!last.own){last.extra+=num(cell("sourcePartial"))??num(cell("q"))??0;}return;}
      const name=String(cell("name")??"").replace(/\s+/g," "),unit=String(cell("unit")??"").trim();
      if(!name){skipped.push({line,label:code,message:"No tiene descripción."});last=null;return;}
      if(!unit){groups[code]=name;last=null;return;}
      const q=num(cell("q")),row={__line:line};
      for(const k of Object.keys(head.cols))if(specs.parts.keys.split(",").includes(k)&&cell(k)!==undefined)row[k]=cell(k);
      Object.assign(row,{code,name,unit,q});last={row,own:q!==null&&q>0,extra:0};out.push(last);
    });
    const parts=[];
    for(const x of out){
      if(!x.own&&x.extra>0)x.row.q=x.extra;
      if(!(x.row.q>0)){skipped.push({line:x.row.__line,label:x.row.code+" "+x.row.name,message:"Tiene unidad pero no metrado, o su metrado es cero."});continue;}
      x.row.q=Math.round(x.row.q*10000)/10000;if(typeof x.row.price==="number")x.row.price=Math.round(x.row.price*10000)/10000;
      parts.push(x.row);
    }
    assert(parts.length,"La hoja tiene títulos pero ninguna partida con unidad y metrado.");
    return {parts,groups,skipped};
  }
  /* Une cada tarea de Project con su partida: código y nombre; nombre único; mismo nombre
     bajo los mismos títulos; y por último mismo nombre en el mismo orden. */
  function matchSchedule(rows, p, state) {
    const parts=state.parts.filter(b=>b.p===p).sort(byCode),groups=state.projects.find(x=>x.id===p)?.groups||{};
    const codeOf=new Map(parts.map(b=>[b.code,b])),names=new Map();
    for(const b of parts){const k=normalize(b.name);if(!names.has(k))names.set(k,[]);names.get(k).push(b);}
    const trail=b=>{const t=[];for(let c=b.code;c.includes(".");){c=c.slice(0,c.lastIndexOf("."));t.push(normalize(groups[c]||""));}return t.filter(Boolean);};
    const pathOf=new Map(parts.map(b=>[b.id,trail(b)])),used=new Set(),result=new Map(),wait=new Map();
    rows.forEach((r,i)=>{
      const own=String(r.name||"").match(/^(\d{2}(?:\.\d{2})+)\s+(.+)$/),key=normalize(own?own[2]:r.name),same=names.get(key)||[];
      const code=codeValue(r.code)||String(r.code||"");
      let hit=own&&codeOf.get(own[1]);
      if(!hit){const byC=codeOf.get(code);if(byC&&(!r.name||normalize(byC.name)===key||!r.__xml&&!same.length&&!r.name))hit=byC;}
      if(!hit&&same.length===1)hit=same[0];
      if(!hit&&same.length>1&&r.path?.length){const mine=new Set(r.path.map(normalize)),scored=same.map(b=>[pathOf.get(b.id).filter(t=>mine.has(t)).length,b]).sort((a,b)=>b[0]-a[0]);if(scored[0][0]>0&&scored[0][0]>scored[1][0])hit=scored[0][1];}
      if(hit){result.set(i,{part:hit});used.add(hit.id);}
      else if(same.length>1){if(!wait.has(key))wait.set(key,[]);wait.get(key).push(i);}
    });
    for(const [key,list] of wait){const free=names.get(key).filter(b=>!used.has(b.id));if(free.length===list.length)list.forEach((i,n)=>result.set(i,{part:free[n],order:true}));}
    return {result,repeated:new Set([...wait.values()].flat().filter(i=>!result.has(i)))};
  }
  async function readText(file) {
    const bytes=await file.arrayBuffer();
    // Excel en español guarda CSV en Windows-1252; se detecta para no perder tildes.
    try{return new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch(_){return new TextDecoder("windows-1252").decode(bytes);}
  }
  function projectXML(text) {
    const doc=parseXML(text),rows=[];assert(descendants(doc,"Project").length||doc.documentElement.localName==="Project","No es un XML de Microsoft Project (MSPDI).");
    const path=[];
    for(const t of descendants(doc,"Task")) {
      const level=Number(textOf(t,"OutlineLevel"))||0;path.length=Math.min(path.length,Math.max(0,level));path[level]=textOf(t,"Name");
      if(textOf(t,"Summary")==="1"||textOf(t,"Milestone")==="1"||textOf(t,"UID")==="0")continue;
      rows.push({code:textOf(t,"WBS"),name:textOf(t,"Name"),start:textOf(t,"Start"),end:textOf(t,"Finish"),sourceUid:textOf(t,"UID"),sourceWbs:textOf(t,"WBS"),path:path.slice(0,level).filter(Boolean),__line:rows.length+2,__xml:true});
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
      if(typeof r.groups==="string")r.groups=JSON.parse(r.groups);
      if(r.groups)assert(typeof r.groups==="object"&&Object.values(r.groups).every(v=>typeof v==="string"),"Títulos del presupuesto no válidos.");
      if(r.budgetSummary){if(typeof r.budgetSummary==="string")r.budgetSummary=JSON.parse(r.budgetSummary);r.budgetSummary=validateBudgetSummary(r.budgetSummary);}
      r.owner=userId(r.owner,state,opts.userMap);assert(state.users.find(u=>u.id===r.owner)?.role==="Coordinador","El responsable del proyecto debe ser Coordinador.");
      r.storekeeper=r.storekeeper?userId(r.storekeeper,state,opts.userMap):"";if(r.storekeeper)assert(state.users.find(u=>u.id===r.storekeeper)?.role==="Logístico","El encargado de almacén debe tener perfil Logístico.");
      assert(["Planificado","En ejecución","Finalizado"].includes(r.status),"Estado de proyecto no reconocido.");
    } else if(entity!=="items"&&entity!=="deliveries")r.p=projectId(r.p,state,opts.p);
    if(r.p)assert(manager()||state.projects.some(p=>p.id===r.p&&(p.owner===me.id||p.storekeeper===me.id)),"Proyecto fuera de tu perfil.");
    if(entity==="schedule"){
      const matches=input.__part?[input.__part]:[];assert(matches.length,"No se encontró su partida.");
      const b=matches[0];r.id=b.id;r.code=b.code;r.name=b.name;
    }
    if(["parts","items"].includes(entity))r.name=String(r.name).trim();
    if(r.igv!=null){r.igv=number(r.igv,"IGV");assert(!r.docType||docTypes.includes(r.docType),"Tipo de comprobante no reconocido.");}
    if(r.resp)r.resp=userId(r.resp,state,opts.userMap);
    for(const k of ["gross","deductions","contributions"])if(r[k]!=null)r[k]=number(r[k],k);
    if(entity==="parts"){r.code=String(r.code).trim();r.q=number(r.q,"Metrado",0,true);r.price=number(r.price,"Precio");if(r.cap!=null)r.cap=number(r.cap,"Costo objetivo");}
    if(r.b!==undefined||["daily","alloc","requests"].includes(entity))r.b=partId(r.b,r.p,state,["expenses","moves"].includes(entity));
    if(r.i!==undefined||["moves","alloc","requests"].includes(entity))r.i=itemId(r.i,state,entity==="docs");
    for(const k of ["start","end","d","need","actual","decision"])if(r[k])r[k]=dateValue(r[k]);
    if(["parts","schedule","projects"].includes(entity)){
      assert(!!r.start===!!r.end,"Completa ambas fechas o deja ambas vacías.");if(r.start)assert(r.start<=r.end,"El fin debe ser igual o posterior al inicio.");
      if(r.p&&r.start){const p=state.projects.find(x=>x.id===r.p);assert(opts.extend&&manager()||r.start>=p.start&&r.end<=p.end,"El cronograma está fuera del plazo de la obra.");}
    }
    if(["daily","moves","alloc","requests","deliveries"].includes(entity))r.q=number(r.q,"Cantidad",0,true);
    if(["expenses","receipts","cashTransfers","cashReturns"].includes(entity)){const amount=number(r.amount,"Importe",0,true);assert(Math.abs(amount*100-Math.round(amount*100))<1e-6,"El importe debe tener como máximo dos decimales.");r.amount=Math.round(amount*100)/100;}
    if(["daily","expenses","moves","alloc","requests","receipts","cashTransfers","cashReturns","invoices"].includes(entity)){
      r.by=r.by?userId(r.by,state,opts.userMap):me.id;
      if(!manager())assert(r.by===me.id,"Solo puedes importar registros de tu autoría.");
    }
    if(["cashTransfers","cashReturns"].includes(entity)){r.user=userId(r.user,state,opts.userMap);assert(state.users.find(u=>u.id===r.user)?.role==="Coordinador","La caja corresponde a un coordinador.");assert(state.projects.find(p=>p.id===r.p)?.owner===r.user,"El coordinador no está asignado a esta obra.");if(!manager())assert(r.user===me.id,"Solo puedes devolver tu propia caja.");}
    if(entity==="expenses"){
      {const found=cats.find(c=>normalize(c)===normalize(r.cat));if(found)r.cat=found;}assert(cats.includes(r.cat),"Categoría de gasto no reconocida.");r.paymentSource=r.paymentSource||(manager()?"Empresa":"Caja");assert(["Caja","Empresa"].includes(r.paymentSource),"Fuente de pago: Caja o Empresa.");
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
    if(raw.total===undefined&&raw.directo===undefined)return {generales:number(raw.generales,"Gastos generales")};
    const out={};for(const key of ["directo","generales","utilidad","subtotal","igv","total"])out[key]=number(raw[key],"Resumen: "+key);
    assert(Math.abs(out.directo+out.generales+out.utilidad-out.subtotal)<0.02,"El subtotal contractual no cuadra.");
    assert(Math.abs(out.subtotal+out.igv-out.total)<0.02,"El total contractual no cuadra.");return out;
  }
  function previewValues(kind,r){
    if(kind==="parts")return `${qty(r.q)} ${r.unit} a ${money(r.price)}${r.start?", del "+date(r.start)+" al "+date(r.end):""}`;
    if(kind==="schedule")return `${r.start} → ${r.end} · ${r.name}`;
    if(r.amount!==undefined)return `S/ ${r.amount.toFixed(2)} · ${r.d} · ${r.paymentSource||""} · ${r.detail||r.note||""}`;
    if(r.q!==undefined)return `${r.q} · ${r.d||r.need||""} · ${r.kind||r.status||""} · ${r.note||""}`;
    return [r.name,r.num,r.start,r.end,r.d,r.status].filter(Boolean).join(" · ");
  }
  const fingerprint = r => JSON.stringify([r.p,r.d,r.b||"",r.user||r.by||"",r.kind||"",r.i||"",r.q||0,r.amount||0,normalize(r.detail||r.note),normalize(r.who)]);
  const repeatable = new Set(["expenses","receipts","cashTransfers","cashReturns","moves"]);
  const shown = v => v===undefined||v===null||v===""?"vacío":isDate(String(v))?date(String(v)):typeof v==="number"?qty(v):String(v);
  function differences(before,row,kind) {
    const out=[];
    for(const k of Object.keys(row)){
      if(["id","p","__line"].includes(k)||technical.has(k)||typeof row[k]==="object"&&row[k])continue;
      const a=before[k]??"",b=row[k]??"";if(String(a)===String(b))continue;
      const label=fieldLabels[k]||specs[kind].label;
      const nameOf=(v)=>["by","user","resp","owner","storekeeper","manager"].includes(k)?name("users",v):k==="b"?name("parts",v):k==="i"?name("items",v):shown(v);
      out.push(`${fieldLabels[k]||({by:"Autor",resp:"Responsable",user:"Coordinador",b:"Partida",i:"Recurso",owner:"Coordinador",storekeeper:"Logístico"})[k]||k}: ${nameOf(a)} → ${nameOf(b)}`);
    }
    return out;
  }
  /* Prepara la importación sobre una copia. mode:
     create    = solo registros nuevos
     update    = actualiza coincidencias, crea nuevos y conserva lo demás
     overwrite = además, en presupuesto y cronograma, el archivo reemplaza a la versión
                 anterior: se retira lo que ya no viene. Una partida con avances, gastos o
                 almacén nunca se elimina. */
  function plan(entity, rows, options = {}) {
    const state=clone(db), errors=[],changes=[],warnings=[...(options.skipped||[])];for(const kind of sequence)if(!Array.isArray(state[kind]))state[kind]=[];
    const touched=new Set(),scope=new Set();
    const apply=(kind,records)=>{
      const seen=new Set(),target=kind==="schedule"?"parts":kind;
      const byId=new Map(state[target].map(x=>[x.id,x])),byKey=new Map(),pool=new Map();
      for(const x of state[target]){const k=keyFor(kind,x);if(k&&!byKey.has(k))byKey.set(k,x);}
      if(repeatable.has(kind)&&options.mode!=="create")for(const x of state[target]){const k=fingerprint(x);if(!pool.has(k))pool.set(k,[]);pool.get(k).push(x);}
      let links=null;
      if(kind==="schedule"){
        const groups=new Map();
        records.forEach((r,i)=>{try{const p=projectId(r.p,state,options.p);if(!groups.has(p))groups.set(p,[]);groups.get(p).push(i);}catch(e){errors.push({line:r.__line||i+2,entity:kind,message:e.message});}});
        links=new Map();const merged=new Map();
        for(const [p,list] of groups){
          const {result,repeated}=matchSchedule(list.map(i=>records[i]),p,state);
          list.forEach((i,n)=>{const m=result.get(n),r=records[i];
            if(!m)warnings.push({line:r.__line||i+2,label:r.name||r.code,message:repeated.has(n)?"Hay varias partidas con este nombre y no se pudo distinguir cuál es. Prográmala a mano o agrega el código.":"No existe una partida con este nombre en el presupuesto."});
            else if(!r.start||!r.end)warnings.push({line:r.__line||i+2,label:r.name||r.code,message:"No tiene fecha de inicio y fin."});
            else if(merged.has(m.part.id)){// dos tareas de una misma partida: se toma el tramo completo
              try{const first=merged.get(m.part.id),a=dateValue(r.start),b=dateValue(r.end);if(a<dateValue(first.start))first.start=a;if(b>dateValue(first.end))first.end=b;}catch(e){errors.push({line:r.__line||i+2,entity:kind,message:e.message});}
            }else{const row={...r,__part:m.part,__order:m.order};merged.set(m.part.id,row);links.set(i,row);}
          });
        }
        if(!links.size&&!errors.length)errors.push({line:"Archivo",entity:kind,message:"Ninguna tarea coincide con las partidas de esta obra. Verifica la obra elegida o carga primero su presupuesto."});
      }
      records.forEach((source,index)=>{
        if(links&&!links.has(index))return;
        const input=links?links.get(index):{...source};
        try{
        let assumed="";
        if(kind==="parts"&&(input.price===undefined||input.price===null||input.price==="")){
          // Una planilla de metrados no trae precios: se conserva el que ya tenía la partida.
          const p=projectId(input.p,state,options.p),old=byId.get(input.id)||byKey.get(keyFor(kind,{p,code:input.code}));
          input.price=old?old.price:0;if(!old)assumed="Sin precio en el archivo";
        }
        const row=validateRow(kind,input,state,options),key=keyFor(kind,row),duplicate=key||row.id;
        assert(!duplicate||!seen.has(duplicate),"Registro repetido dentro del archivo.");if(duplicate)seen.add(duplicate);
        if(row.p)scope.add(row.p);
        let current=row.id?byId.get(row.id):null;const natural=key?byKey.get(key):null;
        assert(!current||!natural||current.id===natural.id,"El ID y el código corresponden a registros diferentes.");current=current||natural;
        // Volver a subir la misma lista de gastos no los duplica.
        if(!current&&!row.id&&pool.size)current=(pool.get(fingerprint(row))||[]).shift();
        const label=[row.code,row.name||row.detail||row.note||row.num||row.id].filter(Boolean).join(" ");
        if(current){
          assert(options.mode!=="create"||kind==="schedule",`Ya existe ${row.code||row.name||row.id}. Elige sobrescribir o actualizar.`);
          if(!manager()&&current.by)assert(current.by===me.id,"No puedes modificar registros de otro usuario.");
          if(row.p)assert(current.p===row.p,"No se puede trasladar un registro existente a otra obra.");
          if(kind==="parts"){const done=state.daily.filter(d=>d.b===current.id).reduce((a,d)=>a+d.q,0);assert(row.q>=done-1e-9,`El nuevo metrado (${qty(row.q)}) es menor que lo ya ejecutado (${qty(done)}).`);}
          const diff=differences(current,row,kind);if(input.__order)diff.push("Asociada por orden: revisa que sea la partida correcta");
          Object.assign(current,row,{id:current.id});touched.add(current.id);
          changes.push({kind,action:diff.length?"Actualizar":"Sin cambios",id:current.id,p:current.p,label,details:diff.join("; ")});
        } else {
          row.id=row.id||uid();state[target].push(row);byId.set(row.id,row);if(key)byKey.set(key,row);touched.add(row.id);changes.push({kind,action:"Crear",id:row.id,p:row.p,label,details:[previewValues(kind,row),assumed].filter(Boolean).join(". ")});
        }
      }catch(err){errors.push({line:source?.__line||index+2,entity:kind,label:[source.code,source.name].filter(Boolean).join(" "),message:err.message});}});
    };
    if(entity==="backup"){
      assert(manager(),"Solo gerencia puede restaurar respaldos.");
      const map={};for(const old of rows.users||[]){const current=state.users.find(u=>u.email?.toLowerCase()===String(old.email).toLowerCase());if(current)map[old.id]=current.id;}
      options={...options,mode:options.mode==="create"?"create":"update",extend:false,userMap:map};for(const kind of sequence)if(rows.tables[kind])apply(kind,rows.tables[kind]);
    }else apply(entity,rows);
    if(!errors.length&&options.mode==="overwrite"&&["parts","schedule"].includes(entity)){
      const uses=new Map();
      for(const [k,label] of [["daily","avances"],["expenses","gastos"],["moves","movimientos de almacén"],["alloc","recursos asignados"],["requests","requerimientos"]])for(const r of state[k])if(r.b){if(!uses.has(r.b))uses.set(r.b,new Set());uses.get(r.b).add(label);}
      const gone=new Set();
      for(const b of state.parts){
        if(!scope.has(b.p)||touched.has(b.id))continue;const label=b.code+" "+b.name;
        if(entity==="schedule"){if(b.start||b.end){changes.push({kind:entity,action:"Quitar fechas",id:b.id,p:b.p,label,details:`Tenía del ${date(b.start)} al ${date(b.end)} y no viene en el nuevo cronograma`});b.start="";b.end="";}}
        else if(uses.has(b.id))changes.push({kind:entity,action:"Conservar",id:b.id,p:b.p,label,details:"No viene en el archivo, pero tiene "+[...uses.get(b.id)].join(", ")});
        else{gone.add(b.id);changes.push({kind:entity,action:"Retirar",id:b.id,p:b.p,label,details:`${qty(b.q)} ${b.unit} a ${money(b.price)}. Ya no viene en el archivo`});}
      }
      state.parts=state.parts.filter(b=>!gone.has(b.id));
    }
    if(!errors.length)try{
      if(options.groups&&Object.keys(options.groups).length&&manager()&&entity==="parts"){
        assert(scope.size===1,"Un presupuesto con títulos corresponde a una sola obra. Elige la obra de destino.");
        const project=state.projects.find(x=>scope.has(x.id)),before=project.groups||{};
        project.groups=options.mode==="overwrite"?{...options.groups}:{...before,...options.groups};
        if(JSON.stringify(before)!==JSON.stringify(project.groups))changes.push({kind:"projects",action:"Actualizar",id:project.id,p:project.id,label:project.name,details:Object.keys(project.groups).length+" títulos del presupuesto"});
      }
      if(options.extend&&manager())for(const p of state.projects){
        if(!scope.has(p.id))continue;const dates=state.parts.filter(b=>b.p===p.id&&b.start);if(!dates.length)continue;
        const a=dates.map(b=>b.start).sort()[0],z=dates.map(b=>b.end).sort().pop(),was=[p.start,p.end];if(a<p.start)p.start=a;if(z>p.end)p.end=z;
        if(was[0]!==p.start||was[1]!==p.end)changes.push({kind:"projects",action:"Actualizar",id:p.id,p:p.id,label:p.name,details:`Plazo de obra: del ${date(was[0])} al ${date(was[1])} → del ${date(p.start)} al ${date(p.end)}`});
      }
      if(options.budgetSummary){
        assert(manager()&&entity==="parts","Solo gerencia importa el resumen contractual con las partidas.");
        const p=projectId(options.p||[...scope][0],state,"");assert(scope.size===1&&scope.has(p),"El resumen contractual requiere una sola obra de destino.");
        const summary=validateBudgetSummary(options.budgetSummary);
        const direct=rows.reduce((n,r)=>{const amount=number(r.q,"Metrado")*number(r.price,"Precio");return n+Math.round((amount+Number.EPSILON*Math.abs(amount))*100);},0)/100;
        assert(Math.abs(direct-summary.directo)<0.011,"El costo directo de las partidas importadas no coincide con el resumen contractual.");
        Object.assign(state.projects.find(x=>x.id===p),{budgetSummary:summary,budgetSource:String(options.budgetSource||"")});
      }
      totalsValidate(state);
    }catch(err){errors.push({line:"Conjunto",entity,message:err.message});}
    return {next:state,errors,changes,warnings,scope:[...scope]};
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
  const modes = { overwrite:"Sobrescribir con el archivo", update:"Actualizar y conservar lo demás", create:"Solo agregar nuevos" };
  const modeHelp = () => chosen.mode==="create"?"Agrega registros nuevos y avisa si alguno ya existe.":chosen.mode==="update"?"Actualiza lo que coincide, agrega lo nuevo y conserva lo que no viene en el archivo.":chosen.entity==="parts"?"El archivo reemplaza al presupuesto anterior. Se retiran las partidas que ya no vienen, salvo las que tienen avances, gastos o almacén.":chosen.entity==="schedule"?"El archivo reemplaza las fechas anteriores. Las partidas que ya no vienen quedan sin programar.":"Los registros que coinciden se sobrescriben y los nuevos se agregan. No se elimina ningún registro.";
  const needsProject = entity => !["projects","items","deliveries","backup"].includes(entity);
  function preset(entity,p) { pending=null;lastFile=null;chosen={...chosen,entity,p:p||projects()[0]?.id||"",mode:"overwrite"}; }
  function previewPanel() {
    const {result,filename,sheet,sheetNames}=pending,count=a=>result.changes.filter(c=>c.action===a).length;
    const tone={Crear:"green",Actualizar:"orange",Retirar:"red","Quitar fechas":"red",Conservar:"none","Sin cambios":"none"};
    let html='<section class="panel preview" id="preview"><div class="row"><h2>Revisa antes de guardar</h2>'+button("Descartar","dataDiscard")+'</div><p class="hint">'+h(filename)+(sheet?", hoja "+h(sheet):"")+". Todavía no se ha guardado nada.</p>";
    if(sheetNames?.length>1)html+='<label class="inline">Hoja del Excel<select id="dataSheet">'+selectOptions(simple(sheetNames),sheet,null)+"</select></label>";
    html+='<div class="stats small">'+kpi("Nuevos",count("Crear"),"Se agregan")+kpi("Cambian",count("Actualizar"),"Se sobrescriben")+kpi("Iguales",count("Sin cambios"),"No se tocan")+kpi("Se retiran",count("Retirar")+count("Quitar fechas"),count("Conservar")?count("Conservar")+" se conservan por tener registros":"Ya no vienen en el archivo")+kpi("Omitidos",result.warnings.length,"Filas del archivo sin usar")+"</div>";
    if(pending.entity==="parts"&&!result.errors.length&&manager()){const total=list=>sum(list.filter(b=>result.scope.includes(b.p)),budget),a=total(db.parts),b=total(result.next.parts);html+='<p class="beforeafter">Costo directo: <b>'+money(a)+"</b> → <b>"+money(b)+"</b> <span>("+(b>=a?"+":"")+money(b-a)+")</span></p>";}
    if(result.errors.length)html+='<div class="callout red"><b>'+result.errors.length+(result.errors.length===1?" fila impide":" filas impiden")+" guardar.</b> Corrige el archivo y vuelve a subirlo.</div>"+table(["Fila","Registro","Qué corregir"],result.errors.map(e=>[h(e.line),h(e.label||specs[e.entity]?.label||e.entity),h(e.message)]),{id:"errores",size:10,filters:["Qué corregir"]});
    if(result.warnings.length)html+="<details"+(result.warnings.length<=10?" open":"")+"><summary>"+result.warnings.length+" filas del archivo no se usarán</summary>"+table(["Fila","Registro","Motivo"],result.warnings.map(e=>[h(e.line),h(e.label),h(e.message)]),{id:"omitidos",size:10,filters:["Motivo"]})+"</details>";
    const order={Retirar:0,"Quitar fechas":0,Conservar:1,Actualizar:2,Crear:3,"Sin cambios":4};
    if(result.changes.length)html+="<h3>Qué va a cambiar</h3>"+table(["Acción","Módulo","Registro","Cambios (antes → después)"],result.changes.slice().sort((a,b)=>order[a.action]-order[b.action]).map(x=>[signal(tone[x.action],x.action),h(specs[x.kind]?.label||x.kind),h(x.label),h(x.details)||"Igual al registro actual"]),{id:"cambios",filters:["Acción","Módulo"]});
    if(pending.options.budgetSummary)html+="<h3>Resumen contractual que se guardará en la obra</h3>"+table(["Concepto","Importe"],Object.entries(pending.options.budgetSummary).map(([k,v])=>[h(k),h(typeof v==="number"?money(v):v)]),{plain:true});
    const effective=result.changes.some(c=>!["Sin cambios","Conservar"].includes(c.action));
    return html+'<div class="actions sticky">'+(result.errors.length?"":effective?button("Guardar estos cambios","dataApply","","primary"):'<p class="hint">El archivo es igual a lo que ya está guardado.</p>')+"</div></section>";
  }
  function screen() {
    const choices=Object.keys(specs).filter(k=>permitted(k)),project=needsProject(chosen.entity);
    if(!choices.includes(chosen.entity)&&!(chosen.entity==="backup"&&manager()))chosen.entity=choices[0];
    if(chosen.p&&!allowed(chosen.p))chosen.p="";
    if(project&&!chosen.p)chosen.p=projects().length===1?projects()[0].id:"";
    const canWrite=permitted(chosen.entity,true);
    let html=head("Importar y exportar datos")+'<div class="panel"><h2>Subir un archivo</h2><div class="formgrid three">'+
      '<label>Qué contiene<select id="dataEntity">'+selectOptions([...choices.map(k=>[k,specs[k].label]),...(manager()?[["backup","Respaldo completo (JSON)"]]:[])],chosen.entity,null)+"</select></label>"+
      '<label>Obra de destino<select id="dataProject"'+(project?"":" disabled")+">"+selectOptions(opts(projects()),chosen.p,"La indicada en cada fila")+"</select></label>"+
      '<label>Si ya existen datos<select id="dataMode">'+selectOptions(Object.entries(modes),chosen.mode,null)+"</select></label></div>"+
      '<p class="hint">'+modeHelp()+"</p>"+
      (chosen.entity==="schedule"&&manager()?'<label class="check"><input type="checkbox" id="dataExtend"'+(chosen.extend?" checked":"")+"> Ampliar el plazo de la obra si el cronograma empieza antes o termina después</label>":"")+
      (canWrite?'<label class="dropzone" id="dropzone"><input id="dataFile" type="file" accept=".csv,.xlsx,.xlsm,.json,.xml,.pdf,.mpp"><b>'+(pending?"Subir otro archivo":"Arrastra aquí tu archivo o haz clic para elegirlo")+'</b><span>Excel (.xlsx), CSV, Project en XML, PDF S10, MPP o JSON. La revisión aparece enseguida.</span></label>':'<p class="callout">Tu perfil puede consultar y exportar estos datos, pero no importarlos.</p>')+
      '<details><summary>Cómo preparar cada archivo</summary><ul class="steps"><li><b>Presupuesto o metrados en Excel:</b> sirve tal como lo exportas, con títulos y partidas. Se reconocen las columnas Ítem, Descripción, Unidad, Metrado y Precio, aunque la tabla empiece más abajo. Si no trae precios se conservan los actuales.</li><li><b>Microsoft Project:</b> usa Archivo, Guardar como, XML. También puedes subir el Excel o CSV exportado. Cada tarea se une a su partida por código, nombre y título.</li><li><b>MPP y PDF:</b> se convierten solo si abres el sistema con iniciar.bat en una computadora con las dependencias instaladas.</li></ul><div class="actions start">'+button("Descargar plantilla CSV","dataTemplate")+"</div></details></div>";
    if(pending)html+=previewPanel();
    return html+'<div class="panel"><h2>Exportar</h2><p>Descarga los datos de «'+h(chosen.entity==="backup"?"Respaldo completo":specs[chosen.entity].label)+'»'+(chosen.p&&project?" de "+h(name("projects",chosen.p)):"")+".</p><div class=\"actions start\">"+(chosen.entity==="backup"?"":button("Exportar en Excel","dataXlsx")+button("Exportar en CSV","dataCsv"))+(manager()?button("Descargar respaldo JSON","dataBackup")+button("Excel de todos los módulos","dataAllXlsx"):"")+"</div></div>";
  }
  async function prepare(file,sheetName="") {
    let {entity,p,mode,extend}=chosen;
    const ext=file.name.toLowerCase().split(".").pop();
    if(manager()){// El formato ya dice qué contiene.
      if(["xml","mpp"].includes(ext))entity="schedule";
      if(ext==="pdf")entity="parts";
      if(entity!==chosen.entity){chosen.entity=entity;if(!p)p=chosen.p=projects()[0]?.id||"";}
    }
    assert(permitted(entity,true),"Tu perfil no permite importar este conjunto.");
    assert(file.size<=(ext==="json"?100:20)*1024*1024,"El archivo supera el máximo de 20 MB (100 MB para un respaldo JSON).");
    const options={entity,p,mode,extend:extend&&["schedule","parts"].includes(entity)};let rows,sheet="",sheetNames=[];
    const budgetRows=raw=>{const b=budgetSheet(raw);options.groups=b.groups;options.skipped=b.skipped;return b.parts;};
    if(ext==="xls")throw Error("El formato .xls es antiguo. Ábrelo en Excel y guárdalo como .xlsx.");
    if(ext==="xlsx"||ext==="xlsm"){
      assert(entity!=="backup","El respaldo completo debe ser JSON.");
      let book=await readXLSX(file,entity,sheetName);
      if(entity==="parts"){
        let failure;
        try{rows=budgetRows(book.rows);}catch(e){failure=e;}
        // Si la primera hoja es una carátula, se busca el presupuesto en las demás.
        if(failure&&!sheetName)for(const n of book.sheetNames){if(n===book.sheet)continue;try{const other=await readXLSX(file,entity,n);rows=budgetRows(other.rows);book=other;failure=null;break;}catch(_){}}
        if(failure)throw failure;
        if(book.sheetNames.some(n=>normalize(n)===normalize("Resumen presupuesto"))){const s=await readXLSX(file,"budgetSummary");options.budgetSummary=Object.fromEntries(s.rows.slice(1).map(r=>[r[0],r[1]]));options.budgetSource=file.name;}
      }else rows=objects(book.rows,entity);
      sheet=book.sheet;sheetNames=book.sheetNames;
    }
    else if(ext==="csv"||ext==="txt"){assert(entity!=="backup","El respaldo completo debe ser JSON.");const raw=parseCSV(await readText(file));rows=entity==="parts"?budgetRows(raw):objects(raw,entity);}
    else if(ext==="xml")rows=projectXML(await file.text());
    else if(ext==="mpp"||ext==="pdf"){
      const tip=ext==="mpp"?" En Project usa Archivo, Guardar como, XML y sube ese archivo.":" Sube el presupuesto en Excel.";
      assert(location.protocol!=="file:","Para convertir este archivo abre el sistema con iniciar.bat."+tip);
      const response=await fetch("/api/convert",{method:"POST",headers:{"Content-Type":"application/octet-stream","X-Estiba-Convert":"1","X-Estiba-Format":ext},body:file});
      if(!response.ok){let message="";try{message=(await response.json()).error||"";}catch(_){}throw Error(message||"Este alojamiento no puede convertir el archivo."+tip);}
      const result=await response.json();rows=ext==="mpp"?result.tasks.map(t=>({...t,__xml:true})):result.parts;
      if(ext==="pdf"){options.groups=Object.fromEntries((result.groups||[]).map(g=>[g.code,g.name]));if(result.source?.totals){options.budgetSummary=result.source.totals;options.budgetSource=file.name;}}
    }
    else if(ext==="json"){
      const obj=JSON.parse(await file.text());
      if(entity==="parts"){if(obj.source?.totals){options.budgetSummary=obj.source.totals;options.budgetSource=obj.source.source||file.name;}if(Array.isArray(obj.groups))options.groups=Object.fromEntries(obj.groups.map(g=>[g.code,g.name]));}
      if(entity==="backup"){
        assert(obj.format==="estiba.backup.v2"&&obj.tables&&Array.isArray(obj.users),"Respaldo JSON no compatible. Usa un respaldo exportado por esta versión.");
        for(const kind of sequence){assert(!obj.tables[kind]||Array.isArray(obj.tables[kind]),"Tabla no válida: "+kind);assert((obj.tables[kind]?.length||0)<=10000,"Máximo 10 000 filas por tabla.");}rows=obj;
      }else rows=Array.isArray(obj)?obj:obj[entity]||obj.tables?.[entity]||(entity==="schedule"?obj.tasks?.filter(t=>!t.summary&&!t.milestone).map(t=>({...t,__xml:true})):undefined);
    }else throw Error("Formato no compatible. Usa Excel (.xlsx), CSV, XML de Project, PDF, MPP o JSON.");
    assert(entity==="backup"||Array.isArray(rows)&&rows.length,"No se encontraron filas para «"+(specs[entity]?.label||entity)+"».");
    // El servidor recibe hasta 10 000 cambios por guardado.
    assert(entity==="backup"||rows.length<=9900,"Máximo 9 900 registros por importación. Divide el archivo.");
    assert(!needsProject(entity)||p||entity==="backup"||rows.some(r=>r.p),"Elige la obra de destino.");
    pending={rows:clone(rows),options,entity,result:plan(entity,rows,options),filename:file.name,sheet,sheetNames};
  }
  async function receive(file,sheetName="") {
    if(!file)return;
    const zone=$("#dropzone");zone?.classList.add("busy");if(zone)zone.querySelector("b").textContent="Leyendo "+file.name+"…";
    pending=null;lastFile=file;
    try{await prepare(file,sheetName);}
    catch(e){lastFile=null;body();const z=$("#dropzone");z?.insertAdjacentHTML("afterend",'<p class="error" role="alert">'+h(e.message)+"</p>");return;}
    for(const k of [...tableState.keys()])if(/·(errores|omitidos|cambios)$/.test(k))tableState.delete(k);
    body();$("#preview")?.scrollIntoView({behavior:"smooth",block:"start"});
  }
  document.addEventListener("change",e=>{
    const id=e.target.id;
    if(id==="dataFile"){receive(e.target.files[0]);return;}
    if(id==="dataSheet"){receive(lastFile,e.target.value);return;}
    if(!["dataEntity","dataProject","dataMode","dataExtend"].includes(id))return;
    if(id==="dataEntity"){chosen.entity=e.target.value;pending=null;lastFile=null;}
    if(id==="dataProject")chosen.p=e.target.value;
    if(id==="dataMode")chosen.mode=e.target.value;
    if(id==="dataExtend")chosen.extend=e.target.checked;
    // Con un archivo ya cargado, la revisión se recalcula al cambiar la obra o el modo.
    if(lastFile)receive(lastFile,pending?.sheet||"");else body();
  });
  for(const type of ["dragover","dragleave","drop"])document.addEventListener(type,e=>{
    const zone=$("#dropzone");if(!zone)return;
    if(type!=="dragleave")e.preventDefault();
    zone.classList.toggle("over",type==="dragover"&&zone.contains(e.target));
    if(type==="drop"&&zone.contains(e.target))receive(e.dataTransfer.files[0]);
  });
  const reset = () => { pending=null;lastFile=null;chosen={entity:"parts",p:"",mode:"overwrite",extend:true}; };
  async function action(cmd) {
    if(!cmd.startsWith("data"))return false;
    const {entity,p}=chosen;
    if(cmd==="dataDiscard"){pending=null;lastFile=null;body();return true;}
    if(cmd==="dataBackup"){download("DAHEMI_respaldo_"+today()+".json",JSON.stringify(backup(),null,2),"application/json");return true;}
    if(cmd==="dataAllXlsx"){
      assert(manager(),"Se requiere gerencia.");const sheets={};for(const kind of sequence){const keys=specs[kind].keys.split(",").filter(k=>!["data","budgetSummary","groups"].includes(k));sheets[specs[kind].label.slice(0,31)]=[keys,...visible(kind).map(r=>keys.map(k=>r[k]??""))];}sheets["Resumen contractual"]=[["Proyecto","Directo","Generales","Utilidad","Subtotal","IGV","Total","Fuente"],...db.projects.filter(p=>p.budgetSummary).map(p=>[p.name,...["directo","generales","utilidad","subtotal","igv","total"].map(k=>p.budgetSummary[k]),p.budgetSource||""])];await downloadBook(sheets,"DAHEMI_todos_los_modulos.xlsx");return true;
    }
    assert(entity==="backup"||specs[entity],"Selecciona un conjunto de datos.");
    if(cmd==="dataTemplate"){
      assert(entity!=="backup","El respaldo JSON se genera con Descargar respaldo JSON.");assert(permitted(entity,true),"Tu perfil solo puede consultar este conjunto.");download("plantilla_"+entity+".csv",csvText([],specs[entity].keys.split(",")),"text/csv;charset=utf-8");return true;
    }
    if(cmd==="dataCsv"||cmd==="dataXlsx"){
      assert(entity!=="backup","Usa Descargar respaldo JSON.");assert(permitted(entity),"Conjunto no permitido.");let rows=visible(entity);if(p)rows=rows.filter(r=>!r.p||r.p===p);
      const keys=specs[entity].keys.split(",").filter(k=>!["data","budgetSummary","groups"].includes(k));
      if(cmd==="dataCsv")download("DAHEMI_"+entity+"_"+today()+".csv",csvText(rows,keys),"text/csv;charset=utf-8");
      else await downloadBook({[specs[entity].label]:[keys,...rows.map(r=>keys.map(k=>r[k]??""))]},"DAHEMI_"+entity+".xlsx");return true;
    }
    if(cmd==="dataApply"){
      assert(pending&&!pending.result.errors.length,"Primero revisa un archivo sin errores.");const batch=pending,count=a=>batch.result.changes.filter(c=>c.action===a).length,gone=count("Retirar")+count("Quitar fechas");
      popup("Guardar los cambios del archivo",'<p class="wide">'+h(batch.filename)+": "+count("Crear")+" nuevos, "+count("Actualizar")+" sobrescritos"+(gone?", <b>"+gone+(batch.entity==="schedule"?" quedan sin fechas":" retirados")+"</b>":"")+".</p>"+(manager()?'<label class="check wide"><input type="checkbox" name="copy" checked> Descargar antes un respaldo de los datos actuales</label>':""),vals=>{
        if(vals.copy&&manager())download("DAHEMI_respaldo_antes_de_importar_"+today()+".json",JSON.stringify(backup(),null,2),"application/json");
        const result=plan(batch.entity,batch.rows,batch.options);assert(!result.errors.length,result.errors.map(e=>`Fila ${e.line}: ${e.message}`).slice(0,10).join("\n"));db=result.next;
        // La revisión se cierra solo cuando el guardado terminó bien.
        afterSave=()=>{pending=null;lastFile=null;};
        return "Importación · "+batch.filename+" · "+result.changes.filter(c=>!["Sin cambios","Conservar"].includes(c.action)).length+" cambios";
      });return true;
    }
    return false;
  }
  return {screen,action,preset,reset,budgetSheet,prepare,matchSchedule,parseCSV,readXLSX,objects,projectXML,plan,number,dateValue,csvText,backup,specs,normalize};
})();
function importExportScreen(){return Transfer.screen();}
async function transferAction(cmd,id){return Transfer.action(cmd,id);}
