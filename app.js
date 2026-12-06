"use strict";
const $ = (s) => document.querySelector(s),
  root = $("#root"),
  dialog = $("#dialog");
const key = "estiba.obras.v1",
  uid = () => crypto.randomUUID(),
  today = () => {
    const d = new Date();
    return [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, "0"),
      String(d.getDate()).padStart(2, "0"),
    ].join("-");
  },
  month = today().slice(0, 7),
  date = (d) => d.split("-").reverse().join("/");
const h = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const sum = (arr, fn) => arr.reduce((a, b) => a + fn(b), 0),
  money = (n) =>
    new Intl.NumberFormat("es-PE", {
      style: "currency",
      currency: "PEN",
    }).format(n),
  qty = (n) => Number(n).toLocaleString("es-PE", { maximumFractionDigits: 3 });
const roundMoney = (n) => Math.sign(n) * Math.round((Math.abs(n) + Number.EPSILON * Math.abs(n)) * 100) / 100;
const cats = [
    "Materiales",
    "Personal",
    "Equipos y maquinaria",
    "Impuestos",
    "Pólizas y seguros",
    "Otros",
  ],
  types = ["Material", "Equipo", "Herramienta", "Producto"];
const demoUsers = [
  {
    id: "store",
    name: "Logística · Demo",
    email: "almacen@dahemi.demo",
    role: "Logístico",
    active: true,
  },
  {
    id: "admin",
    name: "Gerencia · Demo",
    email: "admin@estiba.demo",
    role: "Gerente",
    active: true,
  },
  {
    id: "user",
    name: "Coordinación · Demo",
    email: "usuario@estiba.demo",
    role: "Coordinador",
    active: true,
  },
];
async function digest(s) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}
function example() {
  const d = today();
  return {
    users: demoUsers.map((u) => ({ ...u })),
    projects: [
      {
        id: "p1",
        name: "Edificio Los Cedros",
        site: "Lima · Ate",
        owner: "user",
        start: month + "-01",
        end: d,
        status: "En ejecución",
      },
      {
        id: "p2",
        name: "Ampliación Santa Clara",
        site: "Lima · Santa Clara",
        owner: "user",
        start: d,
        end: d,
        status: "Planificado",
      },
    ],
    parts: [
      {
        id: "b1",
        p: "p1",
        code: "01.01",
        name: "Encofrado de columnas",
        unit: "m²",
        q: 40,
        price: 50,
      },
      {
        id: "b2",
        p: "p1",
        code: "01.02",
        name: "Armado de acero",
        unit: "kg",
        q: 600,
        price: 9,
      },
      {
        id: "b3",
        p: "p2",
        code: "01.01",
        name: "Trabajos preliminares",
        unit: "glb",
        q: 1,
        price: 3500,
      },
    ],
    items: [
      {
        id: "i1",
        name: "Madera para encofrado",
        type: "Material",
        group: "Madera",
        unit: "tabla",
        min: 5,
      },
      {
        id: "i2",
        name: "Alambre recocido N.º 16",
        type: "Material",
        group: "Acero",
        unit: "kg",
        min: 3,
      },
      {
        id: "i3",
        name: "Vibradora de concreto",
        type: "Equipo",
        group: "Compactación",
        unit: "und",
        min: 1,
      },
    ],
    moves: [
      {
        id: "m1",
        i: "i1",
        kind: "Ingreso",
        type: "Material",
        group: "Madera",
        q: 20,
        cost: 40,
        p: "p1",
        b: "b1",
        d,
        by: "user",
        note: "Compra de madera",
      },
      {
        id: "m2",
        i: "i2",
        kind: "Ingreso",
        type: "Material",
        group: "Acero",
        q: 10,
        cost: 20,
        p: "p1",
        b: "b1",
        d,
        by: "user",
        note: "Compra de alambre",
      },
      {
        id: "m3",
        i: "i3",
        kind: "Ingreso",
        q: 1,
        cost: 0,
        p: "p1",
        b: "b1",
        d,
        by: "admin",
        note: "Saldo inicial",
      },
      {
        id: "m4",
        i: "i1",
        kind: "Salida",
        q: 4,
        cost: 0,
        p: "p1",
        b: "b1",
        d,
        by: "user",
        note: "Entrega confirmada",
        delivery: "e2",
      },
    ],
    alloc: [{ id: "a1", p: "p1", b: "b1", i: "i1", q: 10, d, by: "user" }],
    deliveries: [
      {
        id: "e1",
        a: "a1",
        q: 3,
        d,
        status: "Pendiente",
        sender: "Luis Rojas",
        receiver: "Marta León",
        note: "Primer piso",
        actual: "",
      },
      {
        id: "e2",
        a: "a1",
        q: 4,
        d,
        status: "Completada",
        sender: "Luis Rojas",
        receiver: "Marta León",
        note: "Recibido en obra",
        actual: d,
      },
    ],
    expenses: [
      {
        id: "g1",
        p: "p1",
        b: "b2",
        d,
        cat: "Personal",
        sub: "Oficial de obra",
        who: "Jorge Pérez",
        detail: "Jornal de habilitación",
        amount: 180,
      },
      {
        id: "g2",
        p: "p1",
        b: "b2",
        d,
        cat: "Equipos y maquinaria",
        sub: "Dobladora",
        who: "Equipos del Sur",
        detail: "Alquiler por jornada",
        amount: 120,
      },
    ],
    docs: [],
    audit: [],
  };
}
let db,
  me,
  page = "Resumen",
  filters = {},
  detailProject = "",
  timer,
  persistedSnapshot,
  saving = false,
  lastSync = "";
const cloudMode = () => Boolean(window.EstibaCloud?.isConfigured());
const clone = (data) => JSON.parse(JSON.stringify(data));
const get = (table, id) => (db?.[table] || []).find((x) => x.id === id),
  name = (t, id) => get(t, id)?.name || "—",
  admin = () => me?.role === "Gerente",
  projects = () =>
    db.projects.filter(
      (p) => admin() || (coordinator() && p.owner === me.id) || (logistics() && p.storekeeper === me.id),
    ),
  allowed = (id) => projects().some((p) => p.id === id);
const validP = (p, b) => allowed(p) && get("parts", b)?.p === p;
function costs() {
  return [
    ...db.expenses,
    ...db.moves
      .filter((x) => x.kind === "Ingreso" && x.cost > 0 && x.p && !x.expenseId)
      .map((x) => {
        const item = get("items", x.i);
        return {
          ...x,
          cat:
            (x.type || item?.type) === "Equipo"
              ? "Equipos y maquinaria"
              : "Materiales",
          sub: x.group || item?.group || "",
          who: x.who || "—",
          detail: item?.name || "Compra de almacén",
          amount: roundMoney(x.q * x.cost),
        };
      }),
  ];
}
const budget = (b) => roundMoney(b.q * b.price);
const delivered = (a, status) =>
  sum(
    db.deliveries.filter((x) => x.a === a && (!status || x.status === status)),
    (x) => x.q,
  );
const stockScope = (row, p = filters.p || "") =>
  p ? row.p === p : (row.p ? allowed(row.p) : admin());
const stock = (i, p) =>
  sum(
    db.moves.filter((x) => x.i === i && stockScope(x, p)),
    (x) => (x.kind === "Ingreso" ? 1 : -1) * x.q,
  );
const reserved = (i, p) =>
  sum(
    db.alloc.filter((x) => x.i === i && stockScope(x, p)),
    (x) => x.q - delivered(x.id, "Completada"),
  );
