"use strict";
/* Obra: panel general, proyectos, cronograma, avance diario y costo por partida. */

// ---------- Títulos del presupuesto ----------
const titleName = (p, code) => get("projects", p)?.groups?.[code] || "Título " + code;
const topCode = (b) => String(b.code).split(".")[0];
const topTitle = (b) => { const c = topCode(b); return c === String(b.code) ? b.code + " " + b.name : c + " " + titleName(b.p, c); };
const byCode = (a, b) => String(a.code).localeCompare(String(b.code), "es", { numeric: true });
const projectCell = (p) => (filters.p ? "" : h(name("projects", p)) + "<br>");
const visibleParts = () => db.parts.filter((b) => matchP(b.p)).sort((a, b) => a.p.localeCompare(b.p) || byCode(a, b));

// ---------- Cálculo de avance ----------
/* real: avance físico de todo el presupuesto. plan: avance programado de las partidas
   que tienen fechas (coverage indica qué parte del presupuesto representan). La
   desviación compara lo real y lo programado sobre esas mismas partidas. */
function progress(bs, cut) {
  const done = new Map();
  for (const r of db.daily) if (r.d <= cut) done.set(r.b, (done.get(r.b) || 0) + r.q);
  let total = 0, real = 0, dated = 0, plan = 0, datedReal = 0;
  for (const b of bs) {
    const w = budget(b), r = (w * (done.get(b.id) || 0)) / b.q;
    total += w; real += r;
    if (b.start && b.end) { dated += w; plan += w * expected(b, cut); datedReal += r; }
  }
  return { total, real: total ? real / total : 0, plan: dated ? plan / dated : null, delta: dated ? (datedReal - plan) / dated : null, coverage: total ? dated / total : 0 };
}
function lateParts(bs, cut) { return bs.filter((b) => b.end && b.end < cut && installed(b.id, cut) + 1e-8 < b.q); }
function progressCurve(bs, cut, spend = null, base = 0) {
  if (!bs.length) return '<p class="empty">Carga el presupuesto en Datos para ver la curva.</p>';
  const ids = new Map(bs.map((b) => [b.id, b])), total = sum(bs, budget);
  const events = db.daily.filter((r) => ids.has(r.b) && r.d <= cut).map((r) => ({ d: r.d, v: (budget(ids.get(r.b)) * r.q) / ids.get(r.b).q }));
  const costsIn = (spend || []).filter((r) => r.d <= cut);
  const dated = bs.filter((b) => b.start && b.end), datedTotal = sum(dated, budget);
  const points = [...dated.map((b) => b.start), ...events.map((e) => e.d), ...costsIn.map((e) => e.d), cut].sort();
  const start = points[0], end = [...dated.map((b) => b.end), cut].sort().pop(), span = Math.max(1, days(start, end)), now = Math.min(span, days(start, cut));
  const marks = [...new Set([...Array.from({ length: 41 }, (_, i) => Math.round((i * span) / 40)), now])].sort((a, b) => a - b);
  const line = (list, div) => marks.filter((t) => t <= now).map((t) => { const d = dayShift(start, t); return [t, sum(list.filter((e) => e.d <= d), (e) => e.v) / div]; });
  const series = [];
  if (datedTotal) series.push({ name: "Programado", tone: "plan", points: marks.map((t) => { const d = dayShift(start, t); return [t, sum(dated, (b) => budget(b) * expected(b, d)) / datedTotal]; }) });
  if (total) series.push({ name: "Avance físico", tone: "blue", points: line(events, total) });
  if (spend && base > 0) series.push({ name: "Gasto del presupuesto", tone: "copper", points: line(costsIn.map((c) => ({ d: c.d, v: c.net })), base) });
  return lineChart(series, start, span, now);
}

