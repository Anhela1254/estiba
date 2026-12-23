"use strict";
/* Gráficos en SVG/HTML, sin dependencias. Azul: avance físico. Cobre: dinero gastado. Gris: lo programado. */
const compactMoney = (n) => {
  const a = Math.abs(n), s = n < 0 ? "-" : "";
  return s + "S/ " + (a >= 1e6 ? (a / 1e6).toFixed(2) + " M" : a >= 1e4 ? Math.round(a / 1e3) + " mil" : qty(Math.round(a)));
};
const clamp01 = (n) => Math.max(0, Math.min(1, n));
/* Medidor: relleno, y marca opcional de dónde debería estar. */
function meter(ratio, tone = "blue", mark = null, label = "") {
  return '<span class="meter ' + tone + '" role="img" aria-label="' + h(label || percent(ratio)) + '"><i style="width:' + (100 * clamp01(ratio)).toFixed(2) + '%"></i>' +
    (mark === null ? "" : '<em style="left:' + (100 * clamp01(mark)).toFixed(2) + '%"></em>') + "</span>";
}
function trafficLight(tone) {
  return '<span class="traffic" aria-hidden="true">' + ["red", "orange", "green"].map((t) => '<i class="' + t + (t === tone ? " on" : "") + '"></i>').join("") + "</span>";
}
/* Barras horizontales para comparar montos o cantidades de una misma medida. */
function barList(rows, { tone = "copper", format = money, max = 0, empty = "Sin datos para este corte." } = {}) {
  rows = rows.filter((r) => r.value > 0);
  if (!rows.length) return '<p class="empty">' + h(empty) + "</p>";
  const share = !max, total = sum(rows, (r) => r.value);
  max ||= Math.max(...rows.map((r) => r.value));
  return '<div class="barlist">' + rows.map((r) =>
    '<div data-tip="' + h(r.label + "\n" + format(r.value) + (share ? " (" + percent(r.value / total) + " del total)" : "") + (r.note ? "\n" + r.note : "")) + '"><span>' + h(r.label) + '</span><span class="track"><i class="' + tone + '" style="width:' + (100 * r.value / max).toFixed(2) + '%"></i></span><b>' + format(r.value) + "</b></div>").join("") + "</div>";
}
/* Avance físico y gasto del mismo título, en la misma escala de porcentaje. */
function pairedBars(rows) {
  if (!rows.length) return '<p class="empty">Carga el presupuesto para ver el avance por título.</p>';
  const cost = rows.some((r) => r.spent !== null);
  return (cost ? legend([["blue", "Avance físico"], ["copper", "Gasto respecto a su costo"]]) : "") + '<div class="paired">' + rows.map((r) =>
    '<div data-tip="' + h(r.label + "\nAvance físico: " + percent(r.real) + (r.spent === null ? "" : "\nGasto: " + money(r.amount) + " de " + money(r.base) + " (" + percent(r.spent) + ")")) + '"><span class="name">' + h(r.label) + '</span><span class="bars"><span class="track"><i class="blue" style="width:' + 100 * clamp01(r.real) + '%"></i></span>' +
    (r.spent === null ? "" : '<span class="track"><i class="' + (r.spent > 1 ? "red" : "copper") + '" style="width:' + 100 * clamp01(r.spent) + '%"></i></span>') + '</span><span class="vals"><b>' + percent(r.real) + "</b>" + (r.spent === null ? "" : "<b>" + percent(r.spent) + "</b>") + "</span></div>").join("") + "</div>";
}
const legend = (items) => '<div class="legend">' + items.map(([tone, label]) => '<span><i class="' + tone + '"></i>' + h(label) + "</span>").join("") + "</div>";
/* Columnas por período. */
function columns(rows, format = money) {
  if (!rows.some((r) => r.value)) return '<p class="empty">Sin gastos registrados en estos meses.</p>';
  const max = Math.max(...rows.map((r) => r.value));
  return '<div class="columns">' + rows.map((r) => '<div data-tip="' + h(r.label + "\n" + format(r.value)) + '"><b>' + (r.value ? compactMoney(r.value) : "") + '</b><span><i style="height:' + (100 * r.value / max).toFixed(1) + '%"></i></span><small>' + h(r.label) + "</small></div>").join("") + "</div>";
}
/* Curva S. series: [{name,tone,points:[[día,valor 0..n]]}] sobre un solo eje de porcentaje. */
function lineChart(series, start, span, cutDay) {
  const W = 720, H = 268, L = 46, R = 96, T = 14, B = 30;
  const top = Math.max(1, Math.ceil(Math.max(0, ...series.flatMap((s) => s.points.map((p) => p[1]))) * 4) / 4);
  const x = (t) => L + ((W - L - R) * t) / span, y = (v) => H - B - ((H - T - B) * v) / top;
  const step = top > 1.5 ? 0.5 : 0.25;
  let grid = "";
  for (let v = 0; v <= top + 1e-9; v += step) grid += '<path class="grid" d="M' + L + " " + y(v).toFixed(1) + "H" + (W - R) + '"/><text x="' + (L - 8) + '" y="' + (y(v) + 4).toFixed(1) + '" text-anchor="end">' + Math.round(v * 100) + "%</text>";
  const ends = series.filter((s) => s.points.length).map((s) => ({ s, p: s.points.at(-1) })).sort((a, b) => b.p[1] - a.p[1]);
  let last = -Infinity;
  // Las etiquetas se separan entre sí y nunca bajan hasta el eje de fechas.
  const spots = ends.map(({ p }) => { last = Math.max(y(p[1]) + 4, last + 15); return last; });
  for (let i = ends.length - 1, limit = H - B - 5; i >= 0; i--) { spots[i] = Math.min(spots[i], limit); limit = spots[i] - 15; }
  const labels = ends.map(({ s, p }, i) => { const ly = spots[i]; return '<text class="end" x="' + (x(p[0]) + 9).toFixed(1) + '" y="' + ly.toFixed(1) + '">' + percent(p[1]) + "</text>"; }).join("");
  const days = [...new Set(series.flatMap((s) => s.points.map((p) => p[0])))].sort((a, b) => a - b);
  const hits = days.map((t, i) => {
    const a = i ? (x(days[i - 1]) + x(t)) / 2 : x(t) - 3, b = i < days.length - 1 ? (x(t) + x(days[i + 1])) / 2 : x(t) + 6;
    const tip = date(dayShift(start, t)) + series.map((s) => { const p = s.points.find((p) => p[0] === t); return p ? "\n" + s.name + ": " + percent(p[1]) : ""; }).join("");
    return '<g class="hit" data-tip="' + h(tip) + '"><rect x="' + a.toFixed(1) + '" y="' + T + '" width="' + Math.max(1, b - a).toFixed(1) + '" height="' + (H - T - B) + '"/><path d="M' + x(t).toFixed(1) + " " + T + "V" + (H - B) + '"/></g>';
  }).join("");
  return legend(series.map((s) => [s.tone, s.name])) + '<div class="chartwrap"><svg class="curve" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + h("Curva acumulada. " + ends.map(({ s, p }) => s.name + " " + percent(p[1])).join(", ")) + '">' + grid +
    (cutDay > 0 && cutDay < span ? '<path class="cut" d="M' + x(cutDay).toFixed(1) + " " + T + "V" + (H - B) + '"/>' : "") +
    series.map((s) => '<path class="ln ' + s.tone + '" d="' + s.points.map((p, i) => (i ? "L" : "M") + x(p[0]).toFixed(1) + " " + y(p[1]).toFixed(1)).join("") + '"/>').join("") +
    ends.map(({ s, p }) => '<circle class="' + s.tone + '" cx="' + x(p[0]).toFixed(1) + '" cy="' + y(p[1]).toFixed(1) + '" r="4.5"/>').join("") + labels + hits +
    '<text x="' + L + '" y="' + (H - 8) + '">' + date(start) + '</text><text x="' + (W - R) + '" y="' + (H - 8) + '" text-anchor="end">' + date(dayShift(start, span)) + "</text></svg></div>";
}
/* Etiqueta flotante única para todos los gráficos. */
(() => {
  const tip = document.createElement("div");
  tip.id = "tip"; tip.hidden = true;
  document.body.append(tip);
  document.addEventListener("pointermove", (e) => {
    const n = e.target.closest?.("[data-tip]");
    if (!n) { tip.hidden = true; return; }
    const [first, ...rest] = n.dataset.tip.split("\n");
    tip.innerHTML = "<b>" + h(first) + "</b>" + rest.map((r) => "<br>" + h(r)).join("");
    tip.hidden = false;
    const w = tip.offsetWidth, t = tip.offsetHeight;
    tip.style.left = Math.max(6, Math.min(innerWidth - w - 8, e.clientX + 14)) + "px";
    tip.style.top = (e.clientY + t + 22 > innerHeight ? e.clientY - t - 12 : e.clientY + 16) + "px";
  });
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest?.("[data-tip]")) tip.hidden = true; });
})();