const available = (i, p) => Math.round((stock(i, p) - reserved(i, p)) * 1000) / 1000;
function notify(msg) {
  $("#notice").textContent = msg;
  clearTimeout(timer);
  timer = setTimeout(() => ($("#notice").textContent = ""), 3200);
}
async function persist() {
  check(!saving, "Espera a que termine el guardado en curso.");
  saving = true;
  const before = persistedSnapshot ? clone(persistedSnapshot) : null;
  try {
    if (cloudMode()) {
      check(me?.active, "Inicia sesión para guardar en Supabase.");
      const result = await EstibaCloud.save(db, before);
      db = result.db;
      me = result.me;
      upgradeManagement(db);
      upgradeCash(db);
      lastSync = new Date().toLocaleTimeString("es-PE");
    } else {
      localStorage.setItem(key, JSON.stringify(db));
    }
    persistedSnapshot = clone(db);
  } catch (error) {
    if (before) db = before;
    throw error;
  } finally {
    saving = false;
  }
}

function button(label, act, id = "", cls = "") {
  return (
    '<button class="' +
    cls +
    '" data-cmd="' +
    act +
    '" data-id="' +
    h(id) +
    '">' +
    h(label) +
    "</button>"
  );
}
const brand =
  '<div class="brand"><img src="marca/dahemi.jpg" alt="DAHEMI Company SAC"></div>';
function structure() {
  const point = (x, y, z) =>
    [25 + x * 46 + y * 27, 160 + x * 7 - y * 15 - z * 32].join(",");
  let paths = "";
  for (let z = 0; z < 4; z++) {
    for (let x = 0; x < 6; x++) {
      paths += "M" + point(x, 0, z) + "L" + point(x, 3, z);
      if (z === 0)
        for (let y = 0; y < 4; y++)
          paths += "M" + point(x, y, 0) + "L" + point(x, y, 3);
    }
    for (let y = 0; y < 4; y++)
      paths += "M" + point(0, y, z) + "L" + point(5, y, z);
  }
  return (
    '<svg class="blueprint" aria-hidden="true" viewBox="0 0 365 210"><defs><pattern id="grid" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".7" fill="#719585"/></pattern></defs><rect width="100%" height="100%" fill="url(#grid)"/><path d="' +
    paths +
    '" fill="none" stroke="#a3bd9b" stroke-width="1.1"/><path d="M25 160L255 195L336 150" fill="none" stroke="#edc18a" stroke-width="3"/></svg>'
  );
}
function login() {
  const connected = cloudMode();
  root.innerHTML =
    '<div class="login"><section class="hero">' + brand +
    '<div><h1>Tu obra.<br><em>Bajo control.</em></h1><p>Presupuesto, avance, caja y almacén en un mismo lugar. Cada responsable, con sus funciones.</p>' +
    structure() + '</div><span class="over">DAHEMI COMPANY SAC · ESTIBA 2.0</span></section>' +
    '<section class="loginform"><div><span class="over">' + (connected ? 'Base de datos compartida' : 'Demostración local') +
    '</span><h2>Iniciar sesión</h2><p>' + (connected ? 'Ingresa con tu cuenta de Supabase Auth.' : 'Prueba los tres perfiles con datos de ejemplo.') +
    '</p><form id="login"><label>Correo electrónico<input name="email" type="email" required autocomplete="username" placeholder="nombre@empresa.com"></label>' +
    '<label>Contraseña<div class="password"><input name="pass" type="password" required autocomplete="current-password"><button type="button" id="show">Ver</button></div></label>' +
    '<p class="error" role="alert"></p><button class="primary">Ingresar →</button></form>' +
    (connected ? '<div class="connection-note"><span class="status-dot"></span>Supabase configurado · acceso con credenciales reales</div>' :
      '<small>Cuentas de demostración</small><div class="demo">' + button('Gerente','demo','admin') + button('Coordinador','demo','user') + button('Logístico','demo','store') +
      '</div><p class="hint">Los ejemplos se guardan solo en este navegador. Para compartir datos entre equipos, configura Supabase.</p>') +
    '<div class="login-config">' + button(connected ? 'Revisar conexión' : 'Conectar con Supabase','sbConfigure') +
    '</div></div></section></div>';
  $('#show').onclick = (event) => {
    const f = $('#login').elements.pass;
    f.type = f.type === 'password' ? 'text' : 'password';
    event.target.textContent = f.type === 'password' ? 'Ver' : 'Ocultar';
  };
  $('#login').onsubmit = async (event) => {
    event.preventDefault();
    const form = event.target, f = form.elements, submit = form.querySelector('.primary');
    submit.disabled = true;
    form.querySelector('.error').textContent = '';
    try {
      if (cloudMode()) {
        const state = await EstibaCloud.login(f.email.value.trim(), f.pass.value);
        adoptState(state);
      } else {
        const u = db.users.find(u => u.active && u.email.toLowerCase() === f.email.value.trim().toLowerCase());
        check(u && u.hash === await digest(f.pass.value), 'Revisa tu correo y contraseña.');
        me = u;
        sessionStorage.setItem(key, u.id);
      }
      navigate(logistics() ? 'Almacén' : 'Resumen');
    } catch (error) {
      form.querySelector('.error').textContent = error.message || 'No se pudo iniciar sesión.';
      submit.disabled = false;
    }
  };
}
function adoptState(state) {
  db = state.db;
  me = state.me;
  upgradeManagement(db);
  upgradeCash(db);
  persistedSnapshot = clone(db);
  lastSync = new Date().toLocaleTimeString('es-PE');
}
function accessiblePages() {
  if (admin()) return Object.keys(navs).filter(n => n !== 'Mi caja');
  if (coordinator()) return ['Resumen','Proyectos','Cronograma','Reporte diario','Partidas','Mi caja','Datos'];
  if (logistics()) return ['Almacén','Datos'];
  return [];
}
const navs = {
  Resumen: "◫",
  Proyectos: "▦",
  Cronograma: "▥",
  "Reporte diario": "✎",
  Partidas: "≡",
  Almacén: "▧",
  Administración: "◒",
  "Cajas de obra": "S/",
  "Mi caja": "S/",
  "Matriz central": "▤",
  Datos: "⇄",
  Usuarios: "◎",
  Conexión: "◉",
};
let warehouseTab = "Existencias",
  financeTab = "Indicadores";
function navigate(n) {
  page = accessiblePages().includes(n) ? n : accessiblePages()[0];
  n = page;
  detailProject = "";
  filters = {};
  if (n === "Resumen" || n === "Cronograma" || n === "Reporte diario")
    filters.p = projects()[0]?.id || "";
  if (n === "Almacén") { warehouseTab = "Existencias"; filters.p = projects()[0]?.id || ""; }
  if (n === "Administración") financeTab = "Indicadores";
  render();
}
function render() {
  if (!me) {
    login();
    return;
  }
  const pages = accessiblePages();
  if (!pages.includes(page)) page = pages[0] || "Resumen";
  root.innerHTML =
    '<div class="layout"><aside class="side">' +
    button("Menú", "menu", "", "mobilemenu") +
    brand +
    '<span class="over">Espacio de trabajo</span><nav>' +
    pages
      .map(
        (n) =>
          '<button data-cmd="nav" data-id="' +
          n +
          '" class="' +
          (n === page ? "active" : "") +
          '"><span class="ico" aria-hidden="true">' +
          navs[n] +
          "</span>" +
          n +
          "</button>",
      )
      .join("") +
    "</nav><footer><strong>" +
    h(me.name) +
    "</strong><br><small>" +
    h(me.role) +
    "</small>" +
    button("Cerrar sesión", "logout", "", "exit") +
    '</footer></aside><div class="workspace"><header class="top">Operaciones &nbsp; / &nbsp; <b>' +
    h(page) +
    "</b>" +
    (admin() ? alertButton() : "") +
    '<span class="connection-badge ' + (cloudMode() ? 'online' : 'local') + '">' +
    (cloudMode() ? '● Supabase' : '● Demo local') + '</span>' +
    (cloudMode() ? button('Actualizar', 'sbRefresh', '', 'compact') : '') +
    "<time>" +
    date(today()) +
    '</time></header><section class="page" id="page"></section></div></div>';
  body();
}
const opts = (arr, id = "id", prop = "name") =>
    arr.map((x) => [x[id], x[prop]]),
  simple = (arr) => arr.map((s) => [s, s]);