// ---------- Semáforos ----------
function planLight(v) {
  if (v.delta === null) return ["none", "Sin cronograma", "Importa el archivo de Project en Datos para comparar contra lo programado."];
  const gap = v.delta * 100, text = "Avance real " + percent(v.real) + ", programado " + percent(v.plan) + ".";
  if (gap >= -2) return ["green", "En plazo", text];
  if (gap >= -10) return ["orange", "Ligero atraso", text + " Faltan " + qty(-Math.round(gap * 10) / 10) + " puntos."];
  return ["red", "Atrasada", text + " Faltan " + qty(-Math.round(gap * 10) / 10) + " puntos."];
}
function costLight(f) {
  if (!f.base) return ["none", "Sin presupuesto", "Importa el presupuesto para comparar los gastos."];
  if (!f.net) return ["green", "Sin gastos", "Aún no hay gastos registrados hasta esta fecha."];
  if (f.net > f.base) return ["red", "Sobrecosto", "El gasto supera el presupuesto en " + money(f.net - f.base) + "."];
  if (!f.earned) return ["orange", "Gasto sin avance", "Hay " + money(f.net) + " gastados y ningún metrado reportado."];
  if (!f.directNet) return ["green", "Dentro del costo", "Todavía no hay gasto directo en partidas."];
  const text = "Por cada S/ 1.00 de gasto directo se ejecutó S/ " + f.cpi.toFixed(2) + " de obra.";
  return f.cpi >= 1 ? ["green", "Dentro del costo", text] : f.cpi >= 0.9 ? ["orange", "Costo ajustado", text] : ["red", "Gasto mayor al avance", text];
}
const lightRow = (title, [tone, label, text], action = "") =>
  '<div class="lightrow">' + trafficLight(tone) + "<div><b>" + h(title) + ": " + h(label.toLowerCase()) + "</b><p>" + h(text) + "</p></div>" + action + "</div>";
function kpi(label, value, sub, extra = "", tone = "") {
  return '<div class="metric ' + tone + '"><small>' + h(label) + "</small><strong>" + h(value) + "</strong>" + extra + "<span>" + h(sub) + "</span></div>";
}

