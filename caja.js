"use strict";
/* Permisos y caja de obra. La base de datos vuelve a validar cada operación. */
function coordinator() { return me?.role === "Coordinador"; }
function logistics() { return me?.role === "Logístico"; }
function canManageWarehouse() { return admin() || logistics(); }
function canReportProgress() { return admin() || coordinator(); }

function upgradeCash(data) {
  let changed = false;
  const roles = { Administrador: "Gerente", Usuario: "Coordinador", Almacenero: "Logístico" };
  for (const u of data.users || []) if (roles[u.role]) { u.role = roles[u.role]; changed = true; }
  for (const k of ["cashTransfers", "cashReturns"]) if (!Array.isArray(data[k])) { data[k] = []; changed = true; }
  const manager = (data.users || []).find((u) => u.role === "Gerente");
  for (const e of data.expenses || []) {
    // Los gastos históricos sin origen NO se convierten en rendiciones de caja.
    if (!e.paymentSource) { e.paymentSource = "Empresa"; changed = true; }
    if (!e.by && manager) { e.by = manager.id; changed = true; }
  }
  return changed;
}
function seedCash(data) {
  upgradeCash(data);
  if (!data.projects.some((p) => p.id === "demo-pabellon")) return;
  data.cashTransfers.push({ id: "caja-demo-asignacion", p: "demo-pabellon", user: "user", d: today(), amount: 50000, note: "Fondo de obra de demostración", by: "admin" });
  data.expenses.push({ id: "caja-demo-gasto", p: "demo-pabellon", b: "c1", d: today(), cat: "Personal", sub: "Movilización", who: "Transportes de muestra", detail: "Traslado de cuadrilla · ejemplo de caja", amount: 1250, by: "user", paymentSource: "Caja" });
}
const cashCents = (n) => Math.round(Number(n || 0) * 100);
const cashSum = (rows) => rows.reduce((n, r) => n + cashCents(r.amount), 0) / 100;
function cashBalance(p, user, cut = "9999-12-31", excludeExpense = "") {
  const accepted = (r) => r.p === p && r.user === user && r.d <= cut;
  const transfers = cashSum((db.cashTransfers || []).filter(accepted));
  const returns = cashSum((db.cashReturns || []).filter(accepted));
  const spent = cashSum(db.expenses.filter((r) => r.p === p && r.by === user && r.paymentSource === "Caja" && r.d <= cut && r.id !== excludeExpense));
  return { assigned: transfers, spent, returned: returns, balance: (cashCents(transfers) - cashCents(spent) - cashCents(returns)) / 100 };
}
function cashLedger(p, user, excludeExpense = "") {
  return [
    ...(db.cashTransfers || []).filter((r) => r.p === p && r.user === user).map((r) => ({ ...r, type: "Desembolso", debit: 0, credit: r.amount, detail: r.note })),
    ...db.expenses.filter((r) => r.p === p && r.by === user && r.paymentSource === "Caja" && r.id !== excludeExpense).map((r) => ({ ...r, user: r.by, type: "Gasto", debit: r.amount, credit: 0 })),
    ...(db.cashReturns || []).filter((r) => r.p === p && r.user === user).map((r) => ({ ...r, type: "Devolución", debit: r.amount, credit: 0, detail: r.note })),
  ].sort((a, b) => a.d.localeCompare(b.d) || ({ Desembolso: 0, Gasto: 1, Devolución: 2 }[a.type] - { Desembolso: 0, Gasto: 1, Devolución: 2 }[b.type]));
}
function validateCashTimeline(p, user, outgoing, d, excludeExpense = "") {
  const ledger = cashLedger(p, user, excludeExpense);
  ledger.push({ d, debit: outgoing, credit: 0 });
  const days = [...new Set(ledger.map((r) => r.d))].sort();
  let cents = 0;
  for (const day of days) {
    cents += ledger.filter((r) => r.d === day).reduce((n, r) => n + cashCents(r.credit) - cashCents(r.debit), 0);
    check(cents >= 0, "Saldo insuficiente en la caja al " + date(day) + ". Revisa el desembolso y la fecha del gasto.");
  }
}
function cashPeople() { return db.users.filter((u) => u.role === "Coordinador"); }
function visibleCashPairs() {
  const pairs = new Map();
  const add = (p, user) => {
    if (!allowed(p) || (filters.p && filters.p !== p) || (!admin() && user !== me.id) || (admin() && filters.cashUser && user !== filters.cashUser)) return;
    if (!get("users", user) || get("users", user).role !== "Coordinador") return;
    pairs.set(p + "|" + user, { p, user });
  };
  projects().forEach((p) => add(p.id, p.owner));
  (db.cashTransfers || []).forEach((r) => add(r.p, r.user));
  (db.cashReturns || []).forEach((r) => add(r.p, r.user));
  db.expenses.filter((r) => r.paymentSource === "Caja").forEach((r) => add(r.p, r.by));
  return [...pairs.values()];
}
function cashScreen() {
  if (!admin() && !coordinator()) return head("Acceso restringido");
  const cut = filters.cut || today(), pairs = visibleCashPairs();
  const totals = pairs.map((x) => ({ ...x, ...cashBalance(x.p, x.user, cut) }));
  const total = (key) => totals.reduce((a, x) => a + cashCents(x[key]), 0) / 100;
  const ledger = pairs.flatMap(({ p, user }) => {
    let balance = 0;
    return cashLedger(p, user).filter((r) => r.d <= cut).map((r) => {
      balance += cashCents(r.credit) - cashCents(r.debit);
      return { ...r, balance: balance / 100 };
    });
  }).filter((r) => matchD(r.d)).sort((a, b) => b.d.localeCompare(a.d));
  return '<div class="cash-module">' + head(admin() ? "Cajas de obra" : "Mi caja de obra",
    (admin() ? button("Asignar fondo", "cashTransfer", "", "primary") : button("Registrar gasto", "cashExpense", "", "primary")) +
    button("Registrar devolución", "cashReturn") + button("Exportar caja", "cashExport")) +
    toolsBar([projectFilter(), ...(admin() ? [fselect("cashUser", "Coordinador", opts(cashPeople()))] : []), finput("cut", "Saldo al", "date"), finput("from", "Movimientos desde", "date"), finput("to", "Movimientos hasta", "date")]) +
    '<div class="stats">' + metric("Fondos asignados", money(total("assigned")), "Desembolsos registrados hasta el corte") +
    metric("Gastos rendidos", money(total("spent")), "Incluidos una sola vez en la matriz central") +
    metric("Devoluciones", money(total("returned")), "Fondos devueltos a la empresa") +
    metric("Saldo disponible", money(total("balance")), "Asignado − gastos − devoluciones") + '</div>' +
    panel("Saldos por obra y coordinador", table(["Obra", "Coordinador", "Asignado", "Gastado", "Devuelto", "Saldo"], totals.map((x) => [h(name("projects", x.p)), h(name("users", x.user)), money(x.assigned), money(x.spent), money(x.returned), '<b>' + money(x.balance) + '</b>']))) +
    panel("Movimientos de caja", table(["Fecha", "Obra / coordinador", "Movimiento", "Concepto", "Entrada", "Salida", "Saldo de esa caja", ""], ledger.map((r) => [
      date(r.d), h(name("projects", r.p)) + "<br>" + h(name("users", r.user)), pill(r.type), h(r.detail) + (r.type === "Gasto" ? "<br><small>Ref. " + h(r.id.slice(0, 8)) + "</small>" : "") + (r.b ? "<br><small>" + h(name("parts", r.b)) + "</small>" : ""),
      r.credit ? money(r.credit) : "—", r.debit ? money(r.debit) : "—", money(r.balance),
      r.type === "Gasto" ? button("Corregir", "cashExpense", r.id) + button("Comprobante", "cashInvoice", r.id) + button("Ver detalle", "expenseView", r.id) + button("Copiar ref.", "cashRef", r.id) : ""
    ]))) + '<p class="hint">El saldo se calcula hasta la fecha de corte. El filtro de movimientos no altera el saldo. Los desembolsos y las devoluciones son transferencias de dinero; los gastos rendidos alimentan los costos de la obra.</p></div>';
}
function centralMatrixScreen() {
  if (!admin()) return head("Acceso restringido");
  const rows = costs().filter((r) => matchP(r.p) && matchD(r.d) && (!filters.cashUser || (r.resp || r.by) === filters.cashUser) && (!filters.source || (r.paymentSource || "Empresa") === filters.source));
  const groups = new Map();
  for (const r of rows) {
    const who = r.resp || r.by || "", k = [r.p, who, r.b || "", r.cat].join("|");
    if (!groups.has(k)) groups.set(k, { p: r.p, user: who, b: r.b, cat: r.cat, Caja: 0, Empresa: 0 });
    groups.get(k)[r.paymentSource === "Caja" ? "Caja" : "Empresa"] += cashCents(r.amount);
  }
  const caja = cashSum(rows.filter((r) => r.paymentSource === "Caja"));
  const company = cashSum(rows.filter((r) => r.paymentSource !== "Caja"));
  return head("Matriz central de gastos", button("Exportar matriz", "matrixExport") + button("Ver cajas", "nav", "Cajas de obra")) +
    toolsBar([projectFilter(), fselect("cashUser", "Responsable", opts(db.users)), fselect("source", "Origen del pago", simple(["Caja", "Empresa"])), finput("from", "Desde", "date"), finput("to", "Hasta", "date")]) +
    '<div class="stats">' + metric("Gastos de coordinadores", money(caja), "Pagados con su caja de obra") + metric("Gastos de empresa", money(company), "Pagos directos, planilla y compras de almacén") + metric("Crédito fiscal", money(sum(rows, (r) => r.credit)), "IGV de las facturas") + metric("Total consolidado", money((cashCents(caja) + cashCents(company)) / 100), "Sin duplicar transferencias ni compras vinculadas") + metric("Registros", rows.length, "Según los filtros seleccionados") + '</div>' +
    panel("Consolidado por obra, responsable y partida", table(["Obra", "Responsable", "Partida", "Categoría", "Caja", "Empresa", "Total"], [...groups.values()].map((r) => [h(name("projects", r.p)), h(name("users", r.user)), r.b ? h(name("parts", r.b)) : "General de obra", h(r.cat), money(r.Caja / 100), money(r.Empresa / 100), money((r.Caja + r.Empresa) / 100)]))) +
    panel("Trazabilidad de cada gasto", expenseTable(rows)) +
    '<p class="hint">Los gastos del coordinador conservan su responsable y su origen. Una recepción de almacén vinculada al gasto que la pagó no vuelve a sumar ese costo.</p>';
}
function bindCashFields(selectedUser = "", selectedPart = "") {
  const p = dialog.querySelector('[name="p"]');
  const user = dialog.querySelector('[name="user"]');
  const part = dialog.querySelector('[name="b"]');
  if (part) partPicker(part, () => p.value, selectedPart, "Gasto general de obra");
  const update = () => {
    const project = get("projects", p.value);
    if (user) user.innerHTML = selectOptions(cashPeople().filter((u) => u.active && u.id === project?.owner).map((u) => [u.id, u.name]), selectedUser || project?.owner);
    const userId = user ? user.value : (selectedUser || me.id);
    const info = dialog.querySelector("#cashAvailable");
    if (info) info.textContent = "Saldo actual: " + money(cashBalance(p.value, userId).balance) + " · " + (name("users", userId));
  };
  p.addEventListener("change", () => { selectedUser = ""; part?.refill(); update(); });
  update();
}
function cashAssignmentFields() {
  return projectField() + (admin() ? field("user", "Coordinador responsable", { options: [] }) : "") + '<p id="cashAvailable" class="wide hint"></p>';
}
function checkCashTarget(p, user) {
  const project = get("projects", p), u = get("users", user);
  check(allowed(p) && project && project.owner === user && u?.active && u.role === "Coordinador", "Selecciona una obra y su coordinador activo asignado.");
  check(admin() || user === me.id, "Solo puedes operar tu propia caja.");
}
function checkCashAmount(amount, d) {
  check(Number.isFinite(+amount) && +amount > 0 && +amount <= 100000000000 && cashCents(+amount) / 100 === +amount, "Indica un importe positivo con un máximo de dos decimales.");
  check(validDate(d) && d <= today(), "Selecciona una fecha válida que no sea futura.");
}
async function cashAction(cmd, id) {
  if (!cmd.startsWith("cash") && cmd !== "matrixExport") return false;
  check(admin() || coordinator(), "Tu perfil no tiene acceso a caja.");
  if (cmd === "cashTransfer" || cmd === "cashReturn") {
    if (cmd === "cashTransfer") ensureAdmin();
    popup(cmd === "cashTransfer" ? "Asignar fondo al coordinador" : "Registrar devolución a la empresa",
      cashAssignmentFields() + fieldDate("d", "Fecha de la operación") + fieldNum("amount", "Importe (S/)", "", 0.01) + field("note", "Detalle / referencia de la transferencia", { wide: true, type: "textarea" }),
      (v) => {
        if (cmd === "cashTransfer") ensureAdmin();
        const user = admin() ? v.user : me.id;
        checkCashTarget(v.p, user); checkCashAmount(v.amount, v.d);
        check(v.note, "Describe el motivo o la referencia de la operación.");
        if (cmd === "cashReturn") validateCashTimeline(v.p, user, +v.amount, v.d);
        db[cmd === "cashTransfer" ? "cashTransfers" : "cashReturns"].push({ id: uid(), p: v.p, user, d: v.d, amount: +v.amount, note: v.note, by: me.id });
        return (cmd === "cashTransfer" ? "Fondo asignado" : "Devolución de caja") + " · " + name("users", user) + " · " + money(+v.amount);
      }, () => bindCashFields(), cmd === "cashTransfer" ? "Este desembolso aumenta la caja del coordinador. No se registra como gasto de obra." : "La devolución reduce el saldo pendiente de rendir y no altera los gastos de obra.");
    return true;
  }
  if (cmd === "cashExpense") {
    const previous = id ? get("expenses", id) : null;
    check(!id || (previous && previous.paymentSource === "Caja" && allowed(previous.p) && (admin() || previous.by === me.id)), "Gasto fuera de tu caja.");
    if (!previous) check(coordinator(), "Los gastos de caja los registra el coordinador. Gerencia puede corregir registros existentes.");
    const p = previous?.p;
    popup(previous ? "Corregir gasto de caja" : "Registrar gasto con mi caja",
      (previous ? '<p class="wide">' + h(name("projects", p)) + " · " + h(name("users", previous.by)) + '</p><input type="hidden" name="p" value="' + h(p) + '">' : projectField()) +
      partSearch() + field("b", "Partida (opcional)", { options: [], required: false }) + '<p id="cashAvailable" class="wide hint"></p>' +
      fieldDate("d", "Fecha del gasto", previous?.d || today()) + field("cat", "Categoría", { options: simple(cats), value: previous?.cat || "Personal", first: null }) +
      field("sub", "Tipo de gasto", { value: previous?.sub }) + field("who", "Proveedor o beneficiario", { value: previous?.who }) +
      field("detail", "Concepto de pago", { wide: true, value: previous?.detail }) + fieldNum("amount", "Importe pagado, con IGV (S/)", previous?.amount || "", 0.01) + taxFields(previous || {}) + invoiceFields(previous?.docNum),
      async (v) => {
        const current = id ? get("expenses", id) : null, owner = current?.by || me.id;
        check(admin() || coordinator(), "Acceso a caja requerido.");
        check(!id || (current?.paymentSource === "Caja" && (admin() || current.by === me.id)), "Gasto fuera de tu caja.");
        checkCashTarget(v.p, owner); checkCashAmount(v.amount, v.d);
        check(!v.b || validP(v.p, v.b), "La partida no pertenece a la obra seleccionada.");
        check(cats.includes(v.cat) && v.sub && v.who && v.detail, "Completa la categoría y los datos del pago.");
        validateCashTimeline(v.p, owner, +v.amount, v.d, id);
        if (id && !cloudMode()) {
          const received = sum(db.moves.filter((m) => m.expenseId === id && m.kind === "Ingreso"), (m) => m.q * m.cost);
          check(cashCents(v.amount) >= cashCents(received), "El gasto no puede ser menor que las recepciones de almacén ya vinculadas.");
        }
        readTax(v, +v.amount);
        const expenseId = id || uid();
        await addInvoice(v, "expense", expenseId, v.p);
        const row = { p: v.p, b: v.b || "", d: v.d, cat: v.cat, sub: v.sub, who: v.who, detail: v.detail, amount: +v.amount, docType: v.docType, docNum: v.docNum || "", igv: v.igv, by: owner, paymentSource: "Caja" };
        if (current) Object.assign(current, row); else db.expenses.push({ id: expenseId, ...row });
        return "Gasto de caja · " + name("users", owner) + " · " + v.detail;
      }, () => { bindCashFields(previous?.by, previous?.b); bindTax(() => value("amount")); }, "El gasto descuenta tu saldo y se refleja en la matriz central. Si compraste materiales, logística debe vincular su recepción a este gasto para evitar duplicar el costo.");
    return true;
  }
  if (cmd === "cashRef") {
    const expense = get("expenses", id);
    check(expense?.paymentSource === "Caja" && allowed(expense.p) && (admin() || expense.by === me.id), "Gasto fuera de tu caja.");
    try { await navigator.clipboard.writeText(id); notify("Referencia del gasto copiada"); }
    catch (_) { notify("Referencia del gasto: " + id); }
    return true;
  }
  if (cmd === "cashInvoice") {
    const expense = get("expenses", id);
    check(expense?.paymentSource === "Caja" && allowed(expense.p) && (admin() || expense.by === me.id), "Comprobante fuera de tu caja.");
    const inv = db.invoices.filter((i) => i.kind === "expense" && i.ref === id);
    if (!inv.length) return managerAction("attachInvoice", "expense|" + id);
    dialog.innerHTML = '<div class="row"><h2>Comprobantes del gasto</h2>' + button("Cerrar", "close") + '</div><p>' + h(expense.detail) + '</p>' + table(["Fecha", "Comprobante", ""], inv.map((i) => [date(i.d), h(i.num), button("Ver archivo", "photoView", i.id)]), { plain: true }) + button("Adjuntar otro", "cashMoreInvoice", id);
    dialog.showModal(); return true;
  }
  if (cmd === "cashMoreInvoice") { dialog.close(); return managerAction("attachInvoice", "expense|" + id); }
  if (cmd === "cashExport") {
    const cut = filters.cut || today();
    const pair = visibleCashPairs();
    const summary = [["Obra", "Coordinador", "Corte", "Asignado", "Gastos", "Devuelto", "Saldo"], ...pair.map((x) => { const b = cashBalance(x.p, x.user, cut); return [name("projects", x.p), name("users", x.user), cut, b.assigned, b.spent, b.returned, b.balance]; })];
    const movements = [["ID", "Fecha", "Obra", "Coordinador", "Tipo", "Concepto", "Partida", "Entrada", "Salida"], ...pair.flatMap((x) => cashLedger(x.p, x.user).filter((r) => r.d <= cut && matchD(r.d)).map((r) => [r.id, r.d, name("projects", r.p), name("users", r.user), r.type, r.detail, name("parts", r.b), r.credit, r.debit]))];
    await downloadBook({ "Saldos de caja": summary, "Movimientos de caja": movements }); return true;
  }
  if (cmd === "matrixExport") {
    ensureAdmin();
    const rows = costs().filter((r) => matchP(r.p) && matchD(r.d) && (!filters.cashUser || (r.resp || r.by) === filters.cashUser) && (!filters.source || (r.paymentSource || "Empresa") === filters.source));
    await downloadBook({ "Matriz central": [["ID", "Fecha", "Obra", "Responsable", "Origen", "Partida", "Categoría", "Tipo", "Proveedor", "Concepto", "Comprobante", "N.º", "Crédito fiscal", "Costo neto", "Importe"], ...rows.map((r) => [r.id, r.d, name("projects", r.p), responsible(r), r.paymentSource || "Empresa", name("parts", r.b), r.cat, r.sub, r.who, r.detail, r.docType || "", r.doc, r.credit, r.net, r.amount])] }); return true;
  }
  return false;
}