function selectOptions(arr, chosen, first = "Seleccionar…") {
  return (
    (first !== null ? '<option value="">' + h(first) + "</option>" : "") +
    arr
      .map(
        ([k, v]) =>
          '<option value="' +
          h(k) +
          '" ' +
          (String(k) === String(chosen) ? "selected" : "") +
          ">" +
          h(v) +
          "</option>",
      )
      .join("")
  );
}
const pill = (s) =>
  '<span class="pill ' +
  (["Pendiente", "Stock bajo", "Planificado", "Inactivo"].includes(s)
    ? "amber"
    : "") +
  '">' +
  h(s) +
  "</span>";
const table = (headers, rows) =>
  '<div class="tablewrap"><table><thead><tr>' +
  headers.map((x) => "<th>" + h(x) + "</th>").join("") +
  "</tr></thead><tbody>" +
  rows
    .map(
      (row) => "<tr>" + row.map((x) => "<td>" + x + "</td>").join("") + "</tr>",
    )
    .join("") +
  "</tbody></table>" +
  (!rows.length
    ? '<p class="empty">Sin registros para esta consulta.</p>'
    : "") +
  "</div>";
const head = (title, actions = "") =>
  '<div class="head"><div><div class="over">' +
  (admin() ? "Administración" : "Operaciones de obra") +
  "</div><h1>" +
  h(title) +
  '</h1></div><div class="actions">' +
  actions +
  "</div></div>";
const panel = (title, content) =>
  '<section class="panel"><h2>' + h(title) + "</h2>" + content + "</section>";
const metric = (label, value, sub) =>
  '<div class="metric"><small>' +
  h(label) +
  "</small><strong>" +
  h(value) +
  "</strong><span>" +
  h(sub) +
  "</span></div>";
function fselect(key, label, options) {
  return (
    "<label>" +
    label +
    '<select data-filter="' +
    key +
    '">' +
    selectOptions(options, filters[key], "Todos") +
    "</select></label>"
  );
}
function finput(key, label, type) {
  return (
    "<label>" +
    label +
    '<input type="' +
    type +
    '" data-filter="' +
    key +
    '" value="' +
    h(filters[key] || (key === "cut" ? today() : "")) +
    '"></label>'
  );
}
function toolsBar(fields) {
  return (
    '<div class="toolbar">' +
    fields.join("") +
    button("Limpiar", "clear") +
    "</div>"
  );
}
const projectFilter = () => fselect("p", "Proyecto", opts(projects())),
  matchP = (p) => allowed(p) && (!filters.p || filters.p === p),
  matchD = (d) =>
    (!filters.month || d.startsWith(filters.month)) &&
    (!filters.from || d >= filters.from) &&
    (!filters.to || d <= filters.to);
const relatedD = (e) => get("alloc", e.a),
  projectSpend = (p) =>
    sum(
      costs().filter((x) => x.p === p),
      (x) => x.amount,
    );
const allocRows = (as) =>
  as.map((a) => [
    h(name("items", a.i)),
    h(name("parts", a.b)),
    qty(a.q),
    qty(delivered(a.id, "Completada")),
    qty(a.q - delivered(a.id)),
    date(a.d),
    h(name("users", a.by)),
  ]);
