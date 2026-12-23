// Economy advisor: jobs by industry, who specialises in what, and GDP by county and region.
import { esc, fin, ratio, colorScale, robustDomain, RAMPS } from "../core/util.js";
import { money, pct, count3 } from "../core/fmt.js";
import { barList, rampLegend, sizeLegend } from "../core/charts.js";
import { createTable } from "../core/table.js";
import { section, tiles, segmented, selectBox, sourcesHtml } from "../core/view.js";
import { rowsHighlight } from "../core/data.js";
import { placeTable, row, viewOf } from "../core/places.js";
import { icon } from "../../../ui/icon.js";
import { hasIcon } from "../../../icons.js";

export const TOWN_MIN = 5000;
const indIcon = (k) => (hasIcon(`i-${k}`) ? icon(`i-${k}`, "•", { size: 14 }) : "");

export function mount(ctx) {
  const { app, data, el, link, params } = ctx;
  const nation = app.data.nation;
  const n = nation.nation || {};
  const { states } = data.levels;
  const industries = nation.industries || {};
  const keys = Object.keys(industries);
  const st = { industry: keys.includes(params.industry) ? params.industry : "manufacturing", level: "metros" };
  const lv = () => data.levels[st.level];

  const topInd = keys.map((k) => [k, n.jobs?.[k]]).filter(([k, v]) => fin(v) && k !== "other").sort((a, b) => b[1] - a[1])[0];
  el.insertAdjacentHTML("beforeend", tiles([
    { label: `GDP ${n.gdp_year || ""}`, value: money(n.gdp), sub: `${money(n.gdp_per_capita)} per person` },
    { label: "At work", value: count3(n.employed), sub: data.vintage },
    { label: "Biggest employer", value: topInd ? industries[topInd[0]] : "–", sub: topInd ? `${pct(topInd[1] / n.employed)} of workers` : "" },
  ]) + `<p class="adv-callout">Ireland's GDP is inflated by multinationals that book profits and patents here. It measures output counted in a place, not what residents earn: see Prosperity for income.</p>`);

  // --- jobs by industry -----------------------------------------------------------------------------------------
  const iBody = section(el, { title: "What people work at", note: "Residents at work by industry. Hover an industry to light up the eight counties where it takes the biggest share of workers; click it to rank the places that specialise in it." });
  const indBars = barList(iBody, {
    ariaLabel: "Jobs by industry",
    rows: keys.map((k) => ({ key: k, label: industries[k], value: n.jobs?.[k], text: count3(n.jobs?.[k]), sub: pct(ratio(n.jobs?.[k], n.employed)), icon: indIcon(k) })).sort((a, b) => b.value - a.value),
    onHover: (r) => link.hover(r ? { ...rowsHighlight(states, [...states.rows].sort((a, b) => (b.v[`j_${r.key}`] || 0) - (a.v[`j_${r.key}`] || 0)).slice(0, 8), { dim: true }), label: r.label } : null),
    onClick: (r) => { setIndustry(r.key); specBody.scrollIntoView({ behavior: "smooth", block: "start" }); },
  });

  // --- specialisation -------------------------------------------------------------------------------------------
  const specBody = section(el, { title: "Who specialises in what", note: `Location quotient (LQ): the industry's share of a place's workers ÷ its share in the whole State. ×2 means twice as concentrated. Towns of ${count3(TOWN_MIN)}+ people. The 15 most specialised places are outlined on the map.` });
  const ctl = row(specBody);
  const indSel = selectBox(ctl, { label: "Industry", value: st.industry, options: keys.map((k) => ({ value: k, label: industries[k] })), onChange: (v) => setIndustry(v) });
  segmented(ctl, { label: "Places", value: st.level, options: [{ value: "metros", label: "Towns" }, { value: "states", label: "Counties" }], onChange: (v) => { st.level = v; setIndustry(st.industry); } });
  const specInfo = document.createElement("p");
  specInfo.className = "adv-note";
  specBody.appendChild(specInfo);
  const share = (r) => r.v[`j_${st.industry}`];
  const lq = (r) => ratio(share(r), ratio(n.jobs?.[st.industry], n.employed));
  const jobs = (r) => (st.level === "metros" ? r.ref : app.data.states[r.ref]).jobs?.[st.industry];
  const specCols = (max) => [
    { key: "name", label: "Place", align: "l", width: "minmax(0,1.6fr)", value: (r) => r.name, html: (r) => `${esc(r.name)}${r.sub ? ` <span class="sub">${esc(r.sub)}</span>` : ""}` },
    { key: "share", label: "Share of workers", value: share, text: (r) => pct(share(r)) },
    { key: "lq", label: "LQ", value: lq, text: (r) => (fin(lq(r)) ? `×${lq(r).toFixed(2)}` : "–"), bar: { max, color: "rgba(74,134,214,.45)" } },
    { key: "workers", label: "Workers", value: jobs, text: (r) => count3(jobs(r)) },
  ];
  const specTable = createTable(specBody, {
    caption: "Most specialised places", rank: true, maxHeight: 280, rows: [], columns: specCols(1), sort: { key: "lq", dir: "desc" }, search: "Search places",
    onHover: (r) => link.hover(r ? rowsHighlight(lv(), [r]) : null),
    onClick: (r) => lv().focus(r),
  });
  function setIndustry(k) {
    st.industry = k;
    indSel.set(k);
    indBars.setSelected(k);
    const list = lv().rows.filter((r) => fin(lq(r)) && (st.level === "states" || r.v.population >= TOWN_MIN)).sort((a, b) => lq(b) - lq(a));
    specTable.setColumns(specCols(Math.max(1, ...list.slice(0, 40).map(lq))), { key: "lq", dir: "desc" });
    specTable.setRows(list);
    specInfo.innerHTML = `In the whole State, <b>${pct(ratio(n.jobs?.[k], n.employed))}</b> of workers (${count3(n.jobs?.[k])} people) are in ${esc(industries[k].toLowerCase())}.`;
    link.base(list.length ? rowsHighlight(lv(), list.slice(0, 15), { ringMax: 15, dim: st.level === "states" }) : null);
  }

  // --- GDP by region --------------------------------------------------------------------------------------------
  const rBody = section(el, { title: "GDP by region", note: `${nation.gdp_vintage || ""}. Hover a region to outline its counties. Click a county below to open it.` });
  const regions = new Map();
  for (const r of states.rows) {
    const k = r.v.region || "Other";
    const g = regions.get(k) || { key: k, gdp: 0, pop: 0, rows: [] };
    g.gdp += r.v.gdp || 0; g.pop += ratio(r.v.gdp, r.v.gdp_pc) || 0; // the CSO's population for the GDP year
    g.rows.push(r);
    regions.set(k, g);
  }
  barList(rBody, {
    ariaLabel: "GDP by region", rank: true,
    rows: [...regions.values()].sort((a, b) => b.gdp - a.gdp).map((g) => ({ key: g.key, label: g.key, value: g.gdp, text: money(g.gdp), sub: `${money(g.gdp / g.pop)} per person`, g })),
    onHover: (r) => link.hover(r ? rowsHighlight(states, r.g.rows, { dim: true, label: r.label }) : null),
  });
  const table = placeTable(ctx, rBody, { level: states, caption: "GDP by county", cols: [{ key: "gdp", label: "GDP", bar: "rgba(224,181,76,.35)" }, { key: "gdp_pc", label: "Per person" }, { key: "income", label: "Income" }] });

  // --- county circles -------------------------------------------------------------------------------------------
  const mBody = section(el, { title: "County economies on the map", note: "Each circle is a county: its area is GDP, its colour GDP per person." });
  const dom = robustDomain(states.rows.map((r) => r.v.gdp_pc), 0.03, true) || [30000, 160000];
  const color = colorScale({ type: "seq", domain: dom, log: true, ramp: RAMPS.gold });
  const gMax = Math.max(...states.rows.map((r) => r.v.gdp || 0));
  const g = app.w.grid;
  const mid = (cells) => [cells.reduce((a, c) => a + g.cx(c), 0) / cells.length, cells.reduce((a, c) => a + g.cy(c), 0) / cells.length];
  const est = (r) => app.data.states[r.ref]?.gdp_estimated;
  const items = states.rows.filter((r) => fin(r.v.gdp) && states.cellsOf(r).length).map((r) => {
    const [x, y] = mid(states.cellsOf(r));
    return { key: r.key, x, y, value: r.v.gdp, color: color(r.v.gdp_pc), row: r };
  });
  const bubbles = ctx.bubbles("gdp", {
    rMax: 34, minR: 3, alpha: 0.6,
    tip: (b) => `<b>${esc(b.row.full)}</b><br>GDP <b>${est(b.row) ? "≈ " : ""}${money(b.row.v.gdp)}</b> · ${money(b.row.v.gdp_pc)} per person<br>${count3(b.row.v.population)} people`,
    onHover: (b) => { table.setHot(b ? b.key : null); link.hover(b ? rowsHighlight(states, [b.row]) : null); },
    onClick: (b) => states.focus(b.row),
  });
  const box = document.createElement("label");
  box.className = "adv-check";
  box.innerHTML = `<input type="checkbox"> Show GDP circles`;
  box.querySelector("input").addEventListener("change", (e) => bubbles.set(e.target.checked ? items : [], { vMax: gMax }));
  mBody.appendChild(box);
  mBody.insertAdjacentHTML("beforeend", rampLegend({ ramp: RAMPS.gold, domain: dom, log: true, fmt: money, label: "GDP per person" })
    + sizeLegend([5e9, 5e10, 2e11].filter((v) => v <= gMax), (v) => 34 * Math.sqrt(v / gMax), money, "Circle area = GDP (at the home zoom)"));

  setIndustry(st.industry);

  el.insertAdjacentHTML("beforeend", sourcesHtml(data, ["census_2022", "cso_county"], [
    "Jobs are counted where people live, not where they work, so a commuter town shows its residents' jobs in the city.",
    "GDP is counted where it is booked. The CSO publishes no GDP by industry for counties, and no GDP at all for towns.",
    "The CSO hides the GDP of eight counties; those show the average of the hidden counties in their region (≈).",
    `GDP is for ${n.gdp_year || 2024}, jobs and residents for 2022. GDP per person divides by the CSO's population for the GDP year.`,
  ]));

  return viewOf({
    onMapHover(h) {
      const r = h.cell >= 0 ? lv().rowAtCell(h.cell) : null;
      specTable.setHot(r ? r.key : null);
    },
  });
}
