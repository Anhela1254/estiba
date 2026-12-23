"use strict";
/* Administración: gastos, gastos generales y planilla, crédito fiscal, caja general. */
const GENERAL = "Gastos generales", IGV = 0.18;
const docTypes = ["Factura", "Boleta", "Recibo por honorarios", "Planilla", "Sin comprobante"];
const generalTypes = ["Planilla", "Alquiler de oficina o almacén", "Servicios (luz, agua, internet)", "Movilidad y viáticos", "Útiles y oficina", "Seguros y fianzas", "Honorarios profesionales", "Otro gasto general"];
const incomeTypes = ["Valorización o cobro al cliente", "Adelanto del cliente", "Aporte de la empresa", "Saldo inicial", "Préstamo", "Otro ingreso"];

// ---------- Cálculos ----------
/* amount: lo pagado. credit: IGV recuperable (solo facturas). net: costo para comparar con el
   presupuesto, cuyas partidas no incluyen IGV. */
function costs() {
  const invoices = new Map(db.invoices.map((i) => [i.ref, i.num]));
  const finish = (x) => {
    const credit = x.docType === "Factura" ? roundMoney(Math.min(x.amount, Number(x.igv) || 0)) : 0;
    return { ...x, credit, net: roundMoney(x.amount - credit), doc: x.docNum || invoices.get(x.id) || "", file: invoices.has(x.id) };
  };
  return [
    ...db.expenses.map(finish),
    ...db.moves.filter((x) => x.kind === "Ingreso" && x.cost > 0 && x.p && !x.expenseId).map((x) => {
      const item = get("items", x.i);
      return finish({ ...x, cat: (x.type || item?.type) === "Equipo" ? "Equipos y maquinaria" : "Materiales", sub: x.group || item?.group || "", who: x.who || "—", detail: item?.name || "Compra de almacén", amount: roundMoney(x.q * x.cost), fromStore: true });
    }),
  ];
}
const hasReceipt = (r) => Boolean(r.doc || r.docType === "Planilla");
const responsible = (r) => name("users", r.resp || r.by);
function financials(cut, p = "") {
  const mine = (id) => (p ? id === p : matchP(id));
  const rows = costs().filter((r) => mine(r.p) && r.d <= cut), bs = db.parts.filter((b) => mine(b.p));
  const done = new Map();
  for (const r of db.daily) if (r.d <= cut) done.set(r.b, (done.get(r.b) || 0) + r.q);
  const direct = sum(bs, targetCost), general = sum(projects().filter((x) => mine(x.id)), (x) => Number(x.budgetSummary?.generales) || 0);
  const net = sum(rows, (r) => r.net), generalNet = sum(rows.filter((r) => r.cat === GENERAL), (r) => r.net), directNet = net - generalNet;
  const earned = sum(bs, (b) => (targetCost(b) * (done.get(b.id) || 0)) / b.q);
  const income = sum(db.receipts.filter((r) => mine(r.p) && r.d <= cut), (r) => r.amount);
  return { rows, bs, direct, general, base: direct + general, paid: sum(rows, (r) => r.amount), credit: sum(rows, (r) => r.credit), net, generalNet, directNet, earned, income, cpi: directNet ? earned / directNet : 0 };
}
function companyLedger(cut, p = "") {
  const mine = (id) => (p ? id === p : matchP(id));
  const rows = [
    ...db.receipts.map((r) => ({ ...r, type: r.incomeType || "Ingreso de obra", text: r.detail, party: r.who, inn: r.amount, out: 0 })),
    ...db.cashReturns.map((r) => ({ ...r, type: "Devolución de caja", text: r.note, party: name("users", r.user), inn: r.amount, out: 0 })),
    ...db.cashTransfers.map((r) => ({ ...r, type: "Fondo a caja de obra", text: r.note, party: name("users", r.user), inn: 0, out: r.amount })),
    ...costs().filter((r) => r.paymentSource !== "Caja").map((r) => ({ ...r, type: r.fromStore ? "Compra de almacén" : r.cat === GENERAL ? GENERAL : "Gasto de obra", text: r.detail, party: r.who, inn: 0, out: r.amount })),
  ].filter((r) => mine(r.p) && r.d <= cut).sort((a, b) => a.d.localeCompare(b.d) || b.inn - a.inn);
  let cents = 0;
  for (const r of rows) { cents += cashCents(r.inn) - cashCents(r.out); r.balance = cents / 100; }
  return rows;
}
function companyCash(cut) {
  const rows = companyLedger(cut), inn = cashSum(rows.map((r) => ({ amount: r.inn }))), out = cashSum(rows.map((r) => ({ amount: r.out })));
  return { rows, inn, out, balance: (cashCents(inn) - cashCents(out)) / 100 };
}
function myCash(cut) {
  const pairs = visibleCashPairs().map((x) => cashBalance(x.p, x.user, cut)), t = (k) => pairs.reduce((n, x) => n + cashCents(x[k]), 0) / 100;
  return { assigned: t("assigned"), spent: t("spent"), balance: t("balance") };
}

