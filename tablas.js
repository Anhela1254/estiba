"use strict";
/* Tabla única del sistema: buscador, filtros por columna, orden y páginas.
   Todas las pantallas la usan mediante table(encabezados, filas, opciones). */
const tableSpecs = new Map(), // lo que está dibujado ahora
  tableState = new Map(); // búsqueda, filtros, orden y página de cada tabla

const plainText = (html) =>
  String(html ?? "")
    .replace(/<br\s*\/?>|<\/(b|small|span|div|button|p)>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, k) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " })[k])
    .replace(/\s+/g, " ")
    .trim();
const fold = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// Cada palabra debe aparecer; así «acero zapata» encuentra «Acero en zapatas».
const matchesSearch = (text, query) => fold(query).split(/\s+/).filter(Boolean).every((w) => fold(text).includes(w));

/* Valor de una celda para filtrar: la primera línea o el estado de un semáforo. */
function facetValue(html) {
  const s = String(html ?? "");
  const light = s.match(/class="signal[^>]*>(.*?)<\/span>/);
  if (light) return plainText(light[1]).split(" · ").pop();
  return plainText(s.split(/<br\s*\/?>/i)[0]);
}
const isNumeric = (s) => !/^0\d/.test(s) && /^-?(S\/)?\s?-?[\d,]+(\.\d+)?(\s?\S{1,6})?$/.test(s);
const isDateText = (s) => /^\d{2}\/\d{2}\/\d{4}$/.test(s);
function sortValue(html) {
  const s = facetValue(html);
  if (isDateText(s)) return s.split("/").reverse().join("-");
  if (isNumeric(s)) return parseFloat(s.replace(/S\/|,|\s/g, "")) || 0;
  return fold(s);
}
function tableFacets(spec) {
  const out = [];
  spec.headers.forEach((label, i) => {
    if (!label || (spec.filters && !spec.filters.includes(label))) return;
    const counts = new Map();
    for (const row of spec.rows) {
      const v = facetValue(row[i]);
      if (v && v !== "—") counts.set(v, (counts.get(v) || 0) + 1);
      if (counts.size > 60) return;
    }
    const values = [...counts.keys()];
    if (values.length < 2) return;
    if (!spec.filters) {
      if (/<button/.test(String(spec.rows[0][i]))) return;
      if (values.every((v) => isNumeric(v) || isDateText(v))) return;
      if (values.length > 30 || (values.length > 6 && values.length > spec.rows.length * 0.7)) return;
    }
    out.push({ i, label, values: values.sort((a, b) => a.localeCompare(b, "es", { numeric: true })) });
  });
  return spec.filters ? out : out.slice(0, 5);
}
function tableKey(headers, id) {
  return [page, page === "Almacén" ? warehouseTab : page === "Administración" ? financeTab : "", detailProject, id || headers.join("|")].join("·");
}
function table(headers, rows, options = {}) {
  if (options.plain) return tableMarkup(headers, rows, "");
  const id = tableKey(headers, options.id);
  const spec = { headers, rows, filters: options.filters, search: options.search, empty: options.empty };
  tableSpecs.set(id, spec);
  if (!tableState.has(id)) tableState.set(id, { q: "", filters: {}, sort: null, page: 0, size: options.size || 25 });
  const st = tableState.get(id);
  if (!rows.length)
    return '<div class="smart"><p class="empty">' + h(options.empty || "Todavía no hay registros aquí.") + "</p></div>";
  const facets = tableFacets(spec);
  const tools =
    '<div class="tabletools"><label class="searchbox"><span class="sr">Buscar en la tabla</span><input type="search" data-tsearch placeholder="' +
    h(options.search || "Buscar en la tabla") + '" value="' + h(st.q) + '"></label>' +
    facets.map((f) => '<label class="facet"><span>' + h(f.label) + '</span><select data-tfilter="' + f.i + '">' +
      selectOptions(f.values.map((v) => [v, v]), st.filters[f.i] || "", "Todos") + "</select></label>").join("") +
    '<button type="button" data-tclear>Quitar filtros</button></div>';
  return '<div class="smart" data-table="' + h(id) + '">' + tools + '<div class="tableout">' + tableBody(id) + "</div></div>";
}
const numericCell = (x) => { const t = facetValue(x); return !/^0\d/.test(t) && /^-?(S\/)?\s?-?[\d,]+(\.\d+)?(\s(%|pp))?$/.test(t); };
function tableMarkup(headers, rows, extra, st) {
  return '<div class="tablewrap"><table><thead><tr>' +
    headers.map((x, i) => "<th" + (rows.length && numericCell(rows[0][i]) ? ' class="num"' : "") + (st?.sort?.i === i ? ' aria-sort="' + (st.sort.dir > 0 ? "ascending" : "descending") + '"' : "") + ">" +
      (st && x ? '<button type="button" class="thsort" data-tsort="' + i + '">' + h(x) + "<i>" + (st.sort?.i === i ? (st.sort.dir > 0 ? "▲" : "▼") : "↕") + "</i></button>" : h(x)) + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows.map((row) => "<tr>" + row.map((x) => "<td" + (numericCell(x) ? ' class="num"' : "") + ">" + x + "</td>").join("") + "</tr>").join("") +
    "</tbody></table>" + extra + "</div>";
}
function tableRows(id) {
  const spec = tableSpecs.get(id), st = tableState.get(id);
  let rows = spec.rows;
  if (st.q.trim()) {
    spec.text ||= new Map(spec.rows.map((r) => [r, fold(r.map(plainText).join(" "))]));
    rows = rows.filter((r) => matchesSearch(spec.text.get(r), st.q));
  }
  for (const [i, v] of Object.entries(st.filters))
    // Un valor que ya no existe se ignora: no debe dejar la tabla vacía.
    if (v && spec.rows.some((r) => facetValue(r[i]) === v)) rows = rows.filter((r) => facetValue(r[i]) === v);
  if (st.sort) {
    const { i, dir } = st.sort;
    rows = rows.map((r) => [sortValue(r[i]), r]).sort(([a], [b]) =>
      dir * (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "es", { numeric: true }))).map(([, r]) => r);
  }
  return rows;
}
function tableBody(id) {
  const spec = tableSpecs.get(id), st = tableState.get(id), rows = tableRows(id);
  const pages = Math.max(1, Math.ceil(rows.length / st.size));
  st.page = Math.min(st.page, pages - 1);
  const start = st.page * st.size, shown = rows.slice(start, start + st.size);
  const active = st.q.trim() || Object.values(st.filters).some(Boolean);
  return tableMarkup(spec.headers, shown, rows.length ? "" : '<p class="empty">Ningún registro coincide con la búsqueda. Prueba con otra palabra o quita los filtros.</p>', st) +
    '<div class="pager"><span>' + (rows.length ? (start + 1) + " a " + (start + shown.length) + " de " + rows.length : "0 resultados") +
    (active ? " (hay " + spec.rows.length + " en total)" : "") + "</span>" +
    (rows.length > 10 ? '<label>Filas <select data-tsize>' + selectOptions([[10, "10"], [25, "25"], [50, "50"], [100, "100"], [100000, "Todas"]], st.size, null) + "</select></label>" : "") +
    (pages > 1 ? '<button type="button" data-tpage="-1"' + (st.page ? "" : " disabled") + '>Anterior</button><span>Página ' + (st.page + 1) + " de " + pages + '</span><button type="button" data-tpage="1"' + (st.page < pages - 1 ? "" : " disabled") + ">Siguiente</button>" : "") +
    "</div>";
}
function tableUpdate(node, change) {
  const box = node.closest("[data-table]");
  if (!box || !tableSpecs.has(box.dataset.table)) return;
  change(tableState.get(box.dataset.table));
  box.querySelector(".tableout").innerHTML = tableBody(box.dataset.table);
  return box;
}
/* Buscador para bloques que no son tablas (tarjetas de obra, comprobantes). */
function cardSearch(placeholder, facets = []) {
  return '<div class="tabletools"><label class="searchbox"><span class="sr">Buscar</span><input type="search" data-csearch placeholder="' + h(placeholder) + '"></label>' +
    facets.map((f) => '<label class="facet"><span>' + h(f.label) + '</span><select data-cfilter="' + h(f.key) + '">' + selectOptions(simple(f.values), "", "Todos") + "</select></label>").join("") + "</div>";
}
function applyCardSearch(node) {
  const box = node.closest(".searchable");
  if (!box) return;
  const q = box.querySelector("[data-csearch]").value, selects = [...box.querySelectorAll("[data-cfilter]")];
  let n = 0;
  for (const card of box.querySelectorAll("[data-card]")) {
    const ok = matchesSearch(card.dataset.card, q) && selects.every((s) => !s.value || card.dataset[s.dataset.cfilter] === s.value);
    card.hidden = !ok;
    if (ok) n++;
  }
  const empty = box.querySelector(".cardempty");
  if (empty) empty.hidden = n > 0;
}
document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.matches?.("[data-tsearch]")) tableUpdate(t, (s) => { s.q = t.value; s.page = 0; });
  if (t.matches?.("[data-csearch]")) applyCardSearch(t);
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.matches?.("[data-tfilter]")) tableUpdate(t, (s) => { s.filters[t.dataset.tfilter] = t.value; s.page = 0; });
  if (t.matches?.("[data-tsize]")) tableUpdate(t, (s) => { s.size = +t.value; s.page = 0; });
  if (t.matches?.("[data-cfilter]")) applyCardSearch(t);
});
document.addEventListener("click", (e) => {
  const t = e.target.closest?.("[data-tsort],[data-tpage],[data-tclear]");
  if (!t) return;
  if (t.dataset.tsort !== undefined) {
    const i = +t.dataset.tsort;
    const box = tableUpdate(t, (s) => { s.sort = s.sort?.i !== i ? { i, dir: 1 } : s.sort.dir > 0 ? { i, dir: -1 } : null; s.page = 0; });
    box?.querySelector('[data-tsort="' + i + '"]')?.focus();
  } else if (t.dataset.tpage) tableUpdate(t, (s) => { s.page = Math.max(0, s.page + +t.dataset.tpage); });
  else {
    const box = tableUpdate(t, (s) => Object.assign(s, { q: "", filters: {}, sort: null, page: 0 }));
    box?.querySelectorAll("[data-tsearch],[data-tfilter]").forEach((n) => (n.value = ""));
  }
});