function expenseScreen() {
  const gs = costs()
    .filter(
      (x) =>
        matchP(x.p) && matchD(x.d) && (!filters.cat || x.cat === filters.cat),
    )
    .sort((a, b) => b.d.localeCompare(a.d));
  return (
    head(
      "Gastos de obra",
      button("Registrar compra", "move", "", "") +
        button("Registrar gasto", "expense", "", "primary"),
    ) +
    panel(
      "Detalle de gastos",
      toolsBar([
        projectFilter(),
        finput("month", "Mes", "month"),
        fselect("cat", "Categoría", simple(cats)),
      ]) +
        '<div class="line">Total del período<b>' +
        money(sum(gs, (x) => x.amount)) +
        "</b></div>" +
        table(
          [
            "Fecha",
            "Proyecto / partida",
            "Categoría",
            "Tipo",
            "Concepto",
            "Personal / proveedor",
            "Importe",
          ],
          gs.map((x) => [
            date(x.d),
            h(name("projects", x.p)) +
              "<br><small>" +
              h(name("parts", x.b)) +
              "</small>",
            h(x.cat),
            h(x.sub),
            h(x.detail),
            h(x.who),
            money(x.amount),
          ]),
        ),
    )
  );
}
function inventory() {
  const is = db.items.filter(
    (i) =>
      (!filters.type || i.type === filters.type) &&
      (!filters.low || available(i.id) <= i.min) &&
      (!filters.search ||
        i.name.toLowerCase().includes(filters.search.toLowerCase())),
  );
  return (
    head(
      "Inventario",
      button("Registrar movimiento", "move", "", "primary") +
        (canManageWarehouse() ? button("Nuevo recurso", "item") : ""),
    ) +
    panel(
      "Existencias del almacén",
      toolsBar([
        projectFilter(),
        finput("search", "Buscar recurso", "search"),
        fselect("type", "Tipo", simple(types)),
        fselect("low", "Disponibilidad", [["1", "Solo stock bajo"]]),
      ]) +
        table(
          [
            "Recurso",
            "Tipo / categoría",
            "Físico",
            "Reservado",
            "Disponible",
            "Mínimo",
            "Estado",
            "",
          ],
          is.map((i) => [
            h(i.name) + "<br><small>" + h(i.unit) + "</small>",
            h(i.type) + " / " + h(i.group),
            qty(stock(i.id)),
            qty(reserved(i.id)),
            qty(available(i.id)),
            qty(i.min),
            pill(available(i.id) <= i.min ? "Stock bajo" : "Disponible"),
            canManageWarehouse() ? button("Editar", "item", i.id) : "",
          ]),
        ),
    )
  );
}
const visibleMove = (x) => (x.p ? matchP(x.p) : admin() && !filters.p);
function movements() {
  const ms = db.moves
    .filter(
      (x) =>
        visibleMove(x) &&
        matchD(x.d) &&
        (!filters.status || x.kind === filters.status),
    )
    .slice()
    .reverse();
  return (
    head("Movimientos", button("Registrar movimiento", "move", "", "primary")) +
    panel(
      "Kárdex de almacén",
      toolsBar([
        projectFilter(),
        finput("from", "Desde", "date"),
        finput("to", "Hasta", "date"),
        fselect("status", "Movimiento", simple(["Ingreso", "Salida"])),
      ]) +
        table(
          [
            "Fecha",
            "Tipo",
            "Recurso",
            "Cantidad",
            "Proyecto / partida",
            "Responsable",
            "Detalle",
          ],
          ms.map((x) => [
            date(x.d),
            pill(x.kind),
            h(name("items", x.i)),
            qty(x.q),
            h(name("projects", x.p)) + " / " + h(name("parts", x.b)),
            h(name("users", x.by)),
            h(x.note),
          ]),
        ),
    ) +
    (admin()
      ? panel(
          "Historial de modificaciones",
          table(
            ["Fecha", "Responsable", "Acción"],
            db.audit
              .slice()
              .reverse()
              .filter((x) => matchD(x.d) && (!filters.p || x.p === filters.p))
              .map((x) => [date(x.d), h(name("users", x.by)), h(x.action)]),
          ),
        )
      : "")
  );
}
function deliveries() {
  const es = db.deliveries.filter(
    (e) =>
      matchP(relatedD(e).p) &&
      matchD(e.d) &&
      (!filters.status || e.status === filters.status),
  );
  return (
    head(
      "Entregas y recepción",
      button("Asignar recurso", "allocate") +
        button("Programar entrega", "deliver", "", "primary"),
    ) +
    panel(
      "Seguimiento de entregas",
      toolsBar([
        projectFilter(),
        finput("from", "Desde", "date"),
        finput("to", "Hasta", "date"),
        fselect("status", "Estado", simple(["Pendiente", "Completada"])),
      ]) +
        table(
          [
            "Proyecto / recurso",
            "Cantidad",
            "Programada",
            "Entrega → recepción",
            "Estado",
            "Recepción",
            "Observaciones / incidencias",
            "",
          ],
          es.map((e) => {
            const a = relatedD(e);
            return [
              h(name("projects", a.p)) +
                "<br><small>" +
                h(name("items", a.i)) +
                "</small>",
              qty(e.q),
              date(e.d),
              h(e.sender) + " → " + h(e.receiver),
              pill(e.status),
              e.actual ? date(e.actual) : "—",
              h(e.note),
              (e.status === "Pendiente"
                ? button("Recibir", "receive", e.id)
                : "") + button("Evidencia", "docDelivery", e.id),
            ];
          }),
        ),
    )
  );
}
function docTable(ds) {
  return table(
    ["Archivo", "Proyecto", "Asociado a", "Fecha", "Acción"],
    ds.map((x) => [
      h(x.name) + "<br><small>" + h(x.type) + "</small>",
      h(name("projects", x.p)),
      h(
        x.e
          ? "Entrega · " + name("items", relatedD(get("deliveries", x.e)).i)
          : x.i
            ? name("items", x.i)
            : "Proyecto",
      ),
      date(x.d),
      button(x.url ? "Abrir OneDrive" : "Descargar", "openDoc", x.id),
    ]),
  );
}
function documents() {
  return (
    head(
      "Documentos",
      (admin() ? button("Configurar OneDrive", "cloudConfig") : "") +
        button(
          Drive.ready() ? "Desconectar OneDrive" : "Conectar OneDrive",
          "cloud",
        ) +
        button("Adjuntar documento", "doc", "", "primary"),
    ) +
    panel(
      "Archivos por proyecto",
      toolsBar([projectFilter()]) +
        docTable(db.docs.filter((x) => matchP(x.p))),
    )
  );
}
function users() {
  return (
    head("Usuarios", button("Crear usuario", "user", "", "primary")) +
    panel(
      "Equipo de trabajo",
      table(
        ["Nombre", "Correo", "Rol", "Estado", ""],
        db.users.map((x) => [
          h(x.name),
          h(x.email),
          h(x.role),
          pill(x.active ? "Activo" : "Inactivo"),
          button("Editar", "user", x.id),
        ]),
      ),
    )
  );
}
function reportData() {
  const ps = projects().filter((p) => matchP(p.id)),
    gs = costs().filter((x) => matchP(x.p) && matchD(x.d)),
    bs = db.parts.filter((b) => matchP(b.p)),
    es = db.deliveries.filter(
      (e) =>
        matchP(relatedD(e).p) &&
        matchD(e.d) &&
        (!filters.status || e.status === filters.status),
    );
  return {
    "Avance físico": [
      [
        "Obra",
        "Partida",
        "Meta",
        "Unidad",
        "Ejecutado al corte",
        "Peso en la obra (%)",
        "Inicio programado",
        "Fin programado",
      ],
      ...bs.map((b) => [
        name("projects", b.p),
        b.name,
        b.q,
        b.unit,
        installed(b.id, filters.to || today()),
        (100 * budget(b)) /
          (sum(
            db.parts.filter((i) => i.p === b.p),
            budget,
          ) || 1),
        b.start || "",
        b.end || "",
      ]),
    ],
    "Reportes diarios": [
      ["Obra", "Partida", "Fecha", "Metrado", "Responsable", "Observaciones"],
      ...db.daily
        .filter((r) => matchP(r.p) && matchD(r.d))
        .map((r) => [
          name("projects", r.p),
          name("parts", r.b),
          r.d,
          r.q,
          name("users", r.by),
          r.note,
        ]),
    ],
    Cobros: [
      ["Obra", "Fecha", "Cliente", "Concepto", "Importe"],
      ...db.receipts
        .filter((r) => matchP(r.p) && matchD(r.d))
        .map((r) => [name("projects", r.p), r.d, r.who, r.detail, r.amount]),
    ],
    Requerimientos: [
      ["Obra", "Partida", "Fecha", "Recurso", "Cantidad", "Estado"],
      ...db.requests
        .filter((r) => matchP(r.p) && matchD(r.d))
        .map((r) => [
          name("projects", r.p),
          name("parts", r.b),
          r.d,
          name("items", r.i),
          r.q,
          r.status,
        ]),
    ],
    "Rentabilidad acumulada": [
      [
        "Proyecto",
        "Presupuesto total",
        "Gasto acumulado",
        "Margen acumulado",
        "Rentabilidad (%)",
      ],
      ...ps.map((p) => {
        const t = sum(
            bs.filter((b) => b.p === p.id),
            budget,
          ),
          g = projectSpend(p.id);
        return [p.name, t, g, t - g, t ? ((t - g) / t) * 100 : ""];
      }),
    ],
    Partidas: [
      [
        "Proyecto",
        "Partida",
        "Descripción",
        "Unidad",
        "Metrado",
        "Precio unitario",
        "Presupuesto",
        "Gasto del período",
      ],
      ...bs.map((b) => [
        name("projects", b.p),
        b.code,
        b.name,
        b.unit,
        b.q,
        b.price,
        budget(b),
        sum(
          gs.filter((x) => x.b === b.id),
          (x) => x.amount,
        ),
      ]),
    ],
    "Gastos del período": [
      [
        "Fecha",
        "Proyecto",
        "Partida",
        "Categoría",
        "Tipo",
        "Concepto",
        "Proveedor o personal",
        "Importe",
      ],
      ...gs.map((x) => [
        x.d,
        name("projects", x.p),
        name("parts", x.b),
        x.cat,
        x.sub,
        x.detail,
        x.who,
        x.amount,
      ]),
    ],
    Entregas: [
      [
        "Fecha programada",
        "Proyecto",
        "Recurso",
        "Cantidad",
        "Entrega",
        "Recibe",
        "Fecha recepción",
        "Estado",
        "Incidencias",
      ],
      ...es.map((e) => {
        const a = relatedD(e);
        return [
          e.d,
          name("projects", a.p),
          name("items", a.i),
          e.q,
          e.sender,
          e.receiver,
          e.actual,
          e.status,
          e.note,
        ];
      }),
    ],
    Movimientos: [
      [
        "Fecha",
        "Recurso",
        "Proyecto",
        "Partida",
        "Tipo",
        "Cantidad",
        "Costo unitario",
      ],
      ...db.moves
        .filter((x) => visibleMove(x) && matchD(x.d))
        .map((x) => [
          x.d,
          name("items", x.i),
          name("projects", x.p),
          name("parts", x.b),
          x.kind,
          x.q,
          x.cost,
        ]),
    ],
    "Inventario actual": [
      [
        "Recurso",
        "Categoría",
        "Unidad",
        "Físico",
        "Reservado",
        "Disponible",
        "Mínimo",
      ],
      ...db.items.map((i) => [
        i.name,
        i.group,
        i.unit,
        stock(i.id),
        reserved(i.id),
        available(i.id),
        i.min,
      ]),
    ],
  };
}
function reports() {
  const sheets = reportData();
  return (
    head("Reportes", button("Descargar Excel", "excel", "", "primary")) +
    panel(
      "Consulta de operaciones",
      toolsBar([
        projectFilter(),
        finput("from", "Desde", "date"),
        finput("to", "Hasta", "date"),
        fselect(
          "status",
          "Estado de entrega",
          simple(["Pendiente", "Completada"]),
        ),
      ]) +
        "<small>Las fechas filtran los movimientos, los gastos y las entregas programadas. La rentabilidad es acumulada y el inventario refleja el saldo actual.</small>",
    ) +
    Object.entries(sheets)
      .map(([n, [headers, ...rows]]) =>
        panel(
          n,
          table(
            headers,
            rows.map((r) =>
              r.map((v) => (typeof v === "number" ? qty(v) : h(v))),
            ),
          ),
        ),
      )
      .join("")
  );
}
function body() {
  const views = {
    Resumen: siteDashboard,
    Proyectos: siteProjects,
    Cronograma: scheduleScreen,
    "Reporte diario": dailyScreen,
    Partidas: partsControl,
    Almacén: warehouse,
    Administración: financialControl,
    "Cajas de obra": cashScreen,
    "Mi caja": cashScreen,
    "Matriz central": centralMatrixScreen,
    Datos: importExportScreen,
    Usuarios: users,
    Conexión: connectionScreen,
  };
  $("#page").innerHTML = views[page]();
}
function field(
  k,
  label,
  {
    type = "text",
    value = "",
    options,
    required = true,
    wide = false,
    min,
    step,
    max,
    first,
    extra = "",
  } = {},
) {
  const attrs =
    ' name="' +
    k +
    '" ' +
    (required ? "required" : "") +
    " " +
    (min !== undefined ? 'min="' + min + '"' : "") +
    " " +
    (max !== undefined ? 'max="' + max + '"' : "") +
    " " +
    (step ? 'step="' + step + '"' : "") +
    " " +
    extra;
  let input = options
    ? "<select" +
      attrs +
      ">" +
      selectOptions(options, value, first) +
      "</select>"
    : type === "textarea"
      ? "<textarea" + attrs + ">" + h(value) + "</textarea>"
      : '<input type="' +
        type +
        '"' +
        attrs +
        " " +
        (type === "file" ? "" : 'value="' + h(value) + '"') +
        ">";
  return (
    '<label class="' +
    (wide ? "wide" : "") +
    '">' +
    h(label) +
    input +
    "</label>"
  );
}
const fieldNum = (k, label, value = "", min = 0, step = ".01") =>
  field(k, label, { type: "number", value, min, step });