// ---------- Comprobante e IGV en los formularios ----------
function taxFields(prev = {}) {
  return field("docType", "Tipo de comprobante", { options: simple(docTypes), value: prev.docType, first: "Por definir", required: false }) +
    field("igv", "IGV incluido (S/)", { type: "number", min: 0, step: ".01", value: prev.igv ?? "", required: false }) + '<p id="taxHint" class="wide hint" aria-live="polite"></p>';
}
function bindTax(total, sale = false) {
  const type = dialog.querySelector("[name=docType]"), igv = dialog.querySelector("[name=igv]"), hint = dialog.querySelector("#taxHint");
  let manual = igv.value !== "";
  const show = () => {
    const amount = Number(total()) || 0, invoice = type.value === "Factura" || (sale && type.value === "Boleta");
    igv.disabled = !invoice;
    if (!invoice) { igv.value = ""; manual = false; }
    else if (!manual) igv.value = amount ? roundMoney((amount * IGV) / (1 + IGV)).toFixed(2) : "";
    const tax = Number(igv.value) || 0;
    hint.textContent = invoice ? (sale ? "Débito fiscal " : "Crédito fiscal ") + money(tax) + ", valor sin IGV " + money(amount - tax) + ". Escribe 0 si la operación no tiene IGV." : sale ? "El IGV se calcula cuando emites factura o boleta." : "Solo las facturas generan crédito fiscal.";
  };
  igv.addEventListener("input", () => { manual = igv.value !== ""; });
  dialog.querySelector("form").addEventListener("input", show);
  dialog.querySelector("form").addEventListener("change", show);
  show();
}
function readTax(v, amount) {
  const igv = v.igv === undefined || v.igv === "" ? 0 : Number(v.igv);
  check(!v.docType || docTypes.includes(v.docType), "Tipo de comprobante no reconocido.");
  check(Number.isFinite(igv) && igv >= 0 && igv <= (amount * IGV) / (1 + IGV) + 0.02, "El IGV no puede superar el 18 % del valor de venta.");
  v.docType = v.docType || ""; v.igv = roundMoney(igv);
}

