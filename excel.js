"use strict";
// XLSX Open XML real: texto seguro, filtros, encabezados y anchos automáticos.
async function buildWorkbook(sheets) {
  const zip = new JSZip();
  const xml = value => String(value ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const column = index => { let out=''; for(let n=index+1;n;n=Math.floor((n-1)/26)) out=String.fromCharCode(65+(n-1)%26)+out; return out; };
  const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main', rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships', pkg='http://schemas.openxmlformats.org/package/2006/relationships';
  const entries=Object.entries(sheets);
  if(!entries.length) throw Error('No hay hojas para exportar.');
  const used=new Set();
  const names=entries.map(([raw],i)=>{let base=String(raw).replace(/[\\/?*\[\]:]/g,' ').replace(/^'+|'+$/g,'').slice(0,31)||'Hoja '+(i+1), name=base,n=1; while(used.has(name.toLowerCase())){n++; name=base.slice(0,27)+' ('+n+')';}used.add(name.toLowerCase());return name;});
  zip.file('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+names.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>');
  zip.file('_rels/.rels','<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  zip.file('xl/workbook.xml','<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+names.map((n,i)=>'<sheet name="'+xml(n)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>');
  zip.file('xl/_rels/workbook.xml.rels','<Relationships xmlns="'+pkg+'">'+names.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="styles" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>');
  zip.file('xl/styles.xml','<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF164F44"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
  entries.forEach(([name,rows],index)=>{
    if(!Array.isArray(rows)) throw Error('Hoja inválida: '+name);
    const width=Math.max(1,...rows.map(r=>r.length));
    const widths=Array.from({length:width},(_,c)=>Math.min(56,Math.max(12,...rows.slice(0,200).map(r=>String(r[c]??'').length+2))));
    const last=column(width-1)+Math.max(1,rows.length);
    const data=rows.map((row,r)=>'<row r="'+(r+1)+'"'+(r===0?' ht="32" customHeight="1"':'')+'>'+row.map((v,c)=>{
      const attrs=' r="'+column(c)+(r+1)+'" s="'+(r===0?1:0)+'"';
      return typeof v==='number'&&Number.isFinite(v)?'<c'+attrs+'><v>'+v+'</v></c>':'<c'+attrs+' t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';
    }).join('')+'</row>').join('');
    zip.file('xl/worksheets/sheet'+(index+1)+'.xml','<worksheet xmlns="'+ns+'"><dimension ref="A1:'+last+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData>'+data+'</sheetData>'+(rows.length?'<autoFilter ref="A1:'+last+'"/>':'')+'</worksheet>');
  });
  return zip.generateAsync({type:'blob',compression:'DEFLATE',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
async function downloadBook(sheets, filename='DAHEMI_reporte.xlsx') {
  const url=URL.createObjectURL(await buildWorkbook(sheets));
  const a=document.createElement('a');a.href=url;a.download=filename.endsWith('.xlsx')?filename:filename+'.xlsx';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
}
