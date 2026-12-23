// Ready-made blocks for the views: charts and tables of places (counties, towns, electoral areas) already linked to
// the map. Hover outlines a place, click opens it, a dragged rectangle selects a group.
import { esc, fin, colorScale, robustDomain, RAMPS } from "./util.js";
import { count3, fmtShort, fmtValue, fmtCell, int } from "./fmt.js";
import { barList, histogram, rampLegend } from "./charts.js";
import { createTable } from "./table.js";
import { createScatter } from "./scatter.js";
import { segmented, lensButton, frameBtn, topBy } from "./view.js";
import { rowsHighlight } from "./data.js";

export const row = (parent) => {
  const d = document.createElement("div");
  d.className = "adv-row";
  parent.appendChild(d);
  return d;
};
const subOf = (r) => (r.sub ? ` <span class="sub">${esc(r.sub)}</span>` : "");

/** Ranked bars of places. opts: {level, f: (row) → number, n, min, asc, text, sub, color, tone, max, rank, label} */
export function placeBars(ctx, host, opts) {
  const lv = opts.level;
  const list = topBy(lv.rows, opts.f, { n: opts.n ?? 10, min: opts.min || 0, asc: !!opts.asc });
  return barList(host, {
    rank: opts.rank ?? true, ariaLabel: opts.label, diverging: opts.diverging, max: opts.max ?? Math.max(1e-12, ...list.map((x) => Math.abs(x.v))),
    rows: list.map((x) => ({ key: x.r.key, label: x.r.name, sub: opts.sub ? opts.sub(x.r) : x.r.sub, value: x.v, text: opts.text(x.v, x.r), color: opts.color, tone: opts.tone?.(x.v, x.r), row: x.r })),
    onHover: (r) => ctx.link.hover(r ? rowsHighlight(lv, [r.row]) : null),
    onClick: (r) => lv.focus(r.row),
  });
}

/** Highest and lowest places side by side. opts as placeBars, plus {titles: [high, low]} */
export function highLow(ctx, host, opts) {
  const top = topBy(opts.level.rows, opts.f, { n: opts.n ?? 6, min: opts.min || 0 });
  const max = opts.max ?? Math.max(1e-12, ...top.map((x) => Math.abs(x.v)));
  const [a, b] = opts.titles || ["Highest", "Lowest"];
  host.insertAdjacentHTML("beforeend", `<h4 class="adv-h4">${esc(a)}</h4>`);
  placeBars(ctx, host, { rank: false, n: 6, ...opts, max });
  host.insertAdjacentHTML("beforeend", `<h4 class="adv-h4">${esc(b)}</h4>`);
  placeBars(ctx, host, { rank: false, n: 6, ...opts, max, asc: true });
}

/** A searchable table of places. cols: [{key, label, bar?: color, max?, title?, hideBelow?}] (field keys) */
export function placeTable(ctx, host, { level, rows, cols, sort, dir = "desc", caption, onHover, maxHeight = 250 }) {
  const list = rows || level.rows;
  const table = createTable(host, {
    caption, rank: true, maxHeight, rows: list, search: `Search ${level.label.toLowerCase()}`,
    columns: [
      { key: "name", label: level.field("name")?.label || "Place", align: "l", width: "minmax(0,1.6fr)", value: (r) => r.name, html: (r) => `${esc(r.name)}${subOf(r)}` },
      ...cols.map((c) => {
        const f = level.field(c.key);
        const max = c.max ?? Math.max(1e-12, ...list.map((r) => r.v[c.key]).filter(fin));
        return { key: c.key, label: c.label || f?.label || c.key, title: c.title || f?.description, hideBelow: c.hideBelow, value: (r) => r.v[c.key], text: (r) => fmtCell(f?.format, r.v[c.key], f?.unit), bar: c.bar ? { max, color: c.bar } : undefined };
      }),
    ],
    sort: { key: sort || cols[0].key, dir },
    onHover: (r) => { ctx.link.hover(r ? rowsHighlight(level, [r]) : null); onHover?.(r); },
    onClick: (r) => level.focus(r),
  });
  ctx.cleanup?.(() => table.destroy?.());
  return table;
}

/** Histogram of a field over the electoral areas (or another level), hovering a bar outlines its places. */
export function placeHist(ctx, host, { level, field, bins = 24, domain, log = false, markers = [], ramp = RAMPS.heat, weighted = false, height = 120 }) {
  const f = level.field(field);
  const shade = colorScale({ type: "seq", domain: [0, 1], ramp });
  const hist = histogram(host, {
    values: level.rows.map((r) => ({ key: r.key, v: r.v[field], w: r.v.population })), bins, domain, log, weighted, height,
    fmt: (v) => fmtShort(f.format, v), unitLabel: level.label.toLowerCase(), weightFmt: (w) => `${count3(w)} people`,
    label: `Histogram: ${f.label} by ${level.noun}`, colorOf: (_, t) => shade(t), markers,
    onHover: (bin) => ctx.link.hover(bin ? rowsHighlight(level, bin.keys.map((k) => level.byKey.get(k)), { dim: true }) : null),
  });
  return {
    onMapHover(h) {
      const r = h.cell >= 0 ? level.rowAtCell(h.cell) : null;
      hist.setHot(r ? hist.binOf(r.v[field])?.i ?? null : null);
    },
  };
}