// ---------- Pantallas ----------
function financialControl() {
  if (!admin()) return "";
  const sections = { Indicadores: financeOverview, Gastos: expenseScreen, "Gastos generales": generalScreen, Ingresos: incomeScreen, "Caja general": companyCashScreen, "Crédito fiscal": taxScreen, "Reportes Excel": reports };
  return tabs(Object.keys(sections), financeTab, "financeTab") + (sections[financeTab] || sections.Indicadores)();
}
function budgetLine(label, spent, base, note) {
  return '<div class="budgetline"><div class="row"><b>' + h(label) + "</b>" + (base ? costBadge(spent, base) : signal("none", "Sin presupuesto definido")) + "</div>" + meter(base ? spent / base : 0, spent > base ? "red" : "copper") + "<p>" + money(spent) + " de " + money(base) + (base ? ". " + (spent > base ? "Exceso de " + money(spent - base) : "Quedan " + money(base - spent)) : "") + ". " + h(note) + "</p></div>";
}
function financeOverview() {
  const cut = filters.cut || today(), f = financials(cut), day = sum(f.rows.filter((r) => r.d === cut), (r) => r.amount), cash = companyCash(cut);
  // Con menos de 5 % ejecutado la proyección no es confiable.
  const early = f.earned < f.direct * 0.05, projected = !early && f.cpi > 0 && f.direct ? f.direct / f.cpi : null, month = cut.slice(0, 7);
  const over = f.bs.map((b) => [b, sum(f.rows.filter((r) => r.b === b.id), (r) => r.net)]).filter(([b, g]) => g > targetCost(b));
  return head("Control administrativo", button("Registrar gasto", "expense", "", "primary") + button("Registrar planilla", "payroll")) +
    toolsBar([projectFilter(), finput("cut", "Corte financiero", "date")]) +
    '<div class="stats">' + kpi("Costo presupuestado", money(f.base), "Costo directo más gastos generales", "", "hero") + kpi("Pagado hasta el corte", money(f.paid), "Ese día: " + money(day)) + kpi("Crédito fiscal", money(f.credit), "IGV de facturas, se descuenta del costo") + kpi("Costo neto", money(f.net), f.base ? percent(f.net / f.base) + " del presupuesto" : "Pagado menos crédito fiscal", f.base ? meter(f.net / f.base, f.net > f.base ? "red" : "copper") : "") + kpi("Saldo por gastar", money(f.base - f.net), "Presupuestado menos costo neto") + "</div>" +
    '<div class="split even">' + panel("¿Cómo va el gasto?", budgetLine("Costo directo", f.directNet, f.direct, "Materiales, personal, equipos y demás gastos de partidas.") + budgetLine("Gastos generales", f.generalNet, f.general, "Planilla administrativa, oficina, seguros y servicios.") + lightRow("Costo contra avance", costLight(f))) +
    panel("Resultado a la fecha", '<div class="line">Valor de la obra ejecutada<b>' + money(f.earned) + '</b></div><div class="line">Gasto directo neto<b>' + money(f.directNet) + '</b></div><div class="line strong">Obra ejecutada menos gasto<b>' + money(f.earned - f.directNet) + '</b></div><div class="line">Costo directo estimado al terminar<b>' + (projected ? money(projected) : "Desde 5 % de avance") + '</b></div><div class="line">Ingresos registrados<b>' + money(f.income) + '</b></div><div class="line">Saldo de caja general<b>' + money(cash.balance) + "</b></div>" + '<p class="hint">El estimado al terminar supone que el resto de la obra costará al mismo ritmo que lo ejecutado hasta hoy.</p>') + "</div>" +
    '<div class="split even">' + panel("Gasto por categoría", barList(cats.map((c) => ({ label: c, value: sum(f.rows.filter((r) => r.cat === c), (r) => r.amount), note: "En el mes: " + money(sum(f.rows.filter((r) => r.cat === c && r.d.startsWith(month)), (r) => r.amount)) })).sort((a, b) => b.value - a.value), { empty: "Aún no hay gastos hasta esta fecha." })) +
    panel("Gasto por mes", columns(monthly(f.rows, cut))) + "</div>" + contractualBudgetPanel() +
    panel("Partidas con sobrecosto", table(["Obra", "Partida", "Costo establecido", "Costo neto", "Exceso"], over.map(([b, g]) => [h(name("projects", b.p)), h(b.code) + "<br><b>" + h(b.name) + "</b>", money(targetCost(b)), money(g), signal("red", money(g - targetCost(b)))]), { empty: "Ninguna partida supera su costo a esta fecha." })) +
    panel("Detalle por tipo de material, equipo o servicio", table(["Categoría", "Tipo", "Pagado", "Crédito fiscal", "Costo neto", "Peso"], [...f.rows.reduce((m, r) => { const k = JSON.stringify([r.cat, r.sub]), x = m.get(k) || [0, 0]; return m.set(k, [x[0] + r.amount, x[1] + r.credit]); }, new Map())].map(([k, [a, c]]) => { const [cat, sub] = JSON.parse(k); return [h(cat), h(sub), money(a), money(c), money(a - c), percent(a / f.paid)]; }), { empty: "Aún no hay gastos hasta esta fecha." }));
}
function contractualBudgetPanel() {
  const rows = projects().filter((p) => matchP(p.id) && p.budgetSummary && typeof p.budgetSummary === "object");
  if (!rows.length) return panel("Presupuesto contractual", '<p class="hint">El documento cargado no trae el resumen contractual. Puedes definir el monto de gastos generales en Proyectos, Editar.</p>');
  const amount = (s, k) => (s[k] !== null && s[k] !== "" && s[k] !== undefined && Number.isFinite(Number(s[k])) ? money(Number(s[k])) : "—");
  return panel("Presupuesto contractual", table(["Obra", "Costo directo", "Gastos generales", "Utilidad", "Subtotal", "IGV", "Total del contrato"], rows.map((p) => [h(p.name), ...["directo", "generales", "utilidad", "subtotal", "igv"].map((k) => amount(p.budgetSummary, k)), "<b>" + amount(p.budgetSummary, "total") + "</b>"])));
}
/* Lista única de gastos con su rastro completo: quién, de dónde salió el dinero, partida y sustento. */
function expenseTable(rows, options = {}) {
  return table(["Fecha", "Concepto y proveedor", "Usuario responsable", filters.p ? "Partida" : "Obra", "Categoría", "Origen", "Comprobante", "Importe", ""], rows.slice().sort((a, b) => b.d.localeCompare(a.d)).map((r) => {
    const part = r.b ? get("parts", r.b) : null, place = part ? part.code + " " + part.name : r.cat === GENERAL ? "Gasto general" : "Sin partida";
    return [date(r.d), "<b>" + h(r.detail) + "</b><br><small>" + h(r.who) + "</small>", h(responsible(r)), filters.p ? h(place) : h(name("projects", r.p)) + "<br><small>" + h(place) + "</small>", h(r.cat) + "<br><small>" + h(r.sub) + "</small>", h(r.paymentSource === "Caja" ? "Caja de obra" : "Empresa"),
      (hasReceipt(r) ? (r.file || r.docType === "Planilla" ? signal("green", "Completo") : signal("orange", "Falta el archivo")) : signal("red", "Sin comprobante")) + "<br><small>" + h([r.docType, r.doc].filter(Boolean).join(" ")) + "</small>",
      "<b>" + money(r.amount) + "</b>" + (r.credit ? "<br><small>IGV " + money(r.credit) + "</small>" : ""), button("Ver", "expenseView", r.id)];
  }), { search: "Buscar proveedor, concepto, responsable o n.º", filters: ["Obra", "Usuario responsable", "Categoría", "Origen", "Comprobante"], ...options });
}
function periodRows(rows) { return rows.filter((x) => matchP(x.p) && matchD(x.d) && (!filters.cat || x.cat === filters.cat)); }
const totalsKpi = (rows) => kpi("Total del período", money(sum(rows, (r) => r.amount)), rows.length + " registros", "", "hero") + kpi("Crédito fiscal", money(sum(rows, (r) => r.credit)), "IGV de las facturas") + kpi("Costo neto", money(sum(rows, (r) => r.net)), "Total menos crédito fiscal") + kpi("Sin comprobante", money(sum(rows.filter((r) => !hasReceipt(r)), (r) => r.amount)), rows.filter((r) => !hasReceipt(r)).length + " gastos por sustentar");
function expenseScreen() {
  const rows = periodRows(costs());
  return head("Gastos de obra", button("Registrar compra", "move") + button("Registrar gasto", "expense", "", "primary")) +
    toolsBar([projectFilter(), finput("month", "Mes", "month"), fselect("cat", "Categoría", simple(cats))]) + '<div class="stats">' + totalsKpi(rows) + "</div>" +
    panel("Detalle de gastos", expenseTable(rows, { empty: "No hay gastos en este período." }));
}
function generalScreen() {
  const cut = filters.month ? filters.month + "-31" : today(), rows = periodRows(costs()).filter((r) => r.cat === GENERAL), pay = rows.filter((r) => r.payroll), f = financials(cut);
  const bySub = [...new Set(rows.map((r) => r.sub))].map((s) => ({ label: s, value: sum(rows.filter((r) => r.sub === s), (r) => r.amount) })).sort((a, b) => b.value - a.value);
  return head("Gastos generales", button("Otro gasto general", "generalExpense") + button("Registrar planilla", "payroll", "", "primary")) +
    toolsBar([projectFilter(), finput("month", "Mes de pago", "month")]) +
    '<div class="stats">' + kpi("Gastos generales", money(sum(rows, (r) => r.amount)), rows.length + " registros en el período", "", "hero") + kpi("Planilla", money(sum(pay, (r) => r.amount)), "Sueldos brutos más aportes") + kpi("Neto a trabajadores", money(sum(pay, (r) => (r.gross || 0) - (r.deductions || 0))), "Después de descuentos") + kpi("Presupuesto de gastos generales", f.general ? money(f.general) : "Sin definir", f.general ? "Usado " + percent(f.generalNet / f.general) + " a la fecha" : "Defínelo en Proyectos, Editar", f.general ? meter(f.generalNet / f.general, f.generalNet > f.general ? "red" : "copper") : "") + "</div>" +
    panel("En qué se gastó", barList(bySub, { empty: "Aún no hay gastos generales en este período." })) +
    panel("Pago de planilla", table(["Período", ...(filters.p ? [] : ["Obra"]), "Trabajador", "Tipo de pago", "Sueldo bruto", "Descuentos", "Neto pagado", "Aportes", "Costo total", "Pagado el", ""], pay.map((r) => [h(r.period), ...(filters.p ? [] : [h(name("projects", r.p))]), "<b>" + h(r.who) + "</b><br><small>" + h(r.position) + "</small>", h(r.payType), money(r.gross), money(r.deductions), money(r.gross - r.deductions), money(r.contributions), "<b>" + money(r.amount) + "</b>", date(r.d), button("Corregir", "payroll", r.id)]), { search: "Buscar trabajador o cargo", empty: "No hay planillas registradas. Usa Registrar planilla para pagar a varios trabajadores a la vez." })) +
    panel("Otros gastos generales", expenseTable(rows.filter((r) => !r.payroll), { empty: "No hay otros gastos generales en este período." }));
}
function incomeScreen() {
  const rows = db.receipts.filter((r) => matchP(r.p) && matchD(r.d)).sort((a, b) => b.d.localeCompare(a.d));
  return head("Ingresos de obra", button("Registrar ingreso", "income", "", "primary")) + toolsBar([projectFilter(), finput("from", "Desde", "date"), finput("to", "Hasta", "date")]) +
    panel("Ingresos registrados", table(["Fecha", "Obra", "Tipo", "Cliente o pagador", "Concepto", "Comprobante", "IGV", "Importe"], rows.map((r) => [date(r.d), h(name("projects", r.p)), h(r.incomeType || "Sin clasificar"), h(r.who), h(r.detail), h(r.docType || "Por definir") + (r.docNum ? "<br><small>" + h(r.docNum) + "</small>" : ""), money(r.igv || 0), "<b>" + money(r.amount) + "</b>"]), { empty: "No hay ingresos en este período." }));
}
function companyCashScreen() {
  const cut = filters.cut || today(), c = companyCash(cut), shown = c.rows.filter((r) => matchD(r.d)).reverse(), type = (t) => sum(c.rows.filter((r) => r.type === t), (r) => r.out);
  return head("Caja general", button("Registrar ingreso", "income", "", "primary") + button("Asignar fondo a coordinador", "cashTransfer") + button("Exportar", "companyCashExport")) +
    toolsBar([projectFilter(), finput("cut", "Saldo al", "date"), finput("from", "Movimientos desde", "date"), finput("to", "Movimientos hasta", "date")]) +
    '<div class="stats">' + kpi("Saldo de caja general", money(c.balance), c.balance < 0 ? "Registra el saldo inicial o los ingresos que faltan" : "Disponible de la empresa", "", "hero") + kpi("Ingresos", money(c.inn), "Cobros, aportes y devoluciones") + kpi("Salidas", money(c.out), "Pagos y fondos entregados") + kpi("En cajas de obra", money(visibleCashPairs().reduce((n, x) => n + cashCents(cashBalance(x.p, x.user, cut).balance), 0) / 100), "Pendiente de rendir por coordinadores") + "</div>" +
    panel("A dónde salió el dinero", barList(["Fondo a caja de obra", "Gasto de obra", "Compra de almacén", GENERAL].map((t) => ({ label: t, value: type(t) })).sort((a, b) => b.value - a.value), { empty: "Aún no hay salidas." })) +
    panel("Movimientos de caja general", table(["Fecha", "Obra", "Movimiento", "Detalle", "Entrada", "Salida", "Saldo"], shown.map((r) => [date(r.d), h(name("projects", r.p)), h(r.type), h(r.text) + "<br><small>" + h(r.party) + "</small>", r.inn ? money(r.inn) : "—", r.out ? money(r.out) : "—", "<b>" + money(r.balance) + "</b>"]), { filters: ["Obra", "Movimiento"], empty: "No hay movimientos. Empieza registrando el saldo inicial como ingreso." })) +
    '<p class="hint">Los gastos que paga un coordinador salen de su caja de obra, no de la caja general. Aquí se ven los fondos que recibió.</p>';
}
function taxScreen() {
  const buys = costs().filter((r) => matchP(r.p) && matchD(r.d) && r.credit > 0), sales = db.receipts.filter((r) => matchP(r.p) && matchD(r.d) && r.igv > 0);
  const credit = sum(buys, (r) => r.credit), debit = sum(sales, (r) => r.igv), months = [...new Set([...buys, ...sales].map((r) => r.d.slice(0, 7)))].sort().reverse();
  const open = periodRows(costs()).filter((r) => !r.docType && r.amount > 0);
  return head("Crédito fiscal", button("Exportar", "taxExport", "", "primary")) + toolsBar([projectFilter(), finput("from", "Desde", "date"), finput("to", "Hasta", "date")]) +
    '<div class="stats">' + kpi("Crédito fiscal", money(credit), "IGV de " + buys.length + " facturas de compra", "", "hero") + kpi("Débito fiscal", money(debit), "IGV de " + sales.length + " ventas") + kpi(debit > credit ? "IGV por pagar" : "Saldo a favor", money(Math.abs(debit - credit)), "Débito menos crédito del período") + kpi("Por clasificar", open.length, "Gastos sin tipo de comprobante: " + money(sum(open, (r) => r.amount))) + "</div>" +
    panel("Resumen por mes", table(["Mes", "Crédito fiscal", "Débito fiscal", "Por pagar o a favor"], months.map((m) => { const c = sum(buys.filter((r) => r.d.startsWith(m)), (r) => r.credit), d = sum(sales.filter((r) => r.d.startsWith(m)), (r) => r.igv); return [h(m), money(c), money(d), (d > c ? "Por pagar " : "A favor ") + money(Math.abs(d - c))]; }), { empty: "Aún no hay IGV registrado. Elige Factura al registrar un gasto." })) +
    panel("Facturas con crédito fiscal", expenseTable(buys, { empty: "No hay facturas de compra en este período." })) +
    '<p class="hint">Es un control interno. El derecho al crédito fiscal lo confirma tu contador según el comprobante y el registro de compras.</p>';
}

