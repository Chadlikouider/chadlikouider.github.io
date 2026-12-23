// The advisors' data model: three "levels" of rows with typed fields, plus the links between rows and the hex map
// (row → highlight, cell → row). Built once from app.data (counties.json optional).
//
// The level ids keep the names of the data files: "states" = the 26 counties, "metros" = the towns of cities.json,
// "counties" = the 166 local electoral areas of counties.json. Every label the reader sees uses the Irish names.
//
//   level = {id, label, noun, rows: [row], fields: [field], field(key), value(row, key),
//            highlight(rows, opts) → app.state.highlight, rowAtCell(cell) → row | null, focus(row), byKey: Map}
//   row   = {key, name, sub, level, ref, v: {fieldKey: value}}
//   field = {key, label, format, unit, higher_is, source, description, lens?, group, derived?}
import { fin, ratio } from "./util.js";
import { frameBox } from "./frame.js";

// The map lens that shows the same measure as a field.
const LENS_OF = {
  density: "density", over_65: "over_65", born_abroad: "born_abroad", irish: "irish", income: "income", gdp_pc: "gdp_per_capita",
  unemployment: "unemployment", homeownership: "homeowners", degrees: "degrees", professionals: "professionals",
  farm_jobs: "farm_jobs", factory_jobs: "factory_jobs", bad_health: "bad_health", catholic: "catholic", no_religion: "no_religion",
  forest: "forest", wetland: "bog",
};
// Measures only the electoral areas carry, rolled up to their county as population-weighted means (marked ≈: the
// true base is households or workers, not residents).
const ROLLUP = ["density", "under_18", "professionals", "farm_jobs", "factory_jobs", "drive", "home_working", "bad_health", "catholic", "no_religion"];
const LAND_KEYS = ["forest", "crop", "pasture", "grass", "shrub", "wetland", "developed"];
export const LAND_LABEL = {
  forest: "Forest", crop: "Crops & mixed farmland", pasture: "Pasture", grass: "Rough grass", shrub: "Heath & scrub", wetland: "Bog & marsh", developed: "Built-up",
};
export const LAND_COLOR = {
  forest: "#3f7a3a", crop: "#d2c457", pasture: "#93b852", grass: "#b9b06a", shrub: "#a9788c", wetland: "#7d6247", developed: "#9a8f9e",
};
export { LAND_KEYS };