// ---------- Panel general ----------
function titleSummary(bs, cut, rows) {
  const groups = new Map(), spent = new Map();
  for (const r of rows || []) if (r.b) spent.set(r.b, (spent.get(r.b) || 0) + r.net);
  for (const b of bs) {
    const k = filters.p ? topTitle(b) : name("projects", b.p);
    if (!groups.has(k)) groups.set(k, { label: k, bs: [], base: 0, amount: 0 });
    const g = groups.get(k);
    g.bs.push(b); g.base += targetCost(b); g.amount += spent.get(b.id) || 0;
  }
  return [...groups.values()].map((g) => ({ ...g, real: progress(g.bs, cut).real, spent: rows ? (g.base ? g.amount / g.base : 0) : null }));
}
function monthly(rows, cut, n = 6) {
  const [y, m] = cut.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1)), k = d.toISOString().slice(0, 7);
    return { label: d.toLocaleDateString("es-PE", { month: "short", year: "2-digit", timeZone: "UTC" }), value: sum(rows.filter((r) => r.d.startsWith(k)), (r) => r.amount) };
  });
}
function siteDashboard() {
  const cut = filters.cut || today(), one = filters.p ? get("projects", filters.p) : null, bs = visibleParts(),
    v = progress(bs, cut), late = lateParts(bs, cut), f = admin() ? financials(cut) : null, mine = coordinator() ? myCash(cut) : null,
    cashNow = f ? companyCash(cut) : null;
  const undocumented = f ? f.rows.filter((r) => !hasReceipt(r)) : [];
  const actions = (canReportProgress() ? button("Registrar avance", "daily", "", "primary") : "") + (admin() ? button("Registrar gasto", "expense") : coordinator() ? button("Registrar gasto", "cashExpense") : "");
  const reals = kpi("Avance físico", v.total ? percent(v.real) : "—", v.plan === null ? "Sin cronograma para comparar" : "Programado " + percent(v.plan) + (v.coverage < 0.995 ? " (fechas en " + percent(v.coverage) + " del presupuesto)" : ""), meter(v.real, "onhero", v.plan), "hero");
  const kpis = f
    ? reals + kpi("Costo presupuestado", money(f.base), f.general ? "Directo " + compactMoney(f.direct) + " + gastos generales " + compactMoney(f.general) : "Costo directo de las partidas") +
      kpi("Gasto acumulado", money(f.net), f.credit ? "Pagado " + money(f.paid) + ", menos crédito fiscal" : (f.base ? percent(f.net / f.base) + " del costo presupuestado" : "Hasta la fecha de corte"), f.base ? meter(f.net / f.base, f.net > f.base ? "red" : "copper") : "") +
      kpi("Saldo por gastar", money(f.base - f.net), f.base ? percent((f.base - f.net) / f.base) + " del presupuesto" : "Falta el presupuesto") +
      kpi("Caja general", money(cashNow.balance), cashNow.balance < 0 ? "Falta registrar ingresos o el saldo inicial" : "Ingresos menos salidas de la empresa")
    : reals + kpi("Desviación", v.delta === null ? "—" : qty(Math.round(v.delta * 1000) / 10) + " puntos", "Real menos programado") +
      kpi("Partidas vencidas", late.length, "Con metrado pendiente") + (mine ? kpi("Saldo de mi caja", money(mine.balance), "Gastado " + money(mine.spent) + " de " + money(mine.assigned), mine.assigned ? meter(mine.spent / mine.assigned, "copper") : "") : "");
  const lights = lightRow("Plazo", planLight(v)) + (f ? lightRow("Costo", costLight(f)) : "") +
    lightRow("Partidas vencidas", late.length ? ["red", late.length + " por cerrar", "Pasó su fecha de fin y aún tienen metrado pendiente."] : ["green", "ninguna", "Ninguna partida pasó su fecha de fin con saldo pendiente."], late.length ? button("Ver", "nav", "Cronograma") : "") +
    (f ? lightRow("Comprobantes", undocumented.length ? ["orange", undocumented.length + " sin número", money(sum(undocumented, (r) => r.amount)) + " en gastos sin factura ni recibo registrado."] : ["green", "completos", "Todos los gastos tienen comprobante registrado."], undocumented.length ? button("Ver", "goFinance", "Gastos") : "") : "");
  const titles = titleSummary(bs, cut, f?.rows);
  return head(one ? one.name : "Panel general", actions) +
    (one ? '<p class="crumb"><button class="linklike" data-cmd="boardAll">Todas las obras</button> <span>' + h(one.site) + ", " + h(name("users", one.owner)) + ", del " + date(one.start) + " al " + date(one.end) + "</span></p>" : "") +
    toolsBar([projectFilter("Todas las obras"), finput("cut", "Fecha de corte", "date")]) +
    '<div class="stats">' + kpis + "</div>" +
    (one ? "" : '<section class="block searchable"><div class="row"><h2>Obras</h2></div>' + (projects().length > 1 ? cardSearch("Buscar obra, lugar o responsable", [{ key: "status", label: "Estado", values: [...new Set(projects().map((p) => p.status))] }]) : "") + projectCards(cut, true) + "</section>") +
    '<div class="split">' + panel(f ? "Avance y gasto acumulados" : "Avance acumulado", progressCurve(bs, cut, f?.rows, f?.base)) + panel(one ? "Semáforo de la obra" : "Semáforo general", lights) + "</div>" +
    '<div class="split even">' + panel(one ? "Avance por título" : "Avance por obra", pairedBars(titles)) +
    (f ? panel("Gasto por categoría", barList(cats.map((c) => ({ label: c, value: sum(f.rows.filter((r) => r.cat === c), (r) => r.amount) })).sort((a, b) => b.value - a.value), { empty: "Aún no hay gastos hasta esta fecha." }) + "<h3>Gasto por mes</h3>" + columns(monthly(f.rows, cut)))
      : panel("Partidas en ejecución", barList(bs.map((b) => ({ label: b.code + " " + b.name, value: installed(b.id, cut) / b.q })).filter((r) => r.value > 0 && r.value < 1).sort((a, b) => b.value - a.value).slice(0, 8), { tone: "blue", format: percent, max: 1, empty: "Ninguna partida está a medio ejecutar." }))) + "</div>" +
    panel("Aporte de cada partida", physicalTable(bs, cut, f?.rows)) + (admin() ? requestAlertPanel() : "");
}
function physicalTable(bs, cut, rows = null) {
  const totals = new Map(), spent = new Map(), done = new Map();
  for (const b of bs) totals.set(b.p, (totals.get(b.p) || 0) + budget(b));
  for (const r of rows || []) if (r.b) spent.set(r.b, (spent.get(r.b) || 0) + r.net);
  for (const r of db.daily) if (r.d <= cut) done.set(r.b, (done.get(r.b) || 0) + r.q);
  const state = (r) => (r >= 1 - 1e-9 ? signal("green", "Terminada") : r > 0 ? signal("orange", "En ejecución") : signal("none", "Sin iniciar"));
  return table(
    [...(filters.p || detailProject ? [] : ["Obra"]), "Título general", "Partida", "Metrado", "Ejecutado", "Avance", ...(rows ? ["Costo", "Gasto", "Saldo"] : []), "Aporte a la obra", "Estado"],
    bs.map((b) => {
      const n = done.get(b.id) || 0, r = n / b.q, w = totals.get(b.p) ? budget(b) / totals.get(b.p) : 0, g = spent.get(b.id) || 0;
      return [...(filters.p || detailProject ? [] : [h(name("projects", b.p))]), h(topTitle(b)), h(b.code) + "<br><b>" + h(b.name) + "</b>", qty(b.q) + " " + h(b.unit), qty(n) + " " + h(b.unit), percent(r) + meter(r),
        ...(rows ? [money(targetCost(b)), money(g), money(targetCost(b) - g)] : []), percent(r * w) + "<br><small>de " + percent(w) + "</small>", state(r)];
    }),
    { search: "Buscar por código, partida o título", filters: ["Obra", "Título general", "Estado"], empty: "Carga el presupuesto en Datos para ver las partidas." },
  );
}