/**
 * Scatter of places with a level switch, lens buttons, a colour legend and a drag selection.
 * opts: {levels: [ids], x, y, c: {key, label?, log?, ramp?}, lenses: [[id, label]], min: {levelId: people}, refX, refY}
 */
export function placeScatter(ctx, parent, opts) {
  const { app, data, link } = ctx;
  const levels = opts.levels.filter((id) => data.levels[id]);
  let level = levels[0], sel = null;
  const lv = () => data.levels[level];
  const ctl = row(parent);
  if (levels.length > 1) segmented(ctl, { label: "Places", value: level, options: levels.map((id) => ({ value: id, label: data.levels[id].label })), onChange: (v) => { level = v; draw(); } });
  for (const [id, label] of opts.lenses || []) { const b = lensButton(app, id, label); if (b) ctl.appendChild(b); }
  const F = (a) => lv().field(a.key);
  const axis = (a) => ({ label: a.label || F(a).label.replace(/ ≈$/, ""), fmt: (v) => fmtShort(F(a).format, v), log: !!a.log });
  const host = document.createElement("div");
  parent.appendChild(host);
  const legend = document.createElement("div");
  const info = document.createElement("div");
  info.className = "adv-brushinfo";
  parent.append(legend, info);
  const scatter = createScatter(host, {
    height: opts.height || 300, points: [], x: axis(opts.x), y: axis(opts.y),
    size: { label: "Population", fmt: count3, max: 15, min: 2.2 },
    onHover: (p) => link.hover(p ? rowsHighlight(lv(), [p.row]) : null),
    onClick: (p) => lv().focus(p.row),
    onBrush: (set) => {
      sel = set;
      const rows = set ? lv().rows.filter((r) => set.has(r.key)) : [];
      link.base(rows.length ? rowsHighlight(lv(), rows, { dim: true }) : null, { frame: rows.length > 1 });
      const top = [...rows].sort((a, b) => (b.v.population || 0) - (a.v.population || 0)).slice(0, 5);
      info.innerHTML = rows.length ? `<b>${int(rows.length)}</b> ${esc((rows.length === 1 ? lv().noun : lv().label).toLowerCase())} · ${count3(rows.reduce((a, r) => a + (r.v.population || 0), 0))} people ${frameBtn()}<button type="button" class="adv-mini" data-clear>Clear</button><br><span class="sub">Largest: ${top.map((r) => esc(r.name)).join(" · ")}</span>` : "";
    },
  });
  const clear = () => { sel = null; scatter.setSelected(null); link.base(null); info.innerHTML = ""; };
  info.addEventListener("click", (e) => { if (e.target.closest("[data-clear]")) clear(); });
  function draw() {
    clear();
    const min = opts.min?.[level] || 0;
    const rows = lv().rows.filter((r) => fin(r.v[opts.x.key]) && fin(r.v[opts.y.key]) && (r.v.population || 0) >= min);
    const cf = F(opts.c);
    const dom = robustDomain(rows.map((r) => r.v[opts.c.key]), 0.03, !!opts.c.log) || [0, 1];
    const ramp = opts.c.ramp || RAMPS.seq;
    const cs = colorScale({ type: "seq", domain: dom, log: !!opts.c.log, ramp });
    const cl = opts.c.label || cf.label;
    scatter.update({
      points: rows.map((r) => ({ key: r.key, x: r.v[opts.x.key], y: r.v[opts.y.key], s: r.v.population, c: r.v[opts.c.key], label: r.name, sub: r.sub, row: r })),
      x: axis(opts.x), y: axis(opts.y), color: (c) => cs(c), colorLabel: cl, colorFmt: (v) => fmtValue(cf.format, v, cf.unit),
      labels: topBy(rows, (r) => r.v.population, { n: level === "states" ? 8 : 6 }).map((x) => x.r.key),
      refX: opts.refX || [], refY: opts.refY || [],
    });
    legend.innerHTML = rampLegend({ ramp, domain: dom, log: !!opts.c.log, fmt: (v) => fmtShort(cf.format, v), label: cl });
  }
  draw();
  return {
    onMapHover(h) { const r = h.cell >= 0 ? lv().rowAtCell(h.cell) : null; scatter.setHot(r ? r.key : null); },
    onEscape() { if (!sel) return false; clear(); return true; },
  };
}

/** The view's API from its blocks: map hovers go to every block, Escape to the first one with a selection. */
export const viewOf = (...parts) => ({
  onMapHover(h) { for (const p of parts) p?.onMapHover?.(h); },
  onEscape() { return parts.some((p) => p?.onEscape?.()); },
});

/** The note about electoral areas too small to own a hex. */
export const smallAreasNote = (data) => (data.countiesOffMap ? [`${int(data.countiesOffMap)} electoral areas, most of them in Dublin and Cork city, are smaller than one hex: the map outlines the nearest hex instead.`] : []);