export function buildData(app) {
  const { cities = [], states = [], nation = {}, counties, resources, sources = [] } = app.data;
  const w = app.w;
  const grid = w.grid;
  const owner = w.raw.owner;
  const countyOf = w.raw.county || [];
  const n = grid.size;

  // --- cell indexes ---------------------------------------------------------------------------------------------
  const stateCells = new Map();
  const countyCells = new Map();
  for (let i = 0; i < n; i++) {
    const o = owner[i];
    if (!(o >= 0)) continue;
    if (!stateCells.has(o)) stateCells.set(o, []);
    stateCells.get(o).push(i);
    const c = countyOf[i];
    if (c >= 0) {
      if (!countyCells.has(c)) countyCells.set(c, []);
      countyCells.get(c).push(i);
    }
  }
  // cell → town: footprints, smaller towns first so a bigger town wins a shared hex; then every town's own cell.
  const cellMetro = new Map();
  for (let k = cities.length - 1; k >= 0; k--) for (const cell of cities[k].footprint || []) cellMetro.set(cell, cities[k]);
  for (let k = cities.length - 1; k >= 0; k--) if (cities[k].cell != null) cellMetro.set(cities[k].cell, cities[k]);

  const srcTitle = new Map(sources.map((s) => [s.id, s]));
  const nat = nation.nation || {};
  const vintage = nation.vintage || "Census 2022";
  const countyVintage = counties?.vintage || vintage;
  const countyName = new Map((Array.isArray(states) ? states : []).map((s) => [s.abbr, s.name]));

  // --- fields ---------------------------------------------------------------------------------------------------
  const F = (key, label, format, o = {}) => ({ key, label, format, unit: o.unit || null, higher_is: o.higher_is || "neutral", source: o.source || "", description: o.description || "", lens: o.lens === undefined ? LENS_OF[key] || null : o.lens, group: o.group || groupOf(key), derived: !!o.derived });
  const C = "census_2022", E = "cso_county";
  const gdpText = `${nation.gdp_vintage || "CSO"}. Multinationals inflate it, so it says little about what residents earn.`;
  // town = true: income and GDP are the county's figures, not the town's own.
  const econFields = (town) => [
    F("population", "Population", "int", { unit: "people", source: C, description: `Residents (${vintage}).`, lens: "density" }),
    ...(town ? [] : [F("growth", "Growth", "signed", { unit: "population change", source: C, description: `Population change ${(nat.growth_years || []).join("–")}, census to census.` })]),
    F("gdp", town ? "GDP ≈" : "GDP", "money", { unit: "€ per year", source: E, group: "Economy", derived: town, description: town ? `Estimate: residents × the county's GDP per person. The CSO publishes no GDP for towns. ${gdpText}` : `${gdpText} The CSO hides the figure of eight counties; they show the average of the hidden counties in their region.` }),
    F("gdp_pc", town ? "County GDP per person" : "GDP per person", "eur", { unit: "€ per resident", source: E, group: "Economy", description: `${town ? "The figure of the town's county. " : ""}${gdpText}` }),
    F("income", town ? "County income" : "Income", "eur", { unit: "disposable income per person", higher_is: "good", source: E, description: `Household disposable income per person, 2024.${town ? " The figure of the town's county: the CSO publishes none for towns." : ""}` }),
    F("unemployment", "Unemployment", "pct", { unit: "share of labour force", higher_is: "bad", source: C, description: `Unemployed or looking for a first job (${vintage}). Census self-report, higher than the official rate.` }),
    F("homeownership", "Owner-occupied", "pct", { unit: "share of households", source: C, description: `Households that own their home, with or without a mortgage (${vintage}).` }),
    F("private_renting", "Private renting", "pct", { unit: "share of households", source: C, description: `Households renting from a private landlord (${vintage}).` }),
    F("social_renting", "Social renting", "pct", { unit: "share of households", source: C, description: `Households renting from a council or a voluntary housing body (${vintage}).` }),
    F("degrees", "Degrees", "pct", { unit: "share of adults", higher_is: "good", source: C, description: `Bachelor degree or higher, among people aged 15+ who finished education (${vintage}).` }),
    F("broadband", "Broadband", "pct", { unit: "share of households", higher_is: "good", source: C, description: `Households with broadband, among those that answered (${vintage}).` }),
    F("irish", "Irish speakers", "pct", { unit: "share of people aged 3+", source: C, description: `People aged 3 and over who say they can speak Irish (${vintage}). Ability, not daily use.` }),
    F("over_65", "Aged 65+", "pct", { unit: "share of residents", source: C, description: `Residents aged 65 or over (${vintage}).` }),
    F("born_abroad", "Born abroad", "pct", { unit: "share of residents", source: C, description: `Usual residents born outside the Republic, Northern Ireland included (${vintage}).` }),
    F("employed", "At work", "int", { unit: "residents at work", source: C, group: "Economy", description: `Residents at work, counted where they live (${vintage}).` }),
    ...(nation.yields || []).filter((y) => y.unit !== "eur").map((y) => F(`y_${y.key}`, `${y.label} ${y.unit}`, "int", { unit: y.unit, source: C, group: "Yields", description: y.description })),
    ...Object.entries(nation.industries || {}).map(([k, label]) => F(`j_${k}`, `${label}: jobs`, "pct", { unit: "share of residents at work", source: C, group: "Industries", description: `Residents at work in ${label.toLowerCase()} ÷ all residents at work (${vintage}).` })),
  ];
  const rollupFields = () => counties ? ROLLUP.map((k) => {
    const f = counties.fields.find((x) => x.key === k);
    if (!f) return null;
    return F(k, k === "density" ? f.label : `${f.label} ≈`, f.format, {
      unit: f.unit, higher_is: f.higher_is, source: f.source,
      description: k === "density" ? "Residents ÷ area, summed over the county's electoral areas."
        : `${f.description} Mean of the county's electoral areas, weighted by residents: close to the county's own figure, not equal to it.`,
      derived: true,
    });
  }).filter(Boolean) : [];

  // --- roll-ups from electoral areas -----------------------------------------------------------------------------
  const roll = new Map();
  const cRows = [];
  if (counties) {
    const col = Object.fromEntries(counties.columns.map((k, j) => [k, j]));
    counties.rows.forEach((r, i) => cRows.push({ r, i }));
    for (const { r } of cRows) {
      const key = r[col.state];
      if (key == null) continue;
      let a = roll.get(key);
      if (!a) roll.set(key, (a = { pop: 0, land: 0, s: {}, wt: {} }));
      const pop = r[col.population];
      if (fin(pop)) a.pop += pop;
      if (fin(r[col.land_km2])) a.land += r[col.land_km2];
      for (const k of ROLLUP) {
        if (k === "density") continue;
        const v = r[col[k]];
        if (fin(v) && fin(pop) && pop > 0) {
          a.s[k] = (a.s[k] || 0) + v * pop;
          a.wt[k] = (a.wt[k] || 0) + pop;
        }
      }
    }
  }
  const rolled = (key) => {
    const a = roll.get(key);
    const out = {};
    if (!a) return out;
    out.density = a.land > 0 ? a.pop / a.land : null;
    out.land_km2 = a.land || null;
    for (const k of ROLLUP) if (k !== "density") out[k] = a.wt[k] ? a.s[k] / a.wt[k] : null;
    return out;
  };

  const econValues = (o) => ({
    population: o.population ?? null,
    growth: o.growth ?? null,
    gdp: o.gdp ?? null,
    gdp_pc: o.gdp_per_capita ?? null,
    ...Object.fromEntries(["income", "unemployment", "homeownership", "private_renting", "social_renting", "degrees", "broadband", "irish", "over_65", "born_abroad", "employed"].map((k) => [k, o[k] ?? null])),
    ...Object.fromEntries((nation.yields || []).filter((y) => y.unit !== "eur").map((y) => [`y_${y.key}`, o.yields?.[y.key] ?? null])),
    ...Object.fromEntries(Object.keys(nation.industries || {}).map((k) => [`j_${k}`, ratio(o.jobs?.[k], o.employed)])),
  });

  // --- resources by place ---------------------------------------------------------------------------------------
  const items = resources?.items || [];
  const typeById = new Map((resources?.types || []).map((t) => [t.id, t]));
  const mwByTown = new Map();
  items.forEach((it) => {
    if (typeById.get(it.type)?.unit !== "MW" || !fin(it.value) || !it.town) return;
    mwByTown.set(it.town, (mwByTown.get(it.town) || 0) + it.value);
  });

  // --- the 26 counties ------------------------------------------------------------------------------------------
  const stateRows = (Array.isArray(states) ? states : []).map((s, idx) => ({
    key: s.abbr, name: s.name, full: `Co. ${s.name}`, sub: "", level: "states", ref: idx,
    v: {
      name: s.name, abbr: s.abbr, region: s.region || null, ...econValues(s), ...rolled(s.abbr),
      ...Object.fromEntries(LAND_KEYS.map((k) => [`land_${k}`, s.land?.[k] ?? null])),
      energy_mw: s.energy ? s.energy.total : null,
    },
  }));
  const landFields = LAND_KEYS.map((k) => F(`land_${k}`, LAND_LABEL[k], "pct", { unit: "share of land", source: "corine_2018", group: "Land", description: `Share of the land in ${LAND_LABEL[k].toLowerCase()} (CORINE 2018, mean over the county's hexes).`, lens: LENS_OF[k] || null }));
  const energyField = (town) => F("energy_mw", "Power plants", "mw", { unit: "MW", source: "power_plants", group: "Energy", description: `Capacity of the plants in the source list that are operating or being built${town ? ", in or next to the town's hexes" : ""}. Rooftop solar is not in the list.` });
  const landArea = F("land_km2", "Area", "km2", { unit: "km²", source: C, group: "Land", derived: true, description: "Area inside the boundaries of the county's electoral areas." });
  const states_ = makeLevel({
    id: "states", label: "Counties", noun: "county",
    rows: stateRows,
    fields: [F("name", "County", "text"), F("region", "Region", "text", { group: "Name", source: E, description: "CSO region the county is in." }), ...econFields(false), ...rollupFields(), landArea, ...landFields, energyField(false)],
    highlight: (rows) => ({ states: new Set(rows.map((r) => r.ref)) }),
    rowAtCell: (cell) => (owner[cell] >= 0 ? stateRows[owner[cell]] || null : null),
    focus: (row) => app.selectState(row.ref, { fly: true }),
    cellsOf: (row) => stateCells.get(row.ref) || [],
  });

  // --- towns ----------------------------------------------------------------------------------------------------
  const countiesOf = (c) => (c.states || []).map((a) => countyName.get(a) || a).join("–");
  const metroRows = cities.map((c) => ({
    key: c.id, name: c.name, sub: countiesOf(c), level: "metros", ref: c,
    v: { name: c.name, states: countiesOf(c), kind: c.kind || null, ...econValues(c), energy_mw: mwByTown.get(c.id) ?? 0 },
  }));
  const metroByCity = new Map(metroRows.map((r) => [r.ref, r]));
  const metros = makeLevel({
    id: "metros", label: "Towns", noun: "town",
    rows: metroRows,
    fields: [F("name", "Town", "text"), F("states", "County", "text", { group: "Name", source: C }), F("kind", "Type", "text", { group: "Name", source: C, description: "City, large town (10,000 people or more) or town (1,500 or more)." }), ...econFields(true), energyField(true)],
    highlight: (rows, o = {}) => {
      const cells = new Set();
      for (const r of rows) for (const c of r.ref.footprint || [r.ref.cell]) cells.add(c);
      return { cells, cities: rows.length <= (o.ringMax ?? 30) ? new Set(rows.map((r) => r.key)) : undefined };
    },
    rowAtCell: (cell) => { const c = cellMetro.get(cell); return c ? metroByCity.get(c) : null; },
    focus: (row) => app.selectCity(row.ref, { fly: true }),
    cellsOf: (row) => row.ref.footprint || [row.ref.cell],
  });

  // --- electoral areas ------------------------------------------------------------------------------------------
  let counties_ = null;
  if (counties) {
    const cols = counties.columns;
    const cityName = new Map(cities.map((c) => [c.id, c.name]));
    const countyRows = cRows.map(({ r, i }) => {
      const v = {};
      cols.forEach((k, j) => (v[k] = r[j]));
      v.abbr = v.state;
      v.state = countyName.get(v.state) || v.state;
      v.town = v.town ? cityName.get(v.town) || null : null;
      return { key: v.geoid, name: v.name, sub: v.state, level: "counties", ref: i, v };
    });
    // counties.json rows follow world.json counties; map by geoid anyway in case they ever diverge.
    const worldIdx = new Map((w.raw.counties || []).map((c, k) => [c.geoid, k]));
    for (const row of countyRows) row.ref = worldIdx.get(row.key) ?? row.ref;
    const rowByWorld = new Map(countyRows.map((r) => [r.ref, r]));
    // City areas smaller than a hex own no cell: counties.json `cell` (the hex nearest the area) stands in.
    const cellsOfRow = (r) => countyCells.get(r.ref) || (Number.isInteger(r.v.cell) ? [r.v.cell] : []);
    const fields = counties.fields.filter((f) => f.key !== "geoid" && f.key !== "cell").map((f) =>
      F(f.key, f.key === "income" ? "County income" : f.label, f.format, { unit: f.unit, higher_is: f.higher_is, source: f.source, description: f.key === "town" ? "The biggest town on the map with residents here." : f.description }));
    counties_ = makeLevel({
      id: "counties", label: "Electoral areas", noun: "electoral area",
      rows: countyRows, fields,
      highlight: (rows) => {
        const cells = new Set();
        for (const r of rows) for (const c of cellsOfRow(r)) cells.add(c);
        return { cells };
      },
      rowAtCell: (cell) => (countyOf[cell] >= 0 ? rowByWorld.get(countyOf[cell]) || null : null),
      focus: (row) => {
        const cells = cellsOfRow(row);
        if (!cells.length) return app.selectState(row.v.abbr, { fly: true });
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const c of cells) {
          const x = grid.cx(c), y = grid.cy(c);
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
        const R = grid.R * 6;
        frameBox(app, { x0: x0 - R, y0: y0 - R, x1: x1 + R, y1: y1 + R }, { pad: 24, maxScale: 2.4 });
      },
      cellsOf: (row) => cellsOfRow(row),
    });
  }

  // Areas drawn on a neighbour's hex because they are smaller than one.
  const countiesOffMap = counties_ ? counties_.rows.filter((r) => !countyCells.has(r.ref)).length : 0;
  return {
    app, nation, nat, vintage, countyVintage, countiesOffMap,
    levels: { states: states_, metros, counties: counties_ },
    stateCells, countyCells, cellMetro, metroByCity, countyName,
    items, typeById,
    source: (id) => srcTitle.get(id) || null,
  };
}