// ---------- Proyectos ----------
function projectCards(cut, toBoard) {
  return '<div class="cards">' + projects().map((p) => {
    const bs = db.parts.filter((b) => b.p === p.id), v = progress(bs, cut), f = admin() ? financials(cut, p.id) : null;
    const tones = [planLight(v)[0], f ? costLight(f)[0] : "none"], tone = tones.includes("red") ? "red" : tones.includes("orange") ? "orange" : tones.includes("green") ? "green" : "none";
    return '<article class="card" data-card="' + h([p.name, p.site, name("users", p.owner), p.status].join(" ")) + '" data-status="' + h(p.status) + '"><div class="row">' + pill(p.status) + trafficLight(tone) + "</div><h3>" + h(p.name) + "</h3><p>" + h(p.site) + ", " + h(name("users", p.owner)) + "</p>" +
      '<dl><dt>Avance físico</dt><dd>' + percent(v.real) + "</dd></dl>" + meter(v.real, "blue", v.plan) +
      (f ? "<dl><dt>Gasto</dt><dd>" + money(f.net) + " de " + compactMoney(f.base) + "</dd></dl>" + meter(f.base ? f.net / f.base : 0, f.net > f.base ? "red" : "copper") : "") +
      "<dl><dt>Entrega</dt><dd>" + date(p.end) + "</dd></dl>" +
      '<div class="actions">' + (toBoard ? button("Abrir panel de la obra", "board", p.id) : button("Ver panel", "board", p.id) + button("Ver partidas y recursos", "projectView", p.id)) + (admin() && !toBoard ? button("Editar", "project", p.id) : "") + "</div></article>";
  }).join("") + '</div><p class="empty cardempty" hidden>Ninguna obra coincide con la búsqueda.</p>';
}
function siteProjects() {
  if (detailProject) {
    const p = get("projects", detailProject), bs = db.parts.filter((b) => b.p === p.id).sort(byCode);
    return head(p.name, button("Volver", "nav", "Proyectos") + button("Ver panel", "board", p.id, "primary")) +
      '<p class="crumb">' + h(p.site) + ", " + h(name("users", p.owner)) + ", del " + date(p.start) + " al " + date(p.end) + "</p>" +
      panel("Avance por partida", physicalTable(bs, today(), admin() ? costs().filter((r) => r.p === p.id) : null)) +
      panel("Historial de asignaciones", table(["Recurso", "Partida", "Asignado", "Recibido", "Por programar", "Fecha", "Responsable"], allocRows(db.alloc.filter((a) => a.p === p.id)), { empty: "No hay recursos asignados a esta obra." }));
  }
  return head("Proyectos", admin() ? button("Nuevo proyecto", "project", "", "primary") : "") +
    '<div class="searchable">' + cardSearch("Buscar obra, lugar o responsable", [{ key: "status", label: "Estado", values: ["Planificado", "En ejecución", "Finalizado"] }]) + projectCards(today(), false) + "</div>";
}

