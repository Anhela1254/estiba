"use strict";
function upgradeManagement(data) {
  let changed = false;
  for (const k of ["daily", "requests", "invoices", "receipts"])
    if (!Array.isArray(data[k])) {
      data[k] = [];
      changed = true;
    }
  return changed;
}
function dayShift(day, offset) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}
function days(a, b) {
  return Math.round(
    (Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000,
  );
}
function seedManagement(data) {
  upgradeManagement(data);
  const d = today(),
    ago = (n) => dayShift(d, -n),
    after = (n) => dayShift(d, n);
  const p = "demo-pabellon";
  data.projects.unshift({
    id: p,
    name: "Pabellón Industrial Norte",
    site: "Lima · Lurín",
    owner: "user",
    storekeeper: "store",
    start: ago(6),
    end: after(88),
    status: "En ejecución",
  });
  data.projects[1].storekeeper = "store";
  const bs = [
    ["c1", "01.01", "Concreto de cimentación", "m³", 60, 320, ago(6), after(3)],
    [
      "c2",
      "02.01",
      "Estructura metálica",
      "kg",
      88000,
      8.5,
      after(4),
      after(58),
    ],
    [
      "c3",
      "03.01",
      "Cobertura industrial",
      "m²",
      2410,
      80,
      after(59),
      after(88),
    ],
  ];
  data.parts.push(
    ...bs.map(([id, code, name, unit, q, price, start, end]) => ({
      id,
      code,
      name,
      unit,
      q,
      price,
      start,
      end,
      p,
    })),
  );
  for (const [dt, q] of [
    [ago(4), 12],
    [ago(2), 10],
    [d, 8],
  ])
    data.daily.push({
      id: uid(),
      p,
      b: "c1",
      d: dt,
      q,
      note: "Vaciado en zapatas del eje A",
      by: "user",
    });
  data.expenses.push(
    {
      id: "jornal-demo",
      p,
      b: "c1",
      d,
      cat: "Personal",
      sub: "Cuadrilla de concreto",
      who: "Cuadrilla A",
      detail: "Jornales de cimentación",
      amount: 1800,
    },
    {
      id: "impuesto-demo",
      p,
      b: "c1",
      d: ago(1),
      cat: "Impuestos",
      sub: "Tributos de obra",
      who: "Administración",
      detail: "Pago tributario registrado",
      amount: 480,
    },
  );
  data.items.push({
    id: "concreto-demo",
    name: "Concreto premezclado",
    type: "Material",
    group: "Concreto",
    unit: "m³",
    min: 2,
  });
  data.moves.push({
    id: "compra-demo",
    i: "concreto-demo",
    q: 52,
    cost: 270,
    kind: "Ingreso",
    p,
    b: "c1",
    d: ago(5),
    by: "store",
    note: "Recepción de concreto premezclado",
    who: "Concretos del Sur",
  });
  data.requests.push({
    id: "req-demo",
    p,
    b: "c1",
    i: "i2",
    q: 12,
    need: after(2),
    d,
    by: "store",
    priority: "Alta",
    note: "Amarre de refuerzo",
    status: "Pendiente",
  });
}
const percent = (x) => qty(Math.round(x * 1000) / 10) + " %";
function installed(id, cut) {
  return sum(
    db.daily.filter((x) => x.b === id && x.d <= cut),
    (x) => x.q,
  );
}
function expected(b, cut) {
  if (!b.start || !b.end) return null;
  return Math.max(
    0,
    Math.min(1, (days(b.start, cut) + 1) / (days(b.start, b.end) + 1)),
  );
}
function progress(bs, cut) {
  const total = sum(bs, budget);
  const ready =
    total > 0 && bs.filter((b) => budget(b) > 0).every((b) => b.start && b.end);
  return {
    real: total
      ? sum(bs, (b) => (budget(b) * installed(b.id, cut)) / b.q) / total
      : 0,
    plan: ready ? sum(bs, (b) => budget(b) * expected(b, cut)) / total : null,
    total,
  };
}
function targetCost(b) {
  return b.cap ?? budget(b);
}
function costState(spent, base) {
  const ratio = base ? spent / base : spent ? Infinity : 0;
  const [tone, label] =
    ratio > 1
      ? ["red", "Sobrecosto"]
      : ratio === 1
        ? ["orange", "Límite alcanzado"]
        : ratio >= 0.8
          ? ["orange", "Cerca del límite"]
          : ["green", "Dentro del costo"];
  return { tone, label, ratio };
}
function signal(tone, label) {
  return '<span class="signal ' + tone + '"><i></i>' + h(label) + "</span>";
}
function costBadge(g, t) {
  const s = costState(g, t);
  return signal(
    s.tone,
    (Number.isFinite(s.ratio) ? percent(s.ratio) + " · " : "") + s.label,
  );
}
function curve(bs, cut) {
  if (!bs.length)
    return '<p class="empty">Agrega partidas para ver la curva de avance.</p>';
  const dates = [
    ...bs.map((b) => b.start).filter(Boolean),
    ...db.daily.filter((r) => bs.some((b) => b.id === r.b)).map((r) => r.d),
    cut,
  ].sort();
  const start = dates[0],
    end = [...bs.map((b) => b.end).filter(Boolean), cut].sort().pop(),
    span = Math.max(1, days(start, end));
  const actualEnd = Math.min(span, days(start, cut)),
    x = (t) => 48 + (480 * t) / span,
    y = (n) => 146 - 116 * n;
  const path = (max, mode) => {
    const ds = new Set([0, max]);
    for (let i = 1; i < 60; i++) ds.add(Math.round((i * max) / 60));
    for (const r of db.daily) {
      const n = days(start, r.d);
      if (n >= 0 && n <= max) {
        ds.add(n);
        if (n) ds.add(n - 1);
      }
    }
    return [...ds]
      .sort((a, b) => a - b)
      .map((t, i) => {
        const v = progress(bs, dayShift(start, t))[mode];
        return v === null
          ? ""
          : (i ? "L" : "M") + x(t).toFixed(2) + " " + y(v).toFixed(2);
      })
      .join(" ");
  };
  const grid = [0, 0.25, 0.5, 0.75, 1]
    .map(
      (n) =>
        '<path d="M48 ' +
        y(n) +
        'h480" stroke="#dbe3e9"/><text x="40" y="' +
        (y(n) + 4) +
        '" text-anchor="end">' +
        Math.round(n * 100) +
        "%</text>",
    )
    .join("");
  return (
    '<div class="legend"><span>● Real</span><span>┄ Programado</span></div><svg class="curve" viewBox="0 0 555 180" role="img" aria-label="Avance acumulado real y programado a lo largo del plazo">' +
    grid +
    '<path d="' +
    path(span, "plan") +
    '" stroke="#ae681f" stroke-width="3" stroke-dasharray="5 4" fill="none"/><path d="' +
    path(actualEnd, "real") +
    '" stroke="#133a52" stroke-width="3.5" fill="none"/><circle cx="' +
    x(actualEnd) +
    '" cy="' +
    y(progress(bs, cut).real) +
    '" r="4" fill="#133a52"/><text x="48" y="170">' +
    date(start) +
    '</text><text x="528" y="170" text-anchor="end">' +
    date(end) +
    "</text></svg>"
  );
}
function siteDashboard() {
  const cut = filters.cut || today(),
    bs = db.parts.filter((b) => matchP(b.p)),
    v = progress(bs, cut),
    unfinished = bs.filter(
      (b) => b.end && b.end < cut && installed(b.id, cut) + 1e-8 < b.q,
    ),
    missing = bs.filter((b) => !b.start || !b.end),
    delta = v.plan === null ? "—" : qty((v.real - v.plan) * 100) + " pp";
  return (
    head(
      "Seguimiento de obra",
      !canReportProgress()
        ? ""
        : button("Registrar avance", "daily", "", "primary"),
    ) +
    toolsBar([projectFilter(), finput("cut", "Fecha de corte", "date")]) +
    '<div class="stats">' +
    metric(
      "Avance físico real",
      v.total ? percent(v.real) : "—",
      "Por metrado ejecutado y peso de partida",
    ) +
    metric(
      "Avance programado",
      v.plan === null ? "—" : percent(v.plan),
      "Según cronograma a la fecha de corte",
    ) +
    metric("Desviación", delta, "Real menos programado") +
    metric(
      "Partidas vencidas",
      unfinished.length,
      "Con saldo pendiente de ejecución",
    ) +
    '</div><div class="split">' +
    panel("Curva de avance físico", curve(bs, cut)) +
    panel(
      "Control de plazos",
      '<div class="line">Con plazo vencido<b>' +
        unfinished.length +
        '</b></div><div class="line">Sin cronograma<b>' +
        missing.length +
        '</b></div><div class="line">Partidas terminadas<b>' +
        bs.filter((b) => installed(b.id, cut) >= b.q).length +
        "</b></div>" +
        button("Revisar cronograma", "nav", "Cronograma"),
    ) +
    "</div>" +
    panel("Aporte de cada partida", physicalTable(bs, cut)) +
    (admin() ? requestAlertPanel() : "")
  );
}
function physicalTable(bs, cut) {
  return table(
    [
      "Obra / partida",
      "Meta",
      "Ejecutado",
      "Avance de partida",
      "Peso en su obra",
      "Aporte a su obra",
    ],
    bs.map((b) => {
      const total = sum(
          db.parts.filter((x) => x.p === b.p),
          budget,
        ),
        r = installed(b.id, cut) / b.q,
        w = total ? budget(b) / total : 0;
      return [
        h(name("projects", b.p)) + "<br><b>" + h(b.name) + "</b>",
        qty(b.q) + " " + h(b.unit),
        qty(installed(b.id, cut)) + " " + h(b.unit),
        percent(r),
        total ? percent(w) : "—",
        total ? qty(r * w * 100) + " pp" : "—",
      ];
    }),
  );
}
function siteProjects() {
  if (detailProject) {
    const p = get("projects", detailProject);
    return (
      head(p.name, button("Volver", "nav", "Proyectos")) +
      "<p>" +
      h(p.site) +
      " · " +
      h(name("users", p.owner)) +
      " · " +
      date(p.start) +
      " – " +
      date(p.end) +
      "</p>" +
      panel(
        "Avance por partida",
        physicalTable(
          db.parts.filter((b) => b.p === p.id),
          today(),
        ),
      ) +
      panel(
        "Historial de asignaciones",
        table(
          [
            "Recurso",
            "Partida",
            "Asignado",
            "Recibido",
            "Por programar",
            "Fecha",
            "Responsable",
          ],
          allocRows(db.alloc.filter((a) => a.p === p.id)),
        ),
      )
    );
  }
  return (
    head(
      "Proyectos",
      admin() ? button("Nuevo proyecto", "project", "", "primary") : "",
    ) +
    '<div class="cards">' +
    projects()
      .map(
        (p) =>
          '<article class="card">' +
          pill(p.status) +
          "<h3>" +
          h(p.name) +
          "</h3><p>" +
          h(p.site) +
          '</p><div class="line">Avance real<b>' +
          percent(
            progress(
              db.parts.filter((b) => b.p === p.id),
              today(),
            ).real,
          ) +
          '</b></div><div class="line">Plazo<b>' +
          date(p.end) +
          '</b></div><div class="actions">' +
          button("Ver obra", "projectView", p.id) +
          (admin() ? button("Editar", "project", p.id) : "") +
          "</div></article>",
      )
      .join("") +
    "</div>"
  );
}
function scheduleScreen() {
  const cut = filters.cut || today(),
    bs = db.parts.filter((b) => matchP(b.p));
  return (
    head("Cronograma de obra") +
    toolsBar([projectFilter(), finput("cut", "Fecha de corte", "date")]) +
    panel(
      "Plazos y cumplimiento",
      table(
        [
          "Obra / partida",
          "Inicio",
          "Fin",
          "Plazo",
          "Programado",
          "Real",
          "Estado",
          "",
        ],
        bs.map((b) => {
          const r = installed(b.id, cut) / b.q,
            e = expected(b, cut);
          const status =
            r >= 1
              ? "Terminada"
              : e === null
                ? "Sin programar"
                : cut > b.end
                  ? "Vencida"
                  : cut < b.start
                    ? "Por iniciar"
                    : r + 1e-8 < e
                      ? "Atrasada"
                      : "En plazo";
          return [
            h(name("projects", b.p)) + "<br><b>" + h(b.name) + "</b>",
            b.start ? date(b.start) : "—",
            b.end ? date(b.end) : "—",
            b.start ? days(b.start, b.end) + 1 + " días" : "—",
            e === null ? "—" : percent(e),
            percent(r),
            signal(
              ["Atrasada", "Vencida"].includes(status)
                ? "red"
                : status === "Sin programar"
                  ? "orange"
                  : "green",
              status,
            ),
            admin() ? button("Programar", "schedule", b.id) : "",
          ];
        }),
      ),
    )
  );
}
function dailyScreen() {
  if (!canReportProgress()) return head("Acceso restringido");
  const rows = db.daily
    .filter((r) => matchP(r.p) && matchD(r.d))
    .sort((a, b) => b.d.localeCompare(a.d));
  const totals = [...new Set(rows.map((r) => r.b))].map((id) => {
    const b = get("parts", id),
      n = sum(
        rows.filter((r) => r.b === id),
        (r) => r.q,
      );
    return [
      h(name("projects", b.p)),
      h(b.name),
      qty(n) + " " + h(b.unit),
      percent(n / b.q),
    ];
  });
  return (
    head(
      "Reporte diario de avance",
      !canReportProgress()
        ? ""
        : button("Registrar avance", "daily", "", "primary"),
    ) +
    toolsBar([
      projectFilter(),
      finput("from", "Desde", "date"),
      finput("to", "Hasta", "date"),
    ]) +
    panel(
      "Avance del período seleccionado",
      table(
        ["Obra", "Partida", "Metrado del período", "% de la partida"],
        totals,
      ),
    ) +
    panel(
      "Metrados ejecutados",
      table(
        [
          "Fecha",
          "Obra / partida",
          "Ejecutado del día",
          "% del día",
          "Acumulado al día",
          "% acumulado",
          "Responsable",
          "Observación",
          "",
        ],
        rows.map((r) => {
          const b = get("parts", r.b),
            acc = installed(b.id, r.d);
          return [
            date(r.d),
            h(name("projects", r.p)) + "<br>" + h(b.name),
            qty(r.q) + " " + h(b.unit),
            percent(r.q / b.q),
            qty(acc) + " " + h(b.unit),
            percent(acc / b.q),
            h(name("users", r.by)),
            h(r.note),
            admin() || me.id === r.by ? button("Corregir", "daily", r.id) : "",
          ];
        }),
      ),
    )
  );
}
function partsControl() {
  const bs = db.parts.filter((b) => matchP(b.p));
  return (
    head(
      "Partidas de proyecto",
      admin()
        ? button("Importar presupuesto", "bulk") +
            button("Nueva partida", "part", "", "primary")
        : "",
    ) +
    toolsBar([projectFilter()]) +
    panel(
      admin()
        ? "Ejecución del costo por partida"
        : "Ejecución física por partida",
      admin()
        ? table(
            [
              "Código / partida",
              "Proyecto",
              "Metrado",
              "Precio unitario",
              "Costo establecido",
              "Gasto acumulado",
              "Saldo",
              "Consumo del costo",
              "",
            ],
            bs.map((b) => {
              const g = sum(
                  costs().filter((c) => c.b === b.id),
                  (c) => c.amount,
                ),
                t = targetCost(b);
              return [
                h(b.code) + "<br><b>" + h(b.name) + "</b>",
                h(name("projects", b.p)),
                qty(b.q) + " " + h(b.unit),
                money(b.price),
                money(t),
                money(g),
                money(t - g),
                costBadge(g, t),
                button("Editar", "part", b.id),
              ];
            }),
          )
        : physicalTable(bs, today()),
    )
  );
}
function tabs(labels, selected, cmd) {
  return (
    '<nav class="tabs" aria-label="Secciones">' +
    labels
      .map((k) => button(k, cmd, k, k === selected ? "selected" : ""))
      .join("") +
    "</nav>"
  );
}
function tabPage(title, nav, content) {
  return '<div class="module-title">' + h(title) + "</div>" + nav + content;
}
function warehouse() {
  if (!canManageWarehouse()) return head("Acceso restringido");
  const sections = {
    Existencias: inventory,
    Movimientos: movements,
    Entregas: deliveries,
    Requerimientos: requestScreen,
    Facturas: gallery,
    Documentos: documents,
  };
  return tabPage(
    "Almacén",
    tabs(Object.keys(sections), warehouseTab, "warehouseTab"),
    (sections[warehouseTab] || sections.Existencias)(),
  );
}
function pending() {
  return db.requests.filter((r) => r.status === "Pendiente" && allowed(r.p));
}
function alertButton() {
  const n = pending().length;
  return button(
    "Requerimientos · " + n,
    "requestInbox",
    "",
    n ? "inbox has" : "inbox",
  );
}
function requestAlertPanel() {
  const rows = pending();
  return panel(
    "Requerimientos pendientes de compra",
    rows.length
      ? table(
          ["Obra", "Recurso", "Cantidad", "Necesario el", "Prioridad", ""],
          rows
            .slice()
            .reverse()
            .slice(0, 5)
            .map((r) => [
              h(name("projects", r.p)),
              h(name("items", r.i)),
              qty(r.q) + " " + h(get("items", r.i).unit),
              date(r.need),
              h(r.priority),
              button("Atender", "requestInbox"),
            ]),
        )
      : '<p class="empty">No hay requerimientos pendientes.</p>',
  );
}
function requestScreen() {
  return (
    head(
      "Requerimientos de compra",
      canManageWarehouse() ? button("Nuevo requerimiento", "request", "", "primary") : "",
    ) +
    toolsBar([
      projectFilter(),
      fselect(
        "status",
        "Estado",
        simple(["Pendiente", "Comprado", "Rechazado"]),
      ),
    ]) +
    panel(
      "Solicitudes del almacén",
      table(
        [
          "Solicitud",
          "Obra / partida",
          "Recurso",
          "Cantidad",
          "Necesario el",
          "Prioridad",
          "Estado",
          "Detalle",
          "",
        ],
        db.requests
          .filter(
            (r) =>
              matchP(r.p) && (!filters.status || r.status === filters.status),
          )
          .slice()
          .reverse()
          .map((r) => [
            date(r.d) + "<br>" + h(name("users", r.by)),
            h(name("projects", r.p)) + "<br>" + h(name("parts", r.b)),
            h(name("items", r.i)),
            qty(r.q) + " " + h(get("items", r.i).unit),
            date(r.need),
            h(r.priority),
            pill(r.status),
            h(r.note) +
              (r.reason ? "<br>" + h(r.reason) : "") +
              (r.decision
                ? "<br><small>" +
                  date(r.decision) +
                  " · " +
                  h(name("users", r.manager)) +
                  "</small>"
                : ""),
            canManageWarehouse() && r.status === "Pendiente"
              ? button("Registrar compra e ingreso", "buy", r.id) +
                (admin() ? button("Rechazar", "reject", r.id) : "")
              : "",
          ]),
      ),
    )
  );
}
function financialControl() {
  if (!admin()) return "";
  const sections = {
    Indicadores: financeOverview,
    Gastos: expenseScreen,
    Ingresos: incomeScreen,
    "Reportes Excel": reports,
  };
  return tabPage(
    "Administración de obra · Acceso gerencial",
    tabs(Object.keys(sections), financeTab, "financeTab"),
    (sections[financeTab] || sections.Indicadores)(),
  );
}
function spendingChart(entries, cut) {
  const daysInView = Array.from({ length: 7 }, (_, i) => dayShift(cut, i - 6));
  const values = daysInView.map((d) =>
    sum(
      entries.filter((e) => e.d === d),
      (e) => e.amount,
    ),
  );
  const max = Math.max(1, ...values);
  return (
    '<div class="spendChart">' +
    values
      .map(
        (v, i) =>
          "<div><small>" +
          date(daysInView[i]).slice(0, 5) +
          '</small><span><i style="width:' +
          (100 * v) / max +
          '%"></i></span><b>' +
          money(v) +
          "</b></div>",
      )
      .join("") +
    "</div>"
  );
}
function contractualBudgetPanel() {
  const rows = projects().filter((p) => matchP(p.id) && p.budgetSummary && typeof p.budgetSummary === "object");
  if (!rows.length) return "";
  const amount = (s, key) => Number.isFinite(Number(s[key])) && s[key] !== null && s[key] !== "" ? money(Number(s[key])) : "—";
  return panel("Presupuesto contractual del documento", table(
    ["Obra", "Costo directo", "Gastos generales", "Utilidad", "Subtotal", "IGV", "Total del documento"],
    rows.map((p) => { const s = p.budgetSummary; return [h(p.name), amount(s, "directo"), amount(s, "generales"), amount(s, "utilidad"), amount(s, "subtotal"), amount(s, "igv"), '<b>' + amount(s, "total") + '</b>']; })
  ) + '<p class="hint">El costo directo corresponde a las partidas. Los gastos generales, la utilidad y el IGV muestran la composición del presupuesto contractual; no se suman a los gastos reales hasta registrar los pagos que correspondan.</p>');
}
function financeOverview() {
  const cut = filters.cut || today(),
    bs = db.parts.filter((b) => matchP(b.p)),
    gs = costs().filter((c) => matchP(c.p) && c.d <= cut);
  const total = sum(bs, targetCost),
    g = sum(gs, (x) => x.amount),
    earned = sum(bs, (b) => (targetCost(b) * installed(b.id, cut)) / b.q),
    inc = sum(
      db.receipts.filter((r) => matchP(r.p) && r.d <= cut),
      (x) => x.amount,
    );
  const series = cats.map((c) => {
    const group = gs.filter((x) => x.cat === c),
      acc = sum(group, (x) => x.amount);
    return [
      h(c),
      money(
        sum(
          group.filter((x) => x.d === cut),
          (x) => x.amount,
        ),
      ),
      money(
        sum(
          group.filter((x) => x.d.slice(0, 7) === cut.slice(0, 7)),
          (x) => x.amount,
        ),
      ),
      money(acc),
      g ? percent(acc / g) : "—",
    ];
  });
  const over = bs
    .map((b) => [
      b,
      sum(
        gs.filter((x) => x.b === b.id),
        (x) => x.amount,
      ),
    ])
    .filter(([b, g]) => g > targetCost(b));
  return (
    head(
      "Control administrativo",
      button("Registrar gasto", "expense", "", "primary"),
    ) +
    toolsBar([projectFilter(), finput("cut", "Corte financiero", "date")]) +
    '<div class="stats">' +
    metric(
      "Costo presupuestado",
      money(total),
      "Suma de costos objetivo por partida",
    ) +
    metric(
      "Gasto del día",
      money(
        sum(
          gs.filter((x) => x.d === cut),
          (x) => x.amount,
        ),
      ),
      date(cut),
    ) +
    metric("Gasto acumulado", money(g), "Hasta la fecha de corte") +
    metric(
      "Saldo presupuestal",
      money(total - g),
      total
        ? percent((total - g) / total) + " del presupuesto"
        : "Sin presupuesto",
    ) +
    "</div>" +
    contractualBudgetPanel() +
    '<div class="split">' +
    panel(
      "Gastos por categoría",
      table(["Concepto", "Día", "Mes al corte", "Acumulado", "Peso"], series),
    ) +
    panel(
      "Ruta de gastos",
      '<div class="line">Ejecución presupuestal<b>' +
        costBadge(g, total) +
        '</b></div><div class="line">Valor del avance ejecutado<b>' +
        money(earned) +
        '</b></div><div class="line">Valor ejecutado menos gasto<b>' +
        money(earned - g) +
        '</b></div><div class="line">Ingresos cobrados<b>' +
        money(inc) +
        '</b></div><div class="line">Ingresos menos gastos<b>' +
        money(inc - g) +
        "</b></div>",
    ) +
    "</div>" +
    panel("Gasto diario de los últimos siete días", spendingChart(gs, cut)) +
    panel(
      "Partidas con sobrecosto",
      over.length
        ? table(
            ["Proyecto", "Partida", "Presupuesto", "Gasto", "Exceso"],
            over.map(([b, g]) => [
              h(name("projects", b.p)),
              h(b.name),
              money(targetCost(b)),
              money(g),
              signal("red", money(g - targetCost(b))),
            ]),
          )
        : '<p class="empty">Ninguna partida supera su costo a este corte.</p>',
    ) +
    panel(
      "Detalle por tipo de material, equipo o servicio",
      table(
        ["Categoría", "Tipo", "Gasto acumulado"],
        [...new Set(gs.map((x) => JSON.stringify([x.cat, x.sub])))].map((k) => {
          const [c, s] = JSON.parse(k);
          return [
            h(c),
            h(s),
            money(
              sum(
                gs.filter((x) => x.cat === c && x.sub === s),
                (x) => x.amount,
              ),
            ),
          ];
        }),
      ),
    )
  );
}
function incomeScreen() {
  return (
    head(
      "Ingresos de obra",
      button("Registrar ingreso", "income", "", "primary"),
    ) +
    toolsBar([
      projectFilter(),
      finput("from", "Desde", "date"),
      finput("to", "Hasta", "date"),
    ]) +
    panel(
      "Cobros registrados",
      table(
        ["Fecha", "Proyecto", "Cliente", "Concepto", "Importe"],
        db.receipts
          .filter((r) => matchP(r.p) && matchD(r.d))
          .map((r) => [
            date(r.d),
            h(name("projects", r.p)),
            h(r.who),
            h(r.detail),
            money(r.amount),
          ]),
      ),
    )
  );
}
function invoiceFields() {
  return (
    field("invoice", "N.º de factura o comprobante", { required: false }) +
    field("photo", "Comprobante (JPG, PNG, WebP o PDF, hasta 5 MB)", {
      type: "file",
      required: false,
      wide: true,
      extra: 'accept="image/jpeg,image/png,image/webp,application/pdf"',
    })
  );
}
async function addInvoice(v, kind, ref, p) {
  const file = v.photo,
    num = v.invoice;
  delete v.photo;
  delete v.invoice;
  if (!file?.size && !num) return;
  check(
    file?.size && num,
    "Para adjuntar un sustento, indica el número y selecciona el archivo.",
  );
  check(
    file.size <= 5 * 1024 * 1024 &&
      ["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type),
    "Usa una imagen JPG, PNG, WebP o un PDF de hasta 5 MB.",
  );
  const data = await new Promise((res, rej) => {
    const reader = new FileReader();
    reader.onload = () => res(reader.result);
    reader.onerror = () => rej(Error("No se pudo leer el comprobante."));
    reader.readAsDataURL(file);
  });
  db.invoices.push({
    id: uid(),
    kind,
    ref,
    p,
    num,
    data,
    mime: file.type,
    filename: file.name,
    d: v.d || today(),
    by: me.id,
  });
}
function evidenceRows() {
  return [
    ...(canManageWarehouse() ? db.moves.filter((x) => x.p).map((x) => ({
      ...x, kind: "move", label: x.kind + " de almacén · " + name("items", x.i),
    })) : []),
    ...db.expenses.filter((x) => admin() || (coordinator() && x.by === me.id && x.paymentSource === "Caja")).map((x) => ({
      ...x, kind: "expense", label: "Gasto · " + x.detail,
    })),
    ...(admin() ? db.receipts.map((x) => ({ ...x, kind: "income", label: "Ingreso económico · " + x.detail })) : []),
  ].filter((x) => allowed(x.p));
}
function invoiceIsPdf(i) { return i.mime === "application/pdf" || String(i.data || "").startsWith("data:application/pdf;"); }
function invoiceSafeUrl(i) {
  const url = String(i.data || i.url || "");
  return /^(data:(image\/(jpeg|png|webp)|application\/pdf);base64,|https:\/\/)/.test(url) ? url : "";
}
function gallery() {
  const rows = evidenceRows().filter((x) => matchP(x.p) && matchD(x.d)),
    docs = db.invoices.filter((i) =>
      rows.some((r) => r.kind === i.kind && r.id === i.ref),
    );
  return (
    head("Facturas y comprobantes") +
    toolsBar([
      projectFilter(),
      finput("from", "Desde", "date"),
      finput("to", "Hasta", "date"),
    ]) +
    panel(
      "Facturas y comprobantes",
      docs.length
        ? '<div class="photos">' +
            docs
              .map(
                (i) =>
                  '<figure><button data-cmd="photoView" data-id="' +
                  h(i.id) +
                  '">' +
                  (invoiceIsPdf(i) ? '<span class="invoice-pdf">PDF<br>Ver comprobante</span>' : '<img src="' + h(invoiceSafeUrl(i)) + '" alt="Factura ' + h(i.num) + '">') +
                  '</button><figcaption><b>' +
                  h(i.num) +
                  "</b><br>" +
                  h(
                    rows.find((r) => r.id === i.ref && r.kind === i.kind).label,
                  ) +
                  "<br>" +
                  h(name("projects", i.p)) +
                  " · " +
                  date(i.d) +
                  "</figcaption></figure>",
              )
              .join("") +
            "</div>"
        : '<p class="empty">Aún no hay comprobantes para este filtro.</p>',
    ) +
    panel(
      "Operaciones y sustentos",
      table(
        ["Fecha", "Obra", "Operación", "Comprobante", ""],
        rows
          .sort((a, b) => b.d.localeCompare(a.d))
          .map((r) => {
            const inv = docs.filter((x) => x.kind === r.kind && x.ref === r.id);
            return [
              date(r.d),
              h(name("projects", r.p)),
              h(r.label),
              inv.length
                ? inv.map((x) => h(x.num)).join(", ")
                : signal("orange", "Sin sustento"),
              button("Adjuntar comprobante", "attachInvoice", r.kind + "|" + r.id),
            ];
          }),
      ),
    )
  );
}
function validDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return false;
  const value = new Date(date + "T12:00:00Z");
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
}
async function managerAction(cmd, id) {
  if (cmd === "warehouseTab" || cmd === "financeTab") {
    if (cmd === "financeTab") {
      ensureAdmin();
      financeTab = id;
    } else {
      check(canManageWarehouse(), "Tu perfil no tiene acceso al almacén.");
      warehouseTab = id;
    }
    filters = {};
    body();
    return true;
  }
  if (cmd === "requestInbox") {
    ensureAdmin();
    navigate("Almacén");
    warehouseTab = "Requerimientos";
    filters = { status: "Pendiente" };
    body();
    return true;
  }
  if (cmd === "schedule") {
    ensureAdmin();
    const b = get("parts", id),
      p = get("projects", b.p);
    popup(
      "Programar partida",
      fieldDate("start", "Inicio programado", b.start || p.start) +
        fieldDate("end", "Fin programado", b.end || p.end),
      (v) => {
        ensureAdmin();
        const current = get("parts", id),
          pr = get("projects", current.p);
        check(
          validDate(v.start) &&
            validDate(v.end) &&
            v.start <= v.end &&
            v.start >= pr.start &&
            v.end <= pr.end,
          "El plazo de la partida debe estar dentro de las fechas del proyecto.",
        );
        Object.assign(current, v);
        return "Cronograma · " + current.name;
      },
      null,
      b.name + " · Plazo de obra del " + date(p.start) + " al " + date(p.end),
    );
    return true;
  }
  if (cmd === "daily") {
    check(
      canReportProgress(),
      "El registro de avances corresponde al coordinador o a gerencia.",
    );
    const prev = id ? get("daily", id) : null;
    if (prev)
      check(
        allowed(prev.p) && (admin() || prev.by === me.id),
        "Reporte fuera de tu perfil.",
      );
    const b = prev ? get("parts", prev.b) : null;
    popup(
      prev ? "Corregir reporte diario" : "Registrar avance diario",
      (prev
        ? '<p class="wide">' +
          h(name("projects", prev.p)) +
          " · " +
          h(b.name) +
          "</p>"
        : projectField() + partField()) +
        fieldDate("d", "Fecha de ejecución", prev?.d) +
        fieldNum("q", "Metrado ejecutado en el día", prev?.q, 0.001, ".001") +
        '<p id="previewProgress" class="wide hint"></p>' +
        field("note", "Trabajo ejecutado / observaciones", {
          type: "textarea",
          wide: true,
          value: prev?.note,
        }),
      (v) => {
        check(canReportProgress(), "Se requiere perfil de coordinador o gerente.");
        const p = prev?.p || v.p,
          bid = prev?.b || v.b,
          part = get("parts", bid);
        check(validP(p, bid), "Selecciona una partida.");
        check(
          !prev || admin() || get("daily", id).by === me.id,
          "Reporte fuera de tu perfil.",
        );
        check(
          validDate(v.d) && v.d <= today() && v.d >= get("projects", p).start,
          "La fecha debe estar entre el inicio de la obra y hoy.",
        );
        check(
          !db.daily.some((r) => r.id !== id && r.b === bid && r.d === v.d),
          "Esta partida ya tiene reporte para esa fecha. Usa Corregir.",
        );
        const cum =
          sum(
            db.daily.filter((r) => r.b === bid && r.id !== id),
            (r) => r.q,
          ) + Number(v.q);
        check(
          v.note && Number.isFinite(Number(v.q)) && Number(v.q) > 0 && cum <= part.q + 1e-8,
          "Revisa la descripción y el saldo por ejecutar.",
        );
        saveRow("daily", id, {
          p,
          b: bid,
          d: v.d,
          q: +v.q,
          note: v.note,
          by: prev?.by || me.id,
        });
        return "Reporte diario · " + part.name;
      },
      () => {
        if (!prev) bindParts();
        const show = () => {
          const part = b || get("parts", value("b"));
          if (!part) {
            $("#previewProgress").textContent =
              "Selecciona una partida para ver su unidad y saldo.";
            return;
          }
          const prevQty = sum(
            db.daily.filter((r) => r.b === part.id && r.id !== id),
            (r) => r.q,
          );
          $("#previewProgress").textContent =
            "Disponible para reportar: " +
            qty(part.q - prevQty) +
            " " +
            part.unit +
            " · Avance acumulado con este registro: " +
            percent((prevQty + Number(value("q"))) / part.q);
        };
        $("#edit").oninput = show;
        $("#edit").onchange = show;
        show();
      },
    );
    return true;
  }
  if (cmd === "request") {
    check(canManageWarehouse(), "El registro de requerimientos corresponde a logística o gerencia.");
    popup(
      "Nuevo requerimiento de almacén",
      projectField() +
        partField() +
        itemField() +
        fieldNum("q", "Cantidad solicitada", "", 0.001, ".001") +
        fieldDate("need", "Fecha necesaria") +
        field("priority", "Prioridad", {
          options: simple(["Normal", "Alta", "Urgente"]),
          first: null,
        }) +
        field("note", "Justificación de la compra", {
          wide: true,
          type: "textarea",
        }),
      (v) => {
        check(canManageWarehouse(), "Se requiere acceso al almacén.");
        check(
          validP(v.p, v.b) && get("items", v.i) && Number.isFinite(+v.q) && +v.q > 0 && v.note,
          "Revisa la obra, el recurso, la cantidad y el motivo.",
        );
        check(validDate(v.need) && v.need >= today(), "Selecciona hoy o una fecha posterior.");
        db.requests.push({
          ...v,
          id: uid(),
          q: +v.q,
          d: today(),
          by: me.id,
          status: "Pendiente",
        });
        return "Requerimiento enviado a gerencia";
      },
      bindParts,
    );
    return true;
  }
  if (cmd === "buy" || cmd === "reject") {
    if (cmd === "reject") ensureAdmin();
    else check(canManageWarehouse(), "Se requiere acceso al almacén.");
    const r = get("requests", id);
    check(r && allowed(r.p), "Requerimiento fuera de las obras asignadas.");
    check(r?.status === "Pendiente", "Este requerimiento ya fue atendido.");
    popup(
      cmd === "buy"
        ? "Registrar compra y recepción en almacén"
        : "Rechazar requerimiento",
      cmd === "buy"
        ? fieldNum("cost", "Precio unitario (S/)", "", 0.01) +
            field("who", "Proveedor") +
            fieldDate("d", "Fecha de compra y recepción") +
            field("expenseId", "Referencia del gasto de caja que pagó esta compra (opcional)", { required: false, wide: true }) +
            invoiceFields()
        : field("reason", "Motivo del rechazo", {
            type: "textarea",
            wide: true,
          }),
      async (v) => {
        if (cmd === "reject") ensureAdmin();
        else check(canManageWarehouse(), "Se requiere acceso al almacén.");
        const r = get("requests", id);
        check(r && allowed(r.p), "Requerimiento fuera de las obras asignadas.");
        check(r?.status === "Pendiente", "El requerimiento ya fue atendido.");
        if (cmd === "reject") {
          check(v.reason, "Escribe el motivo.");
          r.status = "Rechazado";
          r.reason = v.reason;
        } else {
          check(
            v.who && Number.isFinite(+v.cost) && +v.cost > 0 && validDate(v.d) && v.d >= r.d && v.d <= today(),
            "Revisa proveedor, precio y fecha de recepción.",
          );
          if (v.expenseId && !cloudMode()) {
            const expense = get("expenses", v.expenseId);
            check(expense?.p === r.p && expense?.paymentSource === "Caja", "La referencia debe corresponder a un gasto de caja de esta obra.");
            const received = sum(db.moves.filter((m) => m.expenseId === v.expenseId && m.kind === "Ingreso"), (m) => m.q * m.cost);
            check(cashCents(received + r.q * +v.cost) <= cashCents(expense.amount), "Las recepciones vinculadas no pueden superar el importe del gasto que las pagó.");
          }
          const mid = uid(),
            item = get("items", r.i);
          await addInvoice(v, "move", mid, r.p);
          db.moves.push({
            id: mid,
            p: r.p,
            b: r.b,
            i: r.i,
            kind: "Ingreso",
            type: item.type,
            group: item.group,
            q: r.q,
            cost: +v.cost,
            who: v.who,
            d: v.d,
            by: me.id,
            note: "Compra por requerimiento · " + r.note,
            request: id,
            expenseId: v.expenseId || "",
          });
          r.status = "Comprado";
          r.move = mid;
        }
        r.manager = me.id;
        r.decision = today();
        return (
          "Requerimiento " + r.status.toLowerCase() + " · " + name("items", r.i)
        );
      },
      null,
      name("projects", r.p) +
        " · " +
        name("items", r.i) +
        " · " +
        qty(r.q) +
        " " +
        get("items", r.i).unit,
    );
    return true;
  }
  if (cmd === "income") {
    ensureAdmin();
    popup(
      "Registrar ingreso económico",
      projectField() +
        fieldDate("d", "Fecha de cobro") +
        field("who", "Cliente o pagador") +
        field("detail", "Concepto") +
        fieldNum("amount", "Importe cobrado (S/)", "", 0.01) +
        invoiceFields(),
      async (v) => {
        ensureAdmin();
        check(
          allowed(v.p) && v.who && v.detail && +v.amount > 0,
          "Revisa los datos del cobro.",
        );
        const id = uid();
        await addInvoice(v, "income", id, v.p);
        db.receipts.push({ ...v, id, amount: +v.amount, by: me.id });
        return "Ingreso económico · " + v.detail;
      },
    );
    return true;
  }
  if (cmd === "attachInvoice") {
    const [kind, ref] = id.split("|");
    const row = evidenceRows().find((r) => r.kind === kind && r.id === ref);
    check(row, "Operación no disponible.");
    popup(
      "Adjuntar comprobante",
      invoiceFields(),
      async (v) => {
        check(
          evidenceRows().some((r) => r.kind === kind && r.id === ref) &&
            v.photo?.size &&
            v.invoice,
          "Indica el número del comprobante y su archivo.",
        );
        v.d = row.d;
        await addInvoice(v, kind, ref, row.p);
        return "Comprobante adjuntado · " + row.label;
      },
      null,
      row.label + " · " + name("projects", row.p),
    );
    return true;
  }
  if (cmd === "photoView") {
    const i = get("invoices", id);
    check(
      i && evidenceRows().some((r) => r.id === i.ref && r.kind === i.kind),
      "Comprobante restringido.",
    );
    const url = invoiceSafeUrl(i);
    check(url, "El archivo del comprobante no está disponible. Vuelve a iniciar sesión para actualizar el enlace.");
    dialog.innerHTML = '<div class="row"><h2>' + h(i.num) + '</h2>' + button("Cerrar", "close") + '</div>' +
      (invoiceIsPdf(i) ? '<object class="invoice-document" type="application/pdf" data="' + h(url) + '"><p>Usa el enlace para abrir el PDF.</p></object>' : '<img class="photoFull" src="' + h(url) + '" alt="Comprobante">') +
      '<p><a href="' + h(url) + '" target="_blank" rel="noopener noreferrer" download="' + h(i.filename || "comprobante") + '">Abrir o descargar comprobante</a></p>';
    if (!dialog.open) dialog.showModal();
    return true;
  }
  return false;
}