function groupOf(k) {
  if (["population", "density", "over_65", "under_18", "born_abroad", "growth"].includes(k)) return "People";
  if (["income", "unemployment", "homeownership", "private_renting", "social_renting"].includes(k)) return "Prosperity";
  if (["degrees", "professionals", "broadband"].includes(k)) return "Knowledge";
  if (["farm_jobs", "factory_jobs", "drive", "home_working", "bad_health"].includes(k)) return "Work & health";
  if (["irish", "catholic", "no_religion"].includes(k)) return "Language & faith";
  if (["forest", "crop", "pasture", "wetland", "developed", "land_km2"].includes(k)) return "Land";
  if (["name", "state", "states", "town", "kind", "region"].includes(k)) return "Name";
  return "Other";
}

function makeLevel(def) {
  const fieldByKey = new Map(def.fields.map((f) => [f.key, f]));
  const byKey = new Map(def.rows.map((r) => [r.key, r]));
  return {
    ...def,
    byKey,
    field: (k) => fieldByKey.get(k) || null,
    value: (row, k) => row.v[k] ?? null,
    numericFields: () => def.fields.filter((f) => f.format !== "text"),
    /** Add fields after the fact (optional files that load on demand); a key already present is skipped. */
    addFields(list) {
      for (const f of list) {
        if (fieldByKey.has(f.key)) continue;
        def.fields.push(f);
        fieldByKey.set(f.key, f);
      }
    },
  };
}

