// Prosperity & Housing advisor: income, GDP per person, unemployment, and who owns or rents.
import { RAMPS } from "../core/util.js";
import { euros, money, pct, count3 } from "../core/fmt.js";
import { shareBar } from "../core/charts.js";
import { section, tiles, segmented, mapPicker, sourcesHtml } from "../core/view.js";
import { highLow, placeHist, placeScatter, placeTable, smallAreasNote, viewOf } from "../core/places.js";

const TOWN_MIN = 5000;

export function mount(ctx) {
  const { app, data, el } = ctx;
  const n = data.nat;
  const { states, counties } = data.levels;

  el.insertAdjacentHTML("beforeend", tiles([
    { label: "Disposable income", value: euros(n.income), sub: "per person, 2024" },
    { label: "Unemployment", value: pct(n.unemployment), sub: data.vintage },
    { label: "Own their home", value: pct(n.homeownership), sub: "of households" },
  ]));

  const mapRow = document.createElement("div");
  mapRow.className = "adv-sec adv-mapsec";
  el.appendChild(mapRow);
  mapPicker(ctx, mapRow, {
    value: "income",
    options: [["income", "Income"], ["gdp_per_capita", "GDP / person"], ["unemployment", "Unemployment"], ["homeowners", "Owners"]]
      .filter(([id]) => app.lensById?.get(id)).map(([id, label]) => ({ value: id, label, lens: () => id }))
      .concat({ value: "terrain", label: "Terrain", lens: () => null }),
  });

  // --- income ---------------------------------------------------------------------------------------------------
  const iBody = section(el, { title: "What people have to spend", note: `Household disposable income per person by county, 2024: after tax and social payments. The State's figure is ${euros(n.income)}.` });
  highLow(ctx, iBody, { level: states, f: (r) => r.v.income, text: euros, sub: () => "", tone: (v) => (v >= n.income ? "good" : null), label: "Income by county" });

  // --- GDP is not income ----------------------------------------------------------------------------------------
  const gBody = section(el, { title: "GDP is not income", note: "GDP per person across (log scale), disposable income up. Dublin and Cork record very high GDP because multinationals book output there; incomes differ far less from county to county. Drag to select counties." });
  const plot = placeScatter(ctx, gBody, { levels: ["states"], x: { key: "gdp_pc", log: true }, y: { key: "income" }, c: { key: "unemployment", ramp: RAMPS.heat }, refY: [{ v: n.income, label: `State ${money(n.income)}` }] });

  // --- unemployment ---------------------------------------------------------------------------------------------
  const uBody = section(el, { title: "Unemployment", note: `Share of the labour force out of work or looking for a first job, ${data.vintage}. This is what people wrote on the census form; it runs higher than the official monthly rate.` });
  const uHost = document.createElement("div");
  const drawU = (id) => {
    uHost.innerHTML = "";
    highLow(ctx, uHost, { level: data.levels[id], f: (r) => r.v.unemployment, min: id === "metros" ? TOWN_MIN : 0, text: (v) => pct(v), tone: (v) => (v > n.unemployment * 1.03 ? "bad" : v < n.unemployment * 0.97 ? "good" : null), label: "Unemployment" });
  };
  segmented(uBody, { label: "Areas", value: "states", options: [{ value: "states", label: "Counties" }, { value: "metros", label: `Towns of ${count3(TOWN_MIN)}+` }], onChange: drawU });
  uBody.appendChild(uHost);
  drawU("states");
  const parts = [plot];
  if (counties) {
    const hHost = document.createElement("div");
    uBody.insertAdjacentHTML("beforeend", `<h4 class="adv-h4">Across the electoral areas</h4>`);
    uBody.appendChild(hHost);
    parts.push(placeHist(ctx, hHost, { level: counties, field: "unemployment", domain: [0.02, 0.2], markers: [{ v: n.unemployment, label: `State ${pct(n.unemployment)}` }] }));
  }

  // --- tenure ---------------------------------------------------------------------------------------------------
  const tBody = section(el, { title: "Owning and renting", note: "How households hold their home. The rest live rent-free or did not say." });
  const T = [["homeownership", "Own it", "#3f9c82"], ["private_renting", "Rent privately", "#e0b54c"], ["social_renting", "Rent from a council or housing body", "#c46a4f"]];
  const rest = 1 - T.reduce((a, [k]) => a + (n[k] || 0), 0);
  shareBar(tBody, { parts: [...T.map(([k, label, color]) => ({ key: k, label, color, value: n[k], text: pct(n[k]) })), { key: "rest", label: "Rent-free or not stated", color: "#8b8070", value: rest, text: pct(rest) }] });
  const tHost = document.createElement("div");
  let table = null, tLevel = "metros";
  const drawT = () => {
    table?.destroy?.();
    tHost.innerHTML = "";
    const lv = data.levels[tLevel];
    table = placeTable(ctx, tHost, {
      level: lv, rows: tLevel === "metros" ? lv.rows.filter((r) => r.v.population >= TOWN_MIN) : lv.rows, caption: "Housing tenure", sort: "private_renting",
      cols: [{ key: "homeownership", label: "Own" }, { key: "private_renting", label: "Private rent", bar: "rgba(224,181,76,.35)" }, { key: "social_renting", label: "Social rent" }],
    });
  };
  segmented(tBody, { label: "Places", value: tLevel, options: [{ value: "metros", label: "Towns" }, { value: "states", label: "Counties" }, ...(counties ? [{ value: "counties", label: "Electoral areas" }] : [])], onChange: (v) => { tLevel = v; drawT(); } });
  tBody.appendChild(tHost);
  drawT();
  parts.push({ onMapHover(h) { const r = h.cell >= 0 ? data.levels[tLevel].rowAtCell(h.cell) : null; table?.setHot(r ? r.key : null); } });

  el.insertAdjacentHTML("beforeend", sourcesHtml(data, ["census_2022", "cso_county"], [
    "Income and GDP exist for counties only. The map gives every hex of a county the same value, and town panels show their county's figure.",
    "The CSO hides the GDP of eight counties. They show the average of the hidden counties in their region, so their dots are estimates.",
    "The data has no house prices or rents, so this page cannot say how affordable a place is.",
    ...smallAreasNote(data),
  ]));
  return viewOf(...parts);
}