const fieldDate = (k, label, value = today()) =>
  field(k, label, { type: "date", value });
function projectField(v) {
  return field("p", "Proyecto", {
    options: opts(projects()),
    value: v || filters.p || detailProject || projects()[0]?.id,
  });
}
function partField() {
  return field("b", "Partida del presupuesto", { options: [] });
}
const itemField = () =>
  field("i", "Recurso de inventario", { options: opts(db.items) });
function check(ok, msg) {
  if (!ok) throw Error(msg);
}
const value = (k) => dialog.querySelector('[name="' + k + '"]')?.value || "";
function bindParts() {
  const p = dialog.querySelector("[name=p]"),
    b = dialog.querySelector("[name=b]");
  const update = () => {
    b.innerHTML = selectOptions(
      db.parts
        .filter((x) => x.p === p.value)
        .map((x) => [x.id, x.code + " · " + x.name]),
      "",
    );
  };
  p.addEventListener("change", update);
  update();
}
function popup(title, fields, save, after, tip = "") {
  dialog.innerHTML =
    '<div class="row"><h2>' +
    h(title) +
    "</h2>" +
    button("Cerrar", "close") +
    "</div>" +
    (tip ? '<p style="margin-bottom:16px">' + h(tip) + "</p>" : "") +
    '<form id="edit"><div class="formgrid">' +
    fields +
    '</div><p role="alert" class="error"></p><div class="actions"><button type="button" data-cmd="close">Cancelar</button><button class="primary">Guardar</button></div></form>';
  dialog.showModal();
  after?.();
  const form = $("#edit");
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const submit = form.querySelector(".primary");
    submit.disabled = true;
    const vals = Object.fromEntries(new FormData(form));
    for (const k in vals)
      if (typeof vals[k] === "string") vals[k] = vals[k].trim();
    const commit = async () => {
      if (!cloudMode()) {
        const latest = localStorage.getItem(key);
        if (latest) db = JSON.parse(latest);
        upgradeManagement(db);
        upgradeCash(db);
        persistedSnapshot = clone(db);
        me = get("users", sessionStorage.getItem(key));
      }
      check(me?.active, "La sesión ya no está activa.");
      const audit = await save(vals);
      if (vals.p) check(allowed(vals.p), "Proyecto fuera de tu perfil.");
      db.audit.push({
        id: uid(),
        d: today(),
        by: me.id,
        action: audit,
        p: vals.p || "",
      });
      await persist();
    };
    try {
      if (navigator.locks) await navigator.locks.request(key, commit);
      else await commit();
      dialog.close();
      render();
      notify("Registro guardado");
    } catch (err) {
      if (persistedSnapshot) db = clone(persistedSnapshot);
      form.querySelector(".error").textContent =
        err.name === "QuotaExceededError"
          ? "Espacio local insuficiente. Usa un vínculo de OneDrive o un archivo más pequeño."
          : err.message;
      if (cloudMode() && EstibaCloud.hasPendingCommit()) {
        form.querySelector(".error").insertAdjacentHTML("beforeend", '<div class="actions">' + button('Verificar guardado', 'sbReconcile') + '</div>');
      }
      submit.disabled = false;
    }
  };
}
const ensureAdmin = () =>
  check(admin(), "Se requiere perfil de gerente.");