// --- fields from files that load on demand ------------------------------------------------------------------------
// extendData(data, names) loads the named files (military, districts, citizens) through app.loadData and adds their
// columns to the levels once per data model. Missing files (null) add nothing. Returns the loaded files by name.
const F4 = (key, label, format, o = {}) => ({ key, label, format, unit: o.unit || null, higher_is: o.higher_is || "neutral", source: o.source || "", description: o.description || "", lens: o.lens || null, group: o.group || "Other", derived: !!o.derived });

export async function extendData(data, names) {
  const app = data.app;
  const files = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await app.loadData(n).catch(() => null)])));
  data.extended ??= new Set();
  for (const n of names) {
    if (data.extended.has(n) || !files[n]) continue;
    data.extended.add(n);
    try {
      if (n === "military") extendMilitary(data, files[n]);
      if (n === "districts") extendDistricts(data, files[n]);
      if (n === "citizens") extendCitizens(data, files[n]);
    } catch (err) {
      console.error(`advisors: could not add the ${n} columns`, err);
    }
  }
  return files;
}

function extendMilitary(data, mil) {
  const { states, metros } = data.levels;
  const o = { source: "defence_property", group: "Military" };
  const v = mil.vintage || "";
  states.addFields([
    F4("mil_open", "Open defence sites", "int", { ...o, unit: "sites", description: `Barracks, camps, ranges and other sites in use (${v}).` }),
    F4("mil_former", "Former defence sites", "int", { ...o, unit: "sites", description: `Sites in the list that had closed (${v}).` }),
    F4("mil_area", "Defence land", "int", { ...o, unit: "hectares, open sites", description: `Area of the open sites (${v}). The area of the naval base is not listed.` }),
  ]);
  for (const r of states.rows) {
    const s = mil.states?.[r.key];
    Object.assign(r.v, { mil_open: s?.open ?? 0, mil_former: s?.former ?? 0, mil_area: s?.area_ha ?? 0 });
  }
  metros.addFields([
    F4("encampment", "Garrison", "text", { ...o, description: `Fortress or garrison when the town passes the Encampment rule; blank otherwise. ${mil.rules?.encampment || mil.rule || ""}` }),
    F4("mil_open", "Open defence sites", "int", { ...o, unit: "sites", description: `Open sites in or next to the town's hexes (${v}).` }),
  ]);
  const byTown = new Map();
  for (const it of mil.installations || []) if (it.town && it.status !== "former") byTown.set(it.town, (byTown.get(it.town) || 0) + 1);
  for (const r of metros.rows) {
    const c = mil.cities?.[r.key];
    r.v.encampment = c ? (c.tier === "fortress" ? "Fortress" : "Garrison") + (c.naval ? " (naval)" : "") : null;
    r.v.mil_open = byTown.get(r.key) || 0;
  }
}

