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
function invoiceFields(num = "") {
  return (
    field("invoice", "N.º de factura o comprobante", { required: false, value: num }) +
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
  if (num) v.docNum = num;
  // El número puede registrarse antes de tener el archivo escaneado.
  if (!file?.size) return;
  check(num, "Indica el número del comprobante que estás adjuntando.");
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
        ? '<div class="searchable">' + cardSearch("Buscar por número, concepto u obra") + '<div class="photos">' +
            docs
              .map(
                (i) =>
                  '<figure data-card="' + h([i.num, rows.find((r) => r.id === i.ref && r.kind === i.kind).label, name("projects", i.p)].join(" ")) + '"><button data-cmd="photoView" data-id="' +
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
            '</div><p class="empty cardempty" hidden>Ningún comprobante coincide.</p></div>'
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
                ? signal("green", "Con archivo") + "<br><small>" + inv.map((x) => h(x.num)).join(", ") + "</small>"
                : r.docNum ? signal("orange", "Falta el archivo") + "<br><small>" + h(r.docNum) + "</small>" : signal("red", "Sin sustento"),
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
    tableState.clear();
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
        '<div id="previewProgress" class="wide" aria-live="polite"></div>' +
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
            $("#previewProgress").innerHTML = '<p class="hint">Selecciona una partida para ver su unidad, metrado y saldo.</p>';
            return;
          }
          const prevQty = sum(
            db.daily.filter((r) => r.b === part.id && r.id !== id),
            (r) => r.q,
          );
          $("#previewProgress").innerHTML = progressBox(part, prevQty, Number(value("q")) || 0);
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
            taxFields() +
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
          readTax(v, roundMoney(r.q * +v.cost));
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
            docType: v.docType,
            docNum: v.docNum || "",
            igv: v.igv,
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
      cmd === "buy" ? () => bindTax(() => r.q * +value("cost")) : null,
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
        field("incomeType", "Tipo de ingreso", { options: simple(incomeTypes), first: null }) +
        fieldDate("d", "Fecha de cobro") +
        field("who", "Cliente o pagador") +
        field("detail", "Concepto", { wide: true }) +
        fieldNum("amount", "Importe cobrado, con IGV (S/)", "", 0.01) +
        taxFields() +
        invoiceFields(),
      async (v) => {
        ensureAdmin();
        check(
          allowed(v.p) && v.who && v.detail && +v.amount > 0,
          "Revisa los datos del cobro.",
        );
        checkCashAmount(v.amount, v.d);
        readTax(v, +v.amount);
        const id = uid();
        await addInvoice(v, "income", id, v.p);
        db.receipts.push({ ...v, id, amount: +v.amount, by: me.id });
        return "Ingreso económico · " + v.detail;
      },
      () => bindTax(() => value("amount"), true),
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
