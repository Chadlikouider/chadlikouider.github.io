// People advisor: population, growth, density, age and where people were born.
import { RAMPS } from "../core/util.js";
import { pct, int, signedPct, count3 } from "../core/fmt.js";
import { section, tiles, segmented, mapPicker, sourcesHtml } from "../core/view.js";
import { highLow, placeBars, placeHist, placeScatter, row, smallAreasNote, viewOf } from "../core/places.js";
import { growthLens } from "../core/lenses.js";

export function mount(ctx) {
  const { app, data, el } = ctx;
  const n = data.nat;
  const { states, metros, counties } = data.levels;
  const yrs = (n.growth_years || []).join("–");

  el.insertAdjacentHTML("beforeend", tiles([
    { label: "Residents", value: count3(n.population), sub: data.vintage },
    { label: `Growth ${yrs}`, value: signedPct(n.growth), sub: "census to census" },
    { label: "Born abroad", value: pct(n.born_abroad), sub: "of usual residents" },
  ]));

  const mapRow = document.createElement("div");
  mapRow.className = "adv-sec adv-mapsec";
  el.appendChild(mapRow);
  const lens = (value, label) => ({ value, label, lens: () => value });
  mapPicker(ctx, mapRow, {
    value: "growth",
    options: [
      { value: "growth", label: "Growth", lens: () => growthLens(data) },
      lens("density", "Density"), lens("over_65", "Aged 65+"), lens("born_abroad", "Born abroad"),
      { value: "terrain", label: "Terrain", lens: () => null },
    ].filter((o) => ["growth", "terrain"].includes(o.value) || app.lensById?.get(o.value)),
  });

  // --- growth ---------------------------------------------------------------------------------------------------
  const gBody = section(el, { title: "Where the country is growing", note: `Population change by county, ${yrs}. The line for the whole State is ${signedPct(n.growth)}. Towns are left out: the CSO redraws their boundaries at each census.` });
  highLow(ctx, gBody, { level: states, f: (r) => r.v.growth, text: (v) => signedPct(v), sub: (r) => `${count3(r.v.population)} people`, tone: (v) => (v >= n.growth ? "good" : null), titles: ["Fastest growing", "Slowest growing"], label: "Growth by county" });

  // --- the long view --------------------------------------------------------------------------------------------
  const hBody = section(el, { title: "Since the Famine", note: `Each county's population in 2022 as a share of its population in 1841, the last census before the Great Famine. ${int(app.data.states.filter((s) => s.pop_series?.["2022"] < s.pop_series?.["1841"]).length)} of the 26 counties still have fewer people than they had then.` });
  const long = (r) => { const s = app.data.states[r.ref]?.pop_series; return s?.["1841"] ? s["2022"] / s["1841"] : null; };
  const hHost = document.createElement("div");
  let order = "low";
  segmented(hBody, { label: "Order", value: order, options: [{ value: "low", label: "Furthest below" }, { value: "high", label: "Furthest above" }], onChange: (v) => { order = v; drawLong(); } });
  hBody.appendChild(hHost);
  function drawLong() {
    hHost.innerHTML = "";
    placeBars(ctx, hHost, { level: states, f: long, n: 10, asc: order === "low", text: (v) => pct(v, 0), sub: (r) => `${count3(app.data.states[r.ref].pop_series["1841"])} → ${count3(r.v.population)}`, tone: (v) => (v >= 1 ? "good" : "bad"), label: "Population against 1841" });
  }
  drawLong();

  // --- towns ----------------------------------------------------------------------------------------------------
  const tBody = section(el, { title: "The biggest towns", note: `${int(metros.rows.length)} towns of 1,500 people or more are on the map. Together they hold ${pct(metros.rows.reduce((a, r) => a + (r.v.population || 0), 0) / n.population, 0)} of the population.` });
  placeBars(ctx, tBody, { level: metros, f: (r) => r.v.population, n: 10, text: count3, label: "Biggest towns" });

  const parts = [];
  if (counties) {
    // --- density ------------------------------------------------------------------------------------------------
    const dBody = section(el, { title: "How crowded", note: "Electoral areas by residents per km² (log scale). Switch to <i>people</i> to weight each area by its population. Hover a bar to see those areas on the map." });
    const ctl = row(dBody);
    const host = document.createElement("div");
    let hist = null;
    const area = counties.rows.reduce((a, r) => a + (r.v.land_km2 || 0), 0);
    const drawHist = (weighted) => {
      host.innerHTML = "";
      hist = placeHist(ctx, host, { level: counties, field: "density", log: true, weighted, domain: [3, 12000], height: 130, markers: [{ v: n.population / area, label: "State average" }] });
    };
    segmented(ctl, { label: "Count", value: "areas", options: [{ value: "areas", label: "Areas" }, { value: "people", label: "People" }], onChange: (v) => drawHist(v === "people") });
    dBody.appendChild(host);
    drawHist(false);
    parts.push({ onMapHover: (h) => hist.onMapHover(h) });

    // --- age and birthplace -------------------------------------------------------------------------------------
    const aBody = section(el, { title: "Age and birthplace", note: "Residents aged 65 or over across, born outside the Republic up, size = population, colour = owner-occupied homes. Drag a rectangle to select places; hover the map to find one here." });
    parts.push(placeScatter(ctx, aBody, { levels: ["counties", "metros", "states"], x: { key: "over_65" }, y: { key: "born_abroad" }, c: { key: "homeownership", ramp: RAMPS.heat }, min: { metros: 1500 } }));
  }

  el.insertAdjacentHTML("beforeend", sourcesHtml(data, ["census_2022", "cso_history"], [
    "“Born abroad” counts everyone born outside the Republic, so people born in Northern Ireland are in it.",
    "Growth compares two censuses, 2016 and 2022, and says nothing about the years since.",
    ...smallAreasNote(data),
  ]));
  return viewOf(...parts);
}