function extendDistricts(data, d) {
  const { metros } = data.levels;
  const cat = new Map((d.catalog || []).map((c) => [c.id, c]));
  const o = { source: "census_2022", group: "Districts" };
  metros.addFields([
    F4("city_type", "Town type", "text", { ...o, description: `The town's badge, named after its strongest district. Blank: no district stands out. ${d.rule?.text || ""}` }),
    F4("districts", "Districts", "text", { ...o, description: `Districts the town qualifies for, strongest first. ${d.rule?.text || ""}` }),
    F4("n_districts", "Number of districts", "int", { ...o, description: `How many districts pass the rule (up to ${d.rule?.max_per_city ?? 5}).` }),
    F4("top_industry", "Most specialised industry", "text", { ...o, description: "The industry whose share of the town's working residents is furthest above the State's share." }),
    F4("top_lq", "Its location quotient", "lq", { ...o, unit: "× the State's share of jobs", description: "The industry's share of the town's working residents ÷ its share in the whole State." }),
  ]);
  for (const r of metros.rows) {
    const c = d.cities?.[r.key];
    const top = c?.top?.[0];
    Object.assign(r.v, {
      city_type: c?.badge?.label ?? null,
      districts: c ? (c.districts || []).map((x) => cat.get(x.id)?.name || x.id).join(", ") || null : null,
      n_districts: c ? (c.districts || []).length : null,
      top_industry: top ? d.industries?.[top.key]?.title || top.key : null,
      top_lq: top?.lq ?? null,
    });
  }
}