function saveRow(table, id, data) {
  if (id) {
    const x = get(table, id);
    check(x, "Registro no disponible.");
    Object.assign(x, data);
  } else db[table].push({ id: uid(), ...data });
}
function openForm(cmd, id) {
  if (["project", "part", "bulk", "user"].includes(cmd)) ensureAdmin();
  if (cmd === "item") check(canManageWarehouse(), "Solo gerencia o logística administra recursos.");
  if (["move", "allocate", "deliver", "receive", "doc", "docDelivery"].includes(cmd))
    check(canManageWarehouse(), "Esta operación corresponde a gerencia o logística.");
  if (cmd === "project") {
    const x = get("projects", id) || {};
    popup(
      id ? "Editar proyecto" : "Nuevo proyecto",
      field("name", "Nombre de la obra", { value: x.name, wide: true }) +
        field("site", "Ubicación", { value: x.site }) +
        field("owner", "Coordinador responsable", {
          options: opts(db.users.filter((u) => u.active && u.role === "Coordinador")),
          value: x.owner,
        }) +
        field("storekeeper", "Logístico asignado", {
          options: opts(
            db.users.filter((u) => u.active && u.role === "Logístico"),
          ),
          value: x.storekeeper,
          required: false,
        }) +
        fieldDate("start", "Inicio", x.start) +
        fieldDate("end", "Entrega prevista", x.end) +
        field("status", "Estado", {
          options: simple(["Planificado", "En ejecución", "Finalizado"]),
          first: null,
          value: x.status,
        }),
      (v) => {
        ensureAdmin();
        check(
          v.start <= v.end,
          "La entrega debe ser posterior o igual al inicio.",
        );
        check(v.name && v.site, "Completa el nombre y la ubicación.");
        check(
          !db.parts.some(
            (b) =>
              b.p === id && b.start && (b.start < v.start || b.end > v.end),
          ),
          "Ajusta primero los plazos de las partidas que quedarían fuera de la obra.",
        );
        check(get('users',v.owner)?.role === 'Coordinador' && get('users',v.owner)?.active, 'Selecciona un coordinador activo.');
        check(!v.storekeeper || (get('users',v.storekeeper)?.role === 'Logístico' && get('users',v.storekeeper)?.active), 'Selecciona un logístico activo.');
        saveRow("projects", id, v);
        return "Proyecto actualizado · " + v.name;
      },
    );
    return;
  }
  if (cmd === "part" || cmd === "bulk") {
    const x = get("parts", id) || {},
      bulk = cmd === "bulk";
    const fields = bulk
      ? field("rows", "Una partida por línea", { type: "textarea", wide: true })
      : field("code", "Código", { value: x.code }) +
        field("name", "Descripción", { value: x.name, wide: true }) +
        field("unit", "Unidad", { value: x.unit }) +
        fieldNum("q", "Metrado", x.q, 0.001, ".001") +
        fieldNum("price", "Precio unitario contratado (S/)", x.price) +
        field("cap", "Costo objetivo total (opcional, S/)", {
          type: "number",
          min: 0,
          step: ".01",
          value: x.cap ?? "",
          required: false,
        });
    popup(
      bulk
        ? "Importar partidas desde Excel"
        : id
          ? "Editar partida"
          : "Nueva partida",
      (id
        ? '<p class="wide">' + h(name("projects", x.p)) + "</p>"
        : projectField()) + fields,
      (v) => {
        ensureAdmin();
        const p = x.p || v.p;
        let rows = bulk
          ? v.rows
              .split(/\r?\n/)
              .filter((s) => s.trim())
              .map((l) => {
                const a = l.split("\t").map((s) => s.trim());
                check(a.length === 5, "Cada fila debe tener cinco columnas.");
                return {
                  code: a[0],
                  name: a[1],
                  unit: a[2],
                  q: a[3].replace(",", "."),
                  price: a[4].replace(",", "."),
                };
              })
          : [v];
        const seen = new Set(
          db.parts
            .filter((b) => b.p === p && b.id !== id)
            .map((b) => b.code.toLowerCase()),
        );
        for (const r of rows) {
          check(
            r.code &&
              r.name &&
              r.unit &&
              String(r.q) &&
              String(r.price) &&
              Number.isFinite(+r.q) &&
              +r.q > 0 &&
              Number.isFinite(+r.price) &&
              +r.price >= 0,
            "Revisa los textos, metrados y precios.",
          );
          check(
            !seen.has(r.code.toLowerCase()),
            "Código de partida repetido: " + r.code,
          );
          seen.add(r.code.toLowerCase());
          check(
            !id || +r.q >= installed(id, "9999-12-31"),
            "El metrado no puede ser menor que lo ya ejecutado.",
          );
          saveRow("parts", id, {
            p,
            code: r.code,
            name: r.name,
            unit: r.unit,
            q: +r.q,
            price: +r.price,
            cap: r.cap == null || r.cap === "" ? null : +r.cap,
          });
        }
        return "Presupuesto actualizado · " + rows.length + " partida(s)";
      },
      null,
      bulk
        ? "Copia cinco columnas de Excel sin encabezados, en este orden: código, descripción, unidad, metrado y precio unitario. Pega los valores sin símbolo de moneda."
        : "",
    );
    return;
  }
  if (cmd === "item") {
    const x = get("items", id) || {};
    popup(
      id ? "Editar recurso" : "Nuevo recurso",
      field("name", "Nombre", { value: x.name, wide: true }) +
        field("type", "Tipo", {
          options: simple(types),
          first: null,
          value: x.type,
        }) +
        field("group", "Categoría o familia", { value: x.group }) +
        field("unit", "Unidad", {
          value: x.unit,
          extra: id ? "readonly" : "",
        }) +
        fieldNum("min", "Stock mínimo", x.min || 0, 0, ".001"),
      (v) => {
        check(canManageWarehouse(), "Solo gerencia o logística administra recursos.");
        check(v.name && v.group && v.unit, "Completa los campos del recurso.");
        check(
          !db.items.some(
            (i) => i.id !== id && i.name.toLowerCase() === v.name.toLowerCase(),
          ),
          "Ya existe ese recurso.",
        );
        saveRow("items", id, { ...v, min: +v.min });
        return "Ficha de recurso · " + v.name;
      },
    );
    return;
  }
  if (cmd === "expense") {
    ensureAdmin();
    popup(
      "Registrar gasto de obra",
      projectField() +
        partField() +
        fieldDate("d", "Fecha del gasto") +
        field("cat", "Categoría", {
          options: simple(cats),
          value: "Personal",
          first: null,
        }) +
        field("sub", "Tipo de gasto / especialidad") +
        field("who", "Personal, aseguradora o proveedor") +
        field("detail", "Concepto de pago", { wide: true }) +
        fieldNum("amount", "Importe pagado (S/)", "", 0.01) +
        invoiceFields(),
      async (v) => {
        check(validP(v.p, v.b), "Selecciona una partida del proyecto.");
        check(v.sub && v.who && v.detail, "Completa los datos del pago.");
        ensureAdmin();
        const id = uid();
        await addInvoice(v, "expense", id, v.p);
        check(Number.isFinite(+v.amount) && +v.amount > 0, 'El importe debe ser mayor que cero.');
        db.expenses.push({ ...v, id, amount: +v.amount, by: me.id, paymentSource: 'Empresa' });
        return "Gasto registrado · " + v.detail;
      },
      bindParts,
      "Para compras que ingresan al almacén, usa Registrar compra.",
    );
    return;
  }
  if (cmd === "move") {
    popup(
      "Registrar movimiento",
      field("kind", "Movimiento", {
        options: simple(["Ingreso", "Salida"]),
        first: null,
      }) +
        itemField() +
        projectField() +
        partField() +
        fieldDate("d", "Fecha") +
        fieldNum("q", "Cantidad", "", 0.001, ".001") +
        fieldNum("cost", "Precio de compra por unidad (S/)", 0) +
        field("who", "Proveedor", { required: false }) +
        field("expenseId", "ID del gasto de caja que pagó esta compra (opcional)", { required: false, wide: true }) +
        field("note", "Detalle del movimiento", { wide: true }) +
        invoiceFields(),
      async (v) => {
        check(validP(v.p, v.b), "Selecciona proyecto y partida.");
        check(v.note, "Indica el motivo.");
        check(get("items", v.i), "Selecciona un recurso.");
        if (v.kind === "Salida") v.cost = 0;
        check(Number.isFinite(+v.q) && +v.q > 0 && Number.isFinite(+v.cost) && +v.cost >= 0, 'Revisa la cantidad y el precio unitario.');
        if (v.kind === "Salida") {
          v.expenseId = '';
          check(+v.q <= available(v.i, v.p), "La cantidad supera el stock libre de esta obra.");
        }
        if (v.expenseId && !cloudMode()) {
          const expense = get('expenses',v.expenseId);
          check(expense && expense.p === v.p && expense.paymentSource === 'Caja', 'El ID debe corresponder a un gasto de caja de esta obra.');
          const received = sum(db.moves.filter(m=>m.expenseId===v.expenseId && m.kind==='Ingreso'),m=>m.q*m.cost);
          check(received + (+v.q)*(+v.cost) <= expense.amount + 0.001, 'Las recepciones enlazadas superan el gasto de caja.');
        }
        const moveId = uid();
        await addInvoice(v, "move", moveId, v.p);
        db.moves.push({
          ...v,
          q: +v.q,
          cost: v.kind === "Ingreso" ? +v.cost : 0,
          id: moveId,
          by: me.id,
          group: get("items", v.i).group,
          type: get("items", v.i).type,
        });
        return v.kind + " de almacén · " + name("items", v.i);
      },
      () => {
        bindParts();
        dialog.querySelector("[name=kind]").onchange = (e) => {
          const c = dialog.querySelector("[name=cost]");
          c.disabled = e.target.value === "Salida";
          if (c.disabled) c.value = 0;
        };
      },
      "El ingreso registra el costo una sola vez. Si la compra ya se pagó desde Caja, pega el ID del gasto que te proporciona el coordinador; así la recepción no duplica el gasto. Las salidas no generan un costo adicional.",
    );
    return;
  }
  if (cmd === "allocate") {
    popup(
      "Asignar recurso al proyecto",
      projectField(id) +
        partField() +
        itemField() +
        fieldNum("q", "Cantidad a reservar", "", 0.001, ".001") +
        fieldDate("d", "Fecha de asignación"),
      (v) => {
        check(validP(v.p, v.b), "Selecciona una partida del proyecto.");
        check(Number.isFinite(+v.q) && +v.q > 0 && +v.q <= available(v.i, v.p), "Stock disponible insuficiente en esta obra.");
        db.alloc.push({ ...v, id: uid(), by: me.id, q: +v.q });
        return "Asignación · " + name("items", v.i);
      },
      bindParts,
    );
    return;
  }
  if (cmd === "deliver") {
    const as = db.alloc.filter(
      (a) => allowed(a.p) && a.q - delivered(a.id) > 0.00001,
    );
    popup(
      "Programar entrega",
      field("a", "Asignación de proyecto", {
        wide: true,
        options: as.map((a) => [
          a.id,
          [
            name("projects", a.p),
            name("parts", a.b),
            name("items", a.i),
            qty(a.q - delivered(a.id)) + " por programar",
          ].join(" · "),
        ]),
      }) +
        fieldNum("q", "Cantidad", "", 0.001, ".001") +
        fieldDate("d", "Fecha programada") +
        field("sender", "Responsable de entrega", { value: me.name }) +
        field("receiver", "Responsable de recepción") +
        field("note", "Observaciones", {
          type: "textarea",
          required: false,
          wide: true,
        }),
      (v) => {
        const a = get("alloc", v.a);
        check(
          a && allowed(a.p) && +v.q <= a.q - delivered(a.id) + 1e-9,
          "Revisa la asignación y el saldo por programar.",
        );
        check(v.sender && v.receiver, "Indica ambos responsables.");
        db.deliveries.push({
          ...v,
          id: uid(),
          status: "Pendiente",
          q: +v.q,
          actual: "",
        });
        return "Entrega programada · " + name("items", a.i);
      },
      null,
      as.length
        ? ""
        : "Primero asigna recursos con stock disponible a una partida.",
    );
    return;
  }
  if (cmd === "receive") {
    const e = get("deliveries", id);
    if (!e || !allowed(relatedD(e).p)) return;
    popup(
      "Confirmar recepción",
      fieldDate("actual", "Fecha efectiva") +
        field("receiver", "Recibido por", { value: e.receiver }) +
        field("note", "Observaciones e incidencias", {
          type: "textarea",
          required: false,
          wide: true,
          value: e.note,
        }),
      (v) => {
        const e = get("deliveries", id),
          a = relatedD(e);
        check(
          allowed(a.p) && e.status === "Pendiente",
          "La entrega ya fue procesada o está fuera de tu perfil.",
        );
        check(v.receiver, "Indica quién recibió los recursos.");
        check(
          v.actual >= a.d,
          "La recepción no puede ser anterior a la asignación.",
        );
        Object.assign(e, v, { status: "Completada" });
        db.moves.push({
          id: uid(),
          p: a.p,
          b: a.b,
          i: a.i,
          kind: "Salida",
          q: e.q,
          d: v.actual,
          by: me.id,
          cost: 0,
          delivery: id,
          note: "Recepción · " + v.receiver,
        });
        return "Recepción confirmada · " + name("items", a.i);
      },
      null,
      name("items", relatedD(e).i) +
        " · " +
        qty(e.q) +
        " " +
        get("items", relatedD(e).i).unit,
    );
    return;
  }
  if (cmd === "user") {
    const x = get("users", id) || {};
    popup(
      id ? "Editar cuenta" : "Crear cuenta",
      field("name", "Nombre completo", { value: x.name }) +
        field("email", "Correo", { type: "email", value: x.email }) +
        field("role", "Perfil", {
          options: simple(["Coordinador", "Logístico", "Gerente"]),
          first: null,
          value: x.role,
        }) +
        field("status", "Estado", {
          options: simple(["Activo", "Inactivo"]),
          first: null,
          value: x.active === false ? "Inactivo" : "Activo",
        }) +
        field(
          "pass",
          id ? "Nueva contraseña (opcional)" : "Contraseña inicial",
          {
            type: "password",
            required: !id,
            wide: true,
            extra: 'minlength="8" autocomplete="new-password"',
          },
        ),
      async (v) => {
        ensureAdmin();
        check(
          v.name && (!v.pass || v.pass.length >= 8),
          "Revisa el nombre y la contraseña (mínimo 8 caracteres).",
        );
        check(
          !db.users.some(
            (u) =>
              u.id !== id && u.email.toLowerCase() === v.email.toLowerCase(),
          ),
          "Ese correo ya está registrado.",
        );
        check(
          id !== me.id || (v.role === "Gerente" && v.status === "Activo"),
          "Mantén activa tu cuenta de gerente.",
        );
        const data = {
          name: v.name,
          email: v.email.toLowerCase(),
          role: v.role,
          active: v.status === "Activo",
        };
        if (cloudMode()) {
          const result = await EstibaCloud.manageUser({ ...data, id: id || undefined, password: v.pass || undefined });
          adoptState(result);
        } else {
          if (v.pass) data.hash = await digest(v.pass);
          saveRow("users", id, data);
        }
        return "Cuenta actualizada · " + v.name;
      },
    );
    return;
  }
  if (cmd === "cloudConfig") {
    ensureAdmin();
    popup(
      "Configurar OneDrive",
      field("client", "ID de aplicación (cliente) de Microsoft Entra", {
        value: Drive.client(),
        wide: true,
      }),
      (v) => {
        ensureAdmin();
        Drive.configure(v.client);
        return "Configuración de OneDrive actualizada";
      },
      null,
      "Registra una aplicación de página única (SPA). URI de redirección: " +
        (location.protocol === "file:"
          ? "la URL HTTPS o localhost donde alojes index.html"
          : location.origin + location.pathname),
    );
    return;
  }
  if (cmd === "doc" || cmd === "docDelivery") {
    const docId = uid();
    const e = cmd === "docDelivery" ? get("deliveries", id) : null;
    popup(
      "Adjuntar documento",
      projectField(e ? relatedD(e).p : "") +
        field("type", "Clase de documento", {
          options: simple([
            "Acta",
            "Fotografía",
            "Evidencia",
            "Presupuesto",
            "Póliza",
            "Otro",
          ]),
          first: null,
        }) +
        field("e", "Entrega asociada", { options: [], required: false }) +
        field("i", "Recurso asociado", {
          options: opts(db.items),
          required: false,
        }) +
        field("name", "Título del documento", { wide: true }) +
        field("url", "Enlace compartido de OneDrive", {
          type: "url",
          required: false,
          wide: true,
        }) +
        field("destination", "Destino del archivo", {
          options: simple([cloudMode() ? "Supabase Storage" : "Este navegador", "OneDrive"]),
          first: null,
        }) +
        field("file", "O selecciona un archivo (local 2 MB, OneDrive 20 MB)", {
          type: "file",
          required: false,
          wide: true,
        }),
      async (v) => {
        check(
          allowed(v.p) && (!v.e || relatedD(get("deliveries", v.e)).p === v.p),
          "Revisa la obra y la entrega.",
        );
        check(v.name, "Indica el título.");
        const file = v.file;
        check(!!v.url !== !!file?.size, "Elige un archivo o un enlace.");
        const doc = {
          id: docId,
          p: v.p,
          e: v.e,
          i: v.i,
          name: v.name,
          type: v.type,
          by: me.id,
          d: today(),
        };
        if (v.url) {
          const u = new URL(v.url),
            host = u.hostname;
          check(
            u.protocol === "https:" &&
              (["1drv.ms", "onedrive.live.com"].includes(host) ||
                host.endsWith(".sharepoint.com")),
            "Ingresa un enlace HTTPS de OneDrive o SharePoint.",
          );
          doc.url = u.href;
        } else if (v.destination === "OneDrive") {
          check(file.size <= 20 * 1024 * 1024, "La carga admite hasta 20 MB.");
          doc.url = await Drive.upload(get("projects", v.p), file, docId);
        } else {
          check(file.size <= 2 * 1024 * 1024, "El archivo excede los 2 MB.");
          doc.filename = file.name;
          doc.data = await new Promise((res, rej) => {
            const r = new FileReader();
            r.onload = () => res(r.result);
            r.onerror = () => rej(Error("Error al leer el archivo."));
            r.readAsDataURL(file);
          });
        }
        db.docs.push(doc);
        return "Documento vinculado · " + v.name;
      },
      () => {
        const update = () =>
          (dialog.querySelector("[name=e]").innerHTML = selectOptions(
            db.deliveries
              .filter((x) => relatedD(x).p === value("p"))
              .map((x) => [
                x.id,
                name("items", relatedD(x).i) +
                  " · " +
                  date(x.d) +
                  " · " +
                  x.receiver,
              ]),
            e?.id,
            "Sin entrega",
          ));
        dialog.querySelector("[name=p]").onchange = update;
        update();
      },
    );
    return;
  }
}
async function action(cmd, id) {
  if (cmd === "close") return dialog.close();
  if (await connectionAction(cmd, id)) return;
  if (cmd === "demo") {
    check(!cloudMode(), "Las cuentas demo solo están disponibles en modo local.");
    const u = demoUsers.find((x) => x.id === id);
    if (!u) return;
    $("#login").elements.email.value = u.email;
    $("#login").elements.pass.value = "Estiba2026";
    $("#login .primary").focus();
    return;
  }
  if (!me) return;
  if (await cashAction(cmd, id)) return;
  if (await transferAction(cmd, id)) return;
  if (await managerAction(cmd, id)) return;
  if (cmd === "menu") return $(".side").classList.toggle("open");
  if (cmd === "nav") return navigate(id);
  if (cmd === "cloud") {
    if (Drive.ready()) {
      Drive.clear();
      body();
      notify("OneDrive desconectado");
    } else await Drive.connect(me.id);
    return;
  }
  if (cmd === "logout") {
    check(!cloudMode() || !EstibaCloud.hasPendingCommit(), "Hay un guardado pendiente de confirmación. Pulsa Actualizar antes de cerrar sesión.");
    Drive.clear();
    try {
      if (cloudMode()) await EstibaCloud.logout();
    } catch (error) {
      notify("Se cerró la sesión de este navegador. No fue posible confirmar la revocación en el servidor.");
    } finally {
      sessionStorage.removeItem(key);
      me = null;
      if (cloudMode()) { db = emptyDatabase(); persistedSnapshot = clone(db); }
    }
    return render();
  }
  if (cmd === "clear") {
    filters = {};
    return body();
  }
  if (cmd === "projectView") {
    if (!allowed(id)) return;
    page = "Proyectos";
    detailProject = id;
    return render();
  }
  if (cmd === "excel") {
    ensureAdmin();
    await downloadBook(reportData());
    return notify("Reporte Excel generado");
  }
  if (cmd === "openDoc") {
    const d = get("docs", id);
    if (!d || !allowed(d.p)) return;
    if (d.url) window.open(d.url, "_blank", "noopener,noreferrer");
    else {
      const a = document.createElement("a");
      a.href = d.data;
      a.download = d.filename;
      a.click();
    }
    return;
  }
  openForm(cmd, id);
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-cmd]");
  if (b) {
    e.preventDefault();
    action(b.dataset.cmd, b.dataset.id).catch((err) => notify(err.message));
  }
});
document.addEventListener("change", (e) => {
  if (e.target.dataset.filter) {
    filters[e.target.dataset.filter] = e.target.value;
    body();
  }
});
document.addEventListener("input", (e) => {
  if (e.target.dataset.filter === "search") {
    filters.search = e.target.value;
    body();
    const i = document.querySelector("[data-filter=search]");
    i.focus();
  }
});
window.addEventListener("storage", (event) => {
  if (cloudMode()) return;
  if (event.key === key && event.newValue) {
    try {
      db = JSON.parse(event.newValue);
      upgradeManagement(db);
      upgradeCash(db);
      persistedSnapshot = clone(db);
      const current = get('users', sessionStorage.getItem(key));
      me = current?.active ? current : null;
      if (dialog.open) dialog.close();
      render();
    } catch { notify('No se pudo actualizar la copia de esta pestaña. Recarga la página.'); }
  }
});
function emptyDatabase() {
  return Object.fromEntries(['users','projects','parts','items','moves','alloc','deliveries','expenses','docs','audit','daily','requests','invoices','receipts','cashTransfers','cashReturns'].map(k=>[k,[]]));
}
async function initialize() {
  try {
    if (cloudMode()) {
      db = emptyDatabase();
      persistedSnapshot = clone(db);
      const state = await EstibaCloud.restore();
      if (state) adoptState(state);
    } else {
      const saved = localStorage.getItem(key);
      if (saved) db = JSON.parse(saved);
      else {
        db = example();
        seedManagement(db);
        upgradeCash(db);
        if (typeof seedCash === 'function') seedCash(db);
        for (const user of db.users) user.hash = await digest('Estiba2026');
      }
      upgradeManagement(db);
      upgradeCash(db);
      await persist();
      const user = get('users', sessionStorage.getItem(key));
      me = user?.active ? user : null;
    }
    if (me) {
      page = logistics() ? 'Almacén' : 'Resumen';
      filters.p = projects()[0]?.id || '';
    }
    render();
    if (me) {
      try {
        if (await Drive.callback(me.id)) {
          navigate('Almacén');
          warehouseTab = 'Documentos';
          body();
          notify('OneDrive conectado');
        }
      } catch(error) { notify(error.message); }
    }
  } catch(error) {
    if (cloudMode()) {
      db = emptyDatabase();
      me = null;
      login();
      const err = document.querySelector('#login .error');
      if(err) err.textContent = error.message || 'No fue posible conectar con Supabase. Revisa la configuración.';
    } else {
      root.innerHTML = '<div class="startup-error"><h1>No pudimos abrir los datos locales</h1><p>' + h(error.message) + '</p><p>Abre el sistema con iniciar.bat o desde localhost. Si ya tenías registros, conserva su copia antes de limpiar el navegador.</p>' + button('Reintentar','appRetry') + '</div>';
    }
  }
}
initialize();