// ---------- Cronograma ----------
function scheduleState(b, cut) {
  const r = installed(b.id, cut) / b.q, e = expected(b, cut);
  return r >= 1 - 1e-9 ? "Terminada" : e === null ? "Sin programar" : cut > b.end ? "Vencida" : cut < b.start ? "Por iniciar" : r + 1e-8 < e ? "Atrasada" : "En plazo";
}
const scheduleTone = { Terminada: "green", "En plazo": "green", "Por iniciar": "none", "Sin programar": "orange", Atrasada: "orange", Vencida: "red" };
function scheduleScreen() {
  const cut = filters.cut || today(), bs = visibleParts(), dated = bs.filter((b) => b.start && b.end);
  const start = dated.map((b) => b.start).sort()[0], end = dated.map((b) => b.end).sort().pop(), span = start ? Math.max(1, days(start, end) + 1) : 1;
  const states = new Map(bs.map((b) => [b.id, scheduleState(b, cut)])), count = (s) => [...states.values()].filter((x) => x === s).length;
  const at = (d) => (100 * clamp01(days(start, d) / span)).toFixed(2);
  const bar = (b, r) => !b.start || !b.end ? "" : '<span class="gantt" data-tip="' + h(b.name + "\nDel " + date(b.start) + " al " + date(b.end) + "\nReal " + percent(r) + ", programado " + percent(expected(b, cut))) + '"><i class="' + scheduleTone[states.get(b.id)] + '" style="left:' + at(b.start) + "%;width:" + ((100 * (days(b.start, b.end) + 1)) / span).toFixed(2) + '%"><b style="width:' + 100 * clamp01(r) + '%"></b></i>' + (cut >= start && cut <= end ? '<em style="left:' + at(cut) + '%"></em>' : "") + "</span>";
  return head("Cronograma de obra", admin() ? button("Cargar Project o Excel", "goImport", "schedule", "primary") : "") +
    toolsBar([projectFilter(), finput("cut", "Fecha de corte", "date")]) +
    '<div class="stats">' + kpi("En plazo o terminadas", count("En plazo") + count("Terminada"), "De " + bs.length + " partidas") + kpi("Atrasadas", count("Atrasada"), "Avance menor al programado") + kpi("Vencidas", count("Vencida"), "Pasó la fecha de fin con saldo") + kpi("Sin programar", count("Sin programar"), "Les falta fecha de inicio y fin") + "</div>" +
    panel("Plazos y cumplimiento", (start ? '<p class="hint">La línea de tiempo va del ' + date(start) + " al " + date(end) + ". La raya vertical marca la fecha de corte.</p>" : "") +
      table([...(filters.p ? [] : ["Obra"]), "Título general", "Partida", "Fechas", "Línea de tiempo", "Programado", "Real", "Estado", ""], bs.map((b) => {
        const r = installed(b.id, cut) / b.q, e = expected(b, cut), s = states.get(b.id);
        return [...(filters.p ? [] : [h(name("projects", b.p))]), h(topTitle(b)), h(b.code) + "<br><b>" + h(b.name) + "</b>", b.start ? date(b.start) + "<br>" + date(b.end) + "<br><small>" + (days(b.start, b.end) + 1) + " días</small>" : "—", bar(b, r), e === null ? "—" : percent(e), percent(r), signal(scheduleTone[s], s), admin() ? button("Programar", "schedule", b.id) : ""];
      }), { search: "Buscar por código o partida", filters: ["Obra", "Título general", "Estado"], empty: "Carga primero el presupuesto y luego el cronograma." }));
}