// Citizens: a few telling shares of each census row (the City View draws the whole mix as person icons).
const CZ = [
  ["workforce", "executive"], ["workforce", "scholar"], ["workforce", "engineer"], ["workforce", "builder"], ["workforce", "healer"], ["workforce", "maker"], ["workforce", "labourer"],
  ["age", "child"], ["age", "young"],
  ["commute", "drive"], ["commute", "transit"], ["commute", "walk"], ["commute", "cycle"], ["commute", "home"],
  ["education", "postgrad"],
  ["nativity", "born_uk"], ["nativity", "born_eu"], ["nativity", "born_world"],
];
function extendCitizens(data, cz) {
  const { metros } = data.levels;
  const vint = cz.vintage || "Census 2022";
  const label = new Map(Object.entries(cz.groups || {}).flatMap(([row, list]) => list.map((g) => [`${row}.${g.key}`, g.label])));
  const rowDesc = cz.rows || {};
  const grp = { workforce: "Citizens: work", age: "Citizens: age", commute: "Citizens: commute", education: "Citizens: education", nativity: "Citizens: origin" };
  metros.addFields([
    ...CZ.map(([row, key]) => {
      const lbl = label.get(`${row}.${key}`) || key;
      return F4(`cz_${key}`, lbl, "pct", { unit: `share of ${(rowDesc[row] || row).toLowerCase()}`, source: "census_2022", group: grp[row], description: `${lbl}: share of ${(rowDesc[row] || row).toLowerCase()} (${vint}).` });
    }),
    F4("cz_median_age", "Median age", "years", { unit: "years", source: "census_2022", group: grp.age, description: `Median age of residents (${vint}), worked out from the census age bands.` }),
    F4("cz_specialist", "Most over-represented citizen", "text", { source: "census_2022", group: "Citizens", description: `The category furthest above the State's share. ${cz.rule?.text || ""}` }),
  ]);
  for (const r of metros.rows) {
    const c = cz.cities?.[r.key];
    for (const [row, key] of CZ) r.v[`cz_${key}`] = c?.[row]?.shares?.[key] ?? null;
    r.v.cz_median_age = c?.age?.median ?? null;
    const sp = (c?.specialists || []).find((s) => s.ratio >= 1);
    r.v.cz_specialist = sp ? `${label.get(`${sp.row}.${sp.key}`) || sp.key} ×${sp.ratio.toFixed(1)}` : null;
  }
}

/** The highlight for a set of rows of one level, with defaults (gold outline, other land dimmed when asked). */
export function rowsHighlight(level, rows, opts = {}) {
  if (!level || !rows || !rows.length) return null;
  const one = rows.length === 1 ? rows[0] : null;
  const label = opts.label ?? (one ? `${one.full || one.name}${one.sub ? `, Co. ${one.sub}` : ""}` : "");
  return { ...level.highlight(rows, opts), dimOthers: !!opts.dim, color: opts.color, label };
}