// ---------- Formularios ----------
const activeUsers = () => db.users.filter((u) => u.active);
function expenseForm(id = "", general = false) {
  ensureAdmin();
  const prev = id ? get("expenses", id) : null;
  if (id) { check(prev && prev.paymentSource !== "Caja" && allowed(prev.p), "Este gasto se corrige desde Cajas de obra."); general = prev.cat === GENERAL; }
  popup(prev ? "Corregir gasto" : general ? "Registrar gasto general" : "Registrar gasto de obra",
    (prev ? '<p class="wide"><b>' + h(name("projects", prev.p)) + '</b></p><input type="hidden" name="p" value="' + h(prev.p) + '">' : projectField()) + (general ? "" : partField()) +
    fieldDate("d", "Fecha del gasto", prev?.d) + (general ? field("sub", "Tipo de gasto general", { options: simple([...new Set([...(prev ? [prev.sub] : []), ...generalTypes.slice(1)])]), value: prev?.sub, first: null }) : field("cat", "Categoría", { options: simple(cats.filter((c) => c !== GENERAL)), value: prev?.cat || "Materiales", first: null }) + field("sub", "Tipo de gasto o especialidad", { value: prev?.sub })) +
    field("who", "Proveedor o personal", { value: prev?.who }) + field("resp", "Usuario responsable", { options: opts(activeUsers()), value: prev?.resp || prev?.by || me.id, first: null }) + field("detail", "Concepto de pago", { wide: true, value: prev?.detail }) +
    fieldNum("amount", "Importe pagado, con IGV (S/)", prev?.amount || "", 0.01) + taxFields(prev || {}) + invoiceFields(prev?.docNum),
    async (v) => {
      ensureAdmin();
      const current = id ? get("expenses", id) : null, expenseId = id || uid();
      check(general || validP(v.p, v.b), "Selecciona una partida de la obra.");
      check(v.sub && v.who && v.detail, "Completa los datos del pago.");
      checkCashAmount(v.amount, v.d); readTax(v, +v.amount);
      check(get("users", v.resp)?.active, "Selecciona un usuario responsable activo.");
      await addInvoice(v, "expense", expenseId, v.p);
      const row = { p: v.p, b: general ? "" : v.b, d: v.d, cat: general ? GENERAL : v.cat, sub: v.sub, who: v.who, resp: v.resp, detail: v.detail, amount: +v.amount, docType: v.docType, docNum: v.docNum || "", igv: v.igv, by: current?.by || me.id, paymentSource: "Empresa" };
      if (current) Object.assign(current, row); else db.expenses.push({ id: expenseId, ...row });
      return (current ? "Gasto corregido · " : "Gasto registrado · ") + v.detail;
    },
    () => { if (!general) bindParts(prev?.b); bindTax(() => value("amount")); },
    general ? "" : "Si la compra entra al almacén usa Registrar compra, para que también sume existencias.");
}
const payRow = (r = {}) => '<tr><td><input data-k="who" aria-label="Trabajador" value="' + h(r.who) + '"></td><td><input data-k="position" aria-label="Cargo" value="' + h(r.position) + '"></td>' + ["gross", "deductions", "contributions"].map((k, i) => '<td><input data-k="' + k + '" type="number" min="0" step=".01" aria-label="' + ["Sueldo bruto", "Descuentos", "Aportes de la empresa"][i] + '" value="' + h(r[k] ?? "") + '"></td>').join("") + '<td class="num" data-net></td><td><button type="button" data-cmd="payrollDel" aria-label="Quitar trabajador">Quitar</button></td></tr>';
function readPayroll() {
  return [...dialog.querySelectorAll("#payrows tr")].map((tr) => Object.fromEntries([...tr.querySelectorAll("[data-k]")].map((n) => [n.dataset.k, n.type === "number" ? Number(n.value || 0) : n.value.trim()]))).filter((r) => r.who || r.gross);
}
function payrollTotals() {
  dialog.querySelectorAll("#payrows tr").forEach((tr) => { const n = (k) => Number(tr.querySelector('[data-k="' + k + '"]').value || 0); tr.querySelector("[data-net]").textContent = money(n("gross") - n("deductions")); });
  const rows = readPayroll(), out = dialog.querySelector("#paytotal");
  if (out) out.innerHTML = "<b>" + rows.length + (rows.length === 1 ? " trabajador" : " trabajadores") + "</b> Neto a pagar " + money(sum(rows, (r) => r.gross - r.deductions)) + ". Costo total " + money(sum(rows, (r) => r.gross + r.contributions)) + ".";
}
function payrollForm(id = "") {
  ensureAdmin();
  const prev = id ? get("expenses", id) : null;
  if (id) check(prev?.payroll && allowed(prev.p), "Pago de planilla no disponible.");
  popup(prev ? "Corregir pago de planilla" : "Registrar planilla",
    (prev ? '<p class="wide"><b>' + h(name("projects", prev.p)) + '</b></p><input type="hidden" name="p" value="' + h(prev.p) + '">' : projectField()) + field("period", "Período", { type: "month", value: prev?.period || today().slice(0, 7) }) + field("payType", "Tipo de pago", { options: simple(["Mensual", "Quincenal", "Semanal", "Gratificación", "CTS", "Liquidación"]), value: prev?.payType, first: null }) + fieldDate("d", "Fecha de pago", prev?.d) + field("resp", "Usuario responsable", { options: opts(activeUsers()), value: prev?.resp || me.id, first: null, wide: true }) +
    '<div class="wide tablewrap paytable"><table><thead><tr><th>Trabajador</th><th>Cargo</th><th>Sueldo bruto</th><th>Descuentos</th><th>Aportes empresa</th><th>Neto</th><th></th></tr></thead><tbody id="payrows">' + payRow(prev || {}) + "</tbody></table></div>" +
    '<div class="wide row"><p id="paytotal" class="hint"></p>' + (prev ? "" : '<div class="actions">' + button("Copiar última planilla", "payrollCopy") + button("Agregar trabajador", "payrollAdd") + "</div>") + "</div>",
    (v) => {
      ensureAdmin();
      const rows = readPayroll();
      check(allowed(v.p) && /^\d{4}-\d{2}$/.test(v.period), "Selecciona la obra y el período.");
      check(rows.length, "Agrega al menos un trabajador con su sueldo.");
      const batch = prev?.payroll || uid();
      for (const r of rows) {
        check(r.who && r.position, "Completa el nombre y el cargo de cada trabajador.");
        check(r.gross > 0 && r.deductions >= 0 && r.contributions >= 0 && r.deductions <= r.gross, "Revisa los montos de " + r.who + ". Los descuentos no pueden superar el sueldo.");
        const amount = roundMoney(r.gross + r.contributions);
        checkCashAmount(amount, v.d);
        check(!db.expenses.some((e) => e.payroll && e.id !== id && e.p === v.p && e.period === v.period && e.payType === v.payType && fold(e.who) === fold(r.who) && (v.payType === "Mensual" || e.d === v.d)), r.who + " ya tiene este pago registrado en el período.");
        const row = { p: v.p, b: "", d: v.d, cat: GENERAL, sub: "Planilla", who: r.who, position: r.position, payType: v.payType, period: v.period, payroll: batch, gross: r.gross, deductions: r.deductions, contributions: r.contributions, detail: "Planilla " + v.payType.toLowerCase() + " " + v.period, amount, docType: "Planilla", docNum: prev?.docNum || "", igv: 0, resp: v.resp, by: prev?.by || me.id, paymentSource: "Empresa" };
        if (id) Object.assign(get("expenses", id), row); else db.expenses.push({ id: uid(), ...row });
      }
      return "Planilla " + v.period + " · " + rows.length + " trabajador(es)";
    },
    () => { dialog.classList.add("wide-dialog"); $("#payrows").addEventListener("input", payrollTotals); payrollTotals(); },
    "El costo para la obra es el sueldo bruto más los aportes de la empresa. Los montos los defines tú; el sistema no calcula AFP, ONP ni EsSalud.");
}
function expenseView(id) {
  const r = costs().find((x) => x.id === id);
  check(r && allowed(r.p) && (admin() || r.by === me.id), "Gasto no disponible.");
  const files = db.invoices.filter((i) => i.ref === id), b = get("parts", r.b);
  const line = (k, v) => "<dt>" + h(k) + "</dt><dd>" + h(v || "—") + "</dd>";
  dialog.className = "";
  dialog.innerHTML = '<div class="row"><h2>' + h(r.detail) + "</h2>" + button("Cerrar", "close") + '</div><p class="bigamount">' + money(r.amount) + '</p><dl class="detail">' + line("Fecha", date(r.d)) + line("Obra", name("projects", r.p)) + line("Usuario responsable", responsible(r)) + line("Registrado por", name("users", r.by)) + line("Proveedor o personal", r.who) + line("Categoría", r.cat + ", " + r.sub) + line("Partida", b ? b.code + " " + b.name : "Sin partida") + line("Origen del dinero", r.paymentSource === "Caja" ? "Caja de obra del coordinador" : "Empresa") + line("Comprobante", (r.docType || "Por definir") + (r.doc ? " " + r.doc : "")) + line("Crédito fiscal", money(r.credit)) + line("Costo neto", money(r.net)) + (r.payroll ? line("Neto pagado al trabajador", money(r.gross - r.deductions)) : "") + "</dl>" +
    (files.length ? "<h3>Archivos</h3>" + files.map((i) => button("Ver " + i.num, "photoView", i.id)).join(" ") : "") +
    '<div class="actions">' + button(files.length ? "Adjuntar otro archivo" : "Adjuntar comprobante", "expenseAttach", (r.fromStore ? "move|" : "expense|") + id) + (r.fromStore ? "" : button("Corregir", r.payroll ? "payroll" : r.paymentSource === "Caja" ? "cashExpense" : "expenseEdit", id, "primary")) + "</div>";
  dialog.showModal();
}
async function financeAction(cmd, id) {
  if (cmd === "payrollAdd" || cmd === "payrollCopy") {
    const body = $("#payrows");
    if (cmd === "payrollCopy") {
      const p = value("p"), last = db.expenses.filter((e) => e.payroll && e.p === p).sort((a, b) => b.d.localeCompare(a.d))[0];
      check(last, "Esta obra aún no tiene una planilla anterior.");
      body.innerHTML = db.expenses.filter((e) => e.payroll === last.payroll).map(payRow).join("");
    } else body.insertAdjacentHTML("beforeend", payRow());
    payrollTotals();
    body.lastElementChild.querySelector("input").focus();
    return true;
  }
  if (["expenseEdit", "payroll", "cashExpense", "expenseAttach"].includes(cmd) && dialog.open) dialog.close();
  if (cmd === "payroll") { payrollForm(id); return true; }
  if (cmd === "generalExpense") { expenseForm("", true); return true; }
  if (cmd === "expenseEdit") { expenseForm(id); return true; }
  if (cmd === "expenseView") { expenseView(id); return true; }
  if (cmd === "expenseAttach") return managerAction("attachInvoice", id);
  if (cmd === "companyCashExport") {
    ensureAdmin();
    await downloadBook({ "Caja general": [["Fecha", "Obra", "Movimiento", "Detalle", "Tercero", "Entrada", "Salida", "Saldo"], ...companyCash(filters.cut || today()).rows.filter((r) => matchD(r.d)).map((r) => [r.d, name("projects", r.p), r.type, r.text, r.party, r.inn, r.out, r.balance])] }, "DAHEMI_caja_general.xlsx");
    return true;
  }
  if (cmd === "taxExport") {
    ensureAdmin();
    await downloadBook({ "Compras con crédito fiscal": [["Fecha", "Obra", "Proveedor", "Comprobante", "Valor sin IGV", "IGV", "Total"], ...costs().filter((r) => matchP(r.p) && matchD(r.d) && r.credit > 0).map((r) => [r.d, name("projects", r.p), r.who, r.doc, r.net, r.credit, r.amount])], "Ventas con IGV": [["Fecha", "Obra", "Cliente", "Comprobante", "Valor sin IGV", "IGV", "Total"], ...db.receipts.filter((r) => matchP(r.p) && matchD(r.d) && r.igv > 0).map((r) => [r.d, name("projects", r.p), r.who, r.docNum || "", roundMoney(r.amount - r.igv), r.igv, r.amount])] }, "DAHEMI_credito_fiscal.xlsx");
    return true;
  }
  return false;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest?.('[data-cmd="payrollDel"]');
  if (b && $("#payrows").children.length > 1) { b.closest("tr").remove(); payrollTotals(); }
});