// ---------- Reporte diario ----------
function dailyScreen() {
  if (!canReportProgress()) return head("Acceso restringido");
  const rows = db.daily.filter((r) => matchP(r.p) && matchD(r.d)).sort((a, b) => b.d.localeCompare(a.d));
  const totals = [...new Set(rows.map((r) => r.b))].map((id) => {
    const b = get("parts", id), n = sum(rows.filter((r) => r.b === id), (r) => r.q), all = installed(id, "9999-12-31");
    return [projectCell(b.p) + h(topTitle(b)), h(b.code) + "<br><b>" + h(b.name) + "</b>", qty(n) + " " + h(b.unit), percent(n / b.q), percent(all / b.q) + meter(all / b.q), qty(b.q - all) + " " + h(b.unit), progressSignal(all / b.q)];
  });
  return head("Reporte diario de avance", button("Registrar avance", "daily", "", "primary")) +
    toolsBar([projectFilter(), finput("from", "Desde", "date"), finput("to", "Hasta", "date")]) +
    panel("Avance del período", table(["Título general", "Partida", "Metrado del período", "% del período", "Acumulado total", "Saldo", "Semáforo"], totals, { empty: "No hay avances en este período. Usa Registrar avance para agregar el primero." })) +
    panel("Metrados ejecutados", table(["Fecha", "Partida", "Ejecutado del día", "% del día", "Acumulado al día", "% acumulado", "Responsable", "Observación", ""], rows.map((r) => {
      const b = get("parts", r.b), acc = installed(b.id, r.d);
      return [date(r.d), projectCell(r.p) + h(b.code) + "<br><b>" + h(b.name) + "</b>", qty(r.q) + " " + h(b.unit), percent(r.q / b.q), qty(acc) + " " + h(b.unit), percent(acc / b.q), h(name("users", r.by)), h(r.note), admin() || me.id === r.by ? button("Corregir", "daily", r.id) : ""];
    }), { search: "Buscar partida, observación o responsable", filters: ["Partida", "Responsable"], empty: "No hay metrados registrados en este período." }));
}
/* Verde: hay saldo. Ámbar: 90 % o más del metrado. Rojo: supera el metrado. */
const progressTone = (r) => (r > 1 + 1e-9 ? "red" : r >= 0.9 ? "orange" : "green");
const progressSignal = (r) => signal(progressTone(r), r > 1 + 1e-9 ? "Excede el metrado" : r >= 1 - 1e-9 ? "Metrado completo" : r >= 0.9 ? "Por completarse" : "Con saldo");
function progressBox(part, previous, now) {
  const r = (previous + now) / part.q, tone = progressTone(r), left = part.q - previous - now;
  return '<div class="progressbox ' + tone + '">' + trafficLight(tone) + "<div><b>" + (tone === "red" ? "Excede el metrado en " + qty(-left) + " " + h(part.unit) : "Quedan " + qty(left) + " " + h(part.unit) + " por ejecutar") + "</b>" + meter(r, tone === "green" ? "green" : tone) +
    "<dl><dt>Unidad</dt><dd>" + h(part.unit) + "</dd><dt>Metrado total</dt><dd>" + qty(part.q) + "</dd><dt>Ya ejecutado</dt><dd>" + qty(previous) + "</dd><dt>Con este registro</dt><dd>" + percent(r) + "</dd></dl></div></div>";
}

// ---------- Costo por partida ----------
const treeState = { q: "", status: "", open: new Set(), view: "Por títulos" };
const costBadge = (g, t) => { const s = costState(g, t); return signal(s.tone, (Number.isFinite(s.ratio) ? percent(s.ratio) + " · " : "") + s.label); };
function buildTree(bs, rows) {
  const spent = new Map(), done = new Map(), roots = [], index = new Map();
  for (const r of rows || []) if (r.b) spent.set(r.b, (spent.get(r.b) || 0) + r.net);
  for (const r of db.daily) done.set(r.b, (done.get(r.b) || 0) + r.q);
  const node = (p, code) => {
    const id = p + "|" + code;
    if (index.has(id)) return index.get(id);
    const n = { id, p, code, name: code ? titleName(p, code) : name("projects", p), kids: [], leaves: 0, units: new Set(), q: 0, cost: 0, spent: 0, weight: 0, done: 0 };
    index.set(id, n);
    if (!code) roots.push(n);
    else { const up = code.includes(".") ? code.slice(0, code.lastIndexOf(".")) : ""; if (up || !filters.p) node(p, up).kids.push(n); else roots.push(n); }
    return n;
  };
  for (const b of bs) {
    const code = String(b.code), leaf = { id: b.id, part: b, code, name: b.name, unit: b.unit, q: b.q, price: b.price, cost: targetCost(b), spent: spent.get(b.id) || 0, real: (done.get(b.id) || 0) / b.q };
    const up = code.includes(".") ? code.slice(0, code.lastIndexOf(".")) : "";
    const parent = up || !filters.p ? node(b.p, up) : null;
    if (parent) parent.kids.push(leaf); else roots.push(leaf);
    // Cada título absorbe metrado, unidad, costo y avance de sus partidas.
    for (let c = up; ; c = c.includes(".") ? c.slice(0, c.lastIndexOf(".")) : "") {
      if (!c && filters.p) break;
      const n = node(b.p, c);
      n.leaves++; n.units.add(b.unit); n.q += b.q; n.cost += leaf.cost; n.spent += leaf.spent; n.weight += budget(b); n.done += budget(b) * leaf.real;
      if (!c) break;
    }
  }
  for (const n of index.values()) { n.real = n.weight ? n.done / n.weight : 0; n.kids.sort(byCode); }
  return roots.sort((a, b) => byCode(a, b) || a.name.localeCompare(b.name));
}
function treeBody() {
  const bs = visibleParts(), rows = admin() ? costs().filter((r) => matchP(r.p)) : null, roots = buildTree(bs, rows), out = [];
  const statusOf = (n) => (rows ? costState(n.spent, n.cost).label : n.real >= 1 - 1e-9 ? "Terminada" : n.real > 0 ? "En ejecución" : "Sin iniciar");
  const filtering = treeState.q.trim() || treeState.status;
  const keep = (n, path = "") => {
    const text = path + " " + n.code + " " + n.name;
    if (n.part) return matchesSearch(text, treeState.q) && (!treeState.status || statusOf(n) === treeState.status);
    n.shown = n.kids.filter((k) => keep(k, text));
    return n.shown.length > 0;
  };
  let hits = 0;
  const draw = (n, level) => {
    const open = filtering || treeState.open.has(n.id), kids = n.shown || n.kids;
    if (n.part) hits++;
    const unit = n.part ? n.unit : n.units.size === 1 ? [...n.units][0] : "varias", q = n.part ? qty(n.q) : n.units.size === 1 ? qty(n.q) : "—";
    out.push('<tr class="' + (n.part ? "leaf" : "title l" + Math.min(level, 3)) + '"><td style="--l:' + level + '">' + (n.part ? "<span class=\"code\">" + h(n.code) + "</span> " + h(n.name) : '<button type="button" class="twist" data-tree="' + h(n.id) + '" aria-expanded="' + !!open + '"><i>' + (open ? "▾" : "▸") + "</i>" + (n.code ? '<span class="code">' + h(n.code) + "</span> " : "") + h(n.name) + " <small>" + n.leaves + (n.leaves === 1 ? " partida" : " partidas") + "</small></button>") + "</td><td>" + h(unit) + '</td><td class="num">' + q + "</td>" +
      (rows ? '<td class="num">' + (n.part ? money(n.price) : "") + '</td><td class="num">' + money(n.cost) + '</td><td class="num">' + money(n.spent) + '</td><td class="num">' + money(n.cost - n.spent) + "</td>" : "") + '<td class="num">' + percent(n.real) + meter(n.real) + "</td><td>" + (rows ? costBadge(n.spent, n.cost) : signal(n.real >= 1 - 1e-9 ? "green" : n.real > 0 ? "orange" : "none", statusOf(n))) + "</td>" + (rows ? "<td>" + (n.part ? button("Editar", "part", n.id) : "") + "</td>" : "") + "</tr>");
    if (!n.part && open) kids.forEach((k) => draw(k, level + 1));
  };
  roots.filter((n) => !filtering || keep(n)).forEach((n) => draw(n, 0));
  if (!out.length) return '<p class="empty">' + (bs.length ? "Ninguna partida coincide. Prueba con otra palabra o quita el filtro." : "Aún no hay partidas. Carga el presupuesto en Datos.") + "</p>";
  return '<div class="tablewrap"><table class="tree"><thead><tr><th>Título / partida</th><th>Unidad</th><th class="num">Metrado</th>' + (rows ? '<th class="num">P. unitario</th><th class="num">Costo</th><th class="num">Gasto</th><th class="num">Saldo</th>' : "") + "<th>Avance</th><th>" + (rows ? "Semáforo" : "Estado") + "</th>" + (rows ? "<th></th>" : "") + "</tr></thead><tbody>" + out.join("") + "</tbody></table></div>" +
    '<div class="pager"><span>' + (filtering ? hits + " partidas encontradas de " + bs.length : bs.length + " partidas") + "</span></div>";
}
function partsControl() {
  const bs = visibleParts(), f = admin() ? financials(today()) : null;
  const rows = f?.rows, spent = new Map();
  for (const r of rows || []) if (r.b) spent.set(r.b, (spent.get(r.b) || 0) + r.net);
  const loose = f ? f.directNet - sum(bs, (b) => spent.get(b.id) || 0) : 0;
  const statuses = admin() ? ["Dentro del costo", "Cerca del límite", "Límite alcanzado", "Sobrecosto"] : ["Sin iniciar", "En ejecución", "Terminada"];
  const views = '<div class="segmented" role="group" aria-label="Vista">' + ["Por títulos", "Lista"].map((v) => '<button type="button" data-cmd="treeView" data-id="' + v + '" aria-pressed="' + (treeState.view === v) + '">' + v + "</button>").join("") + "</div>";
  const list = () => admin() ? table([...(filters.p ? [] : ["Obra"]), "Título general", "Partida", "Unidad", "Metrado", "P. unitario", "Costo", "Gasto", "Saldo", "Semáforo", ""], bs.map((b) => {
      const g = spent.get(b.id) || 0, t = targetCost(b);
      return [...(filters.p ? [] : [h(name("projects", b.p))]), h(topTitle(b)), h(b.code) + "<br><b>" + h(b.name) + "</b>", h(b.unit), qty(b.q), money(b.price), money(t), money(g), money(t - g), costBadge(g, t), button("Editar", "part", b.id)];
    }), { search: "Buscar por código, partida o título", filters: ["Obra", "Título general", "Unidad", "Semáforo"] }) : physicalTable(bs, today());
  return head(admin() ? "Costo por partida" : "Partidas de la obra", admin() ? button("Cargar presupuesto", "goImport", "parts") + button("Pegar desde Excel", "bulk") + button("Nueva partida", "part", "", "primary") : "") +
    toolsBar([projectFilter()]) +
    (f ? '<div class="stats">' + kpi("Costo directo", money(f.direct), bs.length + " partidas") + kpi("Gasto en partidas", money(f.directNet - loose), f.direct ? percent((f.directNet - loose) / f.direct) + " del costo directo" : "Sin presupuesto", f.direct ? meter((f.directNet - loose) / f.direct, "copper") : "") + kpi("Con sobrecosto", bs.filter((b) => (spent.get(b.id) || 0) > targetCost(b)).length, "Partidas que superan su costo") + kpi("Gasto sin partida", money(loose), "Directo, por asignar a una partida") + "</div>" : "") +
    panel(admin() ? "Ejecución del costo" : "Ejecución física", '<div class="row viewrow">' + views + "</div>" + (treeState.view === "Lista" ? list() :
      '<div class="tabletools"><label class="searchbox"><span class="sr">Buscar</span><input type="search" data-treesearch placeholder="Buscar por código, partida o título" value="' + h(treeState.q) + '"></label><label class="facet"><span>Semáforo</span><select data-treestatus>' + selectOptions(simple(statuses), treeState.status, "Todos") + '</select></label><button type="button" data-treeall="1">Abrir todo</button><button type="button" data-treeall="">Cerrar todo</button></div><div id="tree">' + treeBody() + "</div>"));
}
const redrawTree = () => { const n = $("#tree"); if (n) n.innerHTML = treeBody(); };
document.addEventListener("input", (e) => { if (e.target.matches?.("[data-treesearch]")) { treeState.q = e.target.value; redrawTree(); } });
document.addEventListener("change", (e) => { if (e.target.matches?.("[data-treestatus]")) { treeState.status = e.target.value; redrawTree(); } });
document.addEventListener("click", (e) => {
  const t = e.target.closest?.("[data-tree],[data-treeall]");
  if (!t) return;
  if (t.dataset.tree) {
    treeState.open.has(t.dataset.tree) ? treeState.open.delete(t.dataset.tree) : treeState.open.add(t.dataset.tree);
    redrawTree();
    $('[data-tree="' + CSS.escape(t.dataset.tree) + '"]')?.focus();
    return;
  }
  treeState.open.clear();
  if (t.dataset.treeall) for (const b of visibleParts()) for (let c = String(b.code); c; ) { c = c.includes(".") ? c.slice(0, c.lastIndexOf(".")) : ""; treeState.open.add(b.p + "|" + c); }
  redrawTree();
});
async function boardAction(cmd, id) {
  if (cmd === "board" || cmd === "boardAll") {
    if (id && !allowed(id)) return true;
    const cut = filters.cut;
    page = "Resumen"; detailProject = ""; filters = { p: id || "", ...(cut ? { cut } : {}) };
    render(); scrollTo(0, 0);
    return true;
  }
  if (cmd === "goFinance") { ensureAdmin(); const p = filters.p; navigate("Administración"); financeTab = id; filters.p = p; body(); return true; }
  if (cmd === "goImport") { ensureAdmin(); const p = filters.p; navigate("Datos"); Transfer.preset(id, p); render(); return true; }
  if (cmd === "treeView") { treeState.view = id; body(); return true; }
  return false;
}
