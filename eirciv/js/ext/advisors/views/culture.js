// Culture advisor ("Keeper of Wonders"): heritage sites, parks and universities (wonders.json), the Irish language and
// religion (Census 2022).
import { esc, fin, el as mk } from "../core/util.js";
import { int, pct, count3 } from "../core/fmt.js";
import { barList } from "../core/charts.js";
import { section, tiles, segmented, mapPicker, sourcesHtml } from "../core/view.js";
import { highLow, placeBars, placeHist, placeScatter, smallAreasNote, viewOf } from "../core/places.js";
import { focusPoint } from "../core/frame.js";

const KIND = {
  natural: { label: "Nature", color: "#6aa84f" },
  university: { label: "Universities", color: "#4a86d6" },
  landmark: { label: "Heritage", color: "#e0b54c" },
};
const RULE_TITLE = { unesco: "World Heritage Sites", national_park: "National parks", heritage: "Heritage sites (OPW)", university: "Universities" };
const TOWN_MIN = 1500;

function metricText(w) {
  const m = w.metrics || {};
  if (w.rule === "unesco") return `listed ${m.inscribed}`;
  if (w.rule === "national_park") return fin(m.area_ha) ? `${int(m.area_ha)} ha` : "–";
  if (fin(m.students)) return `${int(m.students)} students`;
  return fin(m.visits) ? `${count3(m.visits)} visits` : "–";
}
const metric = (w) => (w.rule === "national_park" ? w.metrics?.area_ha : w.rule === "unesco" ? null : w.metrics?.students ?? w.metrics?.visits) ?? null;

export async function mount(ctx) {
  const { app, data, el, link } = ctx;
  const won = await app.loadData("wonders");
  const n = data.nat;
  const { states, counties } = data.levels;
  const wonders = (won?.wonders || []).map((w) => ({ ...w, key: w.id }));
  const by = new Map(wonders.map((w) => [w.key, w]));
  const count = (rule) => wonders.filter((w) => w.rule === rule).length;
  const mean = (k) => {
    if (!counties) return null;
    let a = 0, p = 0;
    for (const r of counties.rows) if (fin(r.v[k]) && fin(r.v.population)) { a += r.v[k] * r.v.population; p += r.v.population; }
    return p ? a / p : null;
  };
  const cath = mean("catholic"), none = mean("no_religion");

  el.insertAdjacentHTML("beforeend", tiles([
    { label: "Wonders", value: int(wonders.length), sub: `${count("heritage")} heritage sites · ${count("national_park")} parks` },
    { label: "Can speak Irish", value: pct(n.irish), sub: `${count3(n.yields?.culture)} people aged 3+` },
    { label: "Catholic", value: pct(cath), sub: `${pct(none)} have no religion` },
  ]));

  const mapRow = mk("div", "adv-sec adv-mapsec");
  el.appendChild(mapRow);
  mapPicker(ctx, mapRow, {
    value: "terrain",
    options: [{ value: "terrain", label: "Terrain", lens: () => null }]
      .concat([["irish", "Irish"], ["catholic", "Catholic"], ["no_religion", "No religion"], ["other_religion", "Other"]].filter(([id]) => app.lensById?.get(id)).map(([id, label]) => ({ value: id, label, lens: () => id }))),
  });

  // --- wonders --------------------------------------------------------------------------------------------------
  let bars = [];
  const flyTo = (w) => { if (w) focusPoint(app, w.x, w.y, Math.min(app.cam.maxScale, Math.max(app.cam.scale, (app.cam.fitScale || 1) * 3.2))); };
  const bubbles = ctx.bubbles("wonders", {
    rMax: 9, minR: 9, alpha: 0.28,
    tip: (b) => `<b>${esc(b.it.name)}</b><br>${esc(RULE_TITLE[b.it.rule] || b.it.kind)} · ${esc(metricText(b.it))}${b.it.metrics?.year ? ` (${esc(b.it.metrics.year)})` : ""}${b.it.metrics?.note ? `<br><span class="sub">${esc(b.it.metrics.note)}</span>` : ""}`,
    onHover: (b) => { for (const w of bars) w.setHot(b ? b.key : null); },
    onClick: (b) => flyTo(b.it),
  });
  if (wonders.length) {
    const wBody = section(el, { title: "Wonders", kicker: "Each chosen by a published rule", note: "Hover a wonder to find it on the map; click to fly there." });
    const host = mk("div");
    const draw = (kind) => {
      host.innerHTML = "";
      bars = [];
      const vis = wonders.filter((w) => kind === "all" || w.kind === kind);
      for (const rule of won.rules || []) {
        const list = vis.filter((w) => w.rule === rule.id);
        if (!list.length) continue;
        host.insertAdjacentHTML("beforeend", `<h4 class="adv-h4">${esc(RULE_TITLE[rule.id] || rule.id)}</h4><p class="adv-note adv-rule">${esc(rule.text)}</p>`);
        bars.push(barList(host, {
          rank: rule.id !== "unesco", compact: true, ariaLabel: RULE_TITLE[rule.id] || rule.id,
          rows: list.map((w) => ({ key: w.key, label: w.short || w.name, full: w.name, sub: data.countyName.get(w.state) || "", value: metric(w), text: metricText(w), color: KIND[w.kind]?.color })),
          onHover: (r) => {
            const w = r ? by.get(r.key) : null;
            link.hover(w ? { cells: new Set(w.cells?.length ? w.cells : [w.cell]), label: w.short || w.name } : null);
            bubbles.setHot(w ? w.key : null);
          },
          onClick: (r) => flyTo(by.get(r.key)),
        }));
      }
      bubbles.set(vis.filter((w) => fin(w.x)).map((w) => ({ key: w.key, x: w.x, y: w.y, value: 1, color: KIND[w.kind]?.color || "#ccc", it: w })), { vMax: 1 });
    };
    segmented(wBody, { label: "Kind", value: "all", options: [{ value: "all", label: "All" }, ...Object.entries(KIND).map(([k, x]) => ({ value: k, label: x.label }))], onChange: draw });
    wBody.appendChild(host);
    draw("all");
  } else el.insertAdjacentHTML("beforeend", `<p class="adv-empty pad">wonders.json is not built.</p>`);

  const parts = [];
  // --- Irish ----------------------------------------------------------------------------------------------------
  const gBody = section(el, { title: "An Ghaeilge", note: "People aged 3 and over who say they can speak Irish. The question is about ability: most of them do not use it every day." });
  const gHost = mk("div");
  const drawIrish = (id) => {
    gHost.innerHTML = "";
    placeBars(ctx, gHost, { level: data.levels[id], f: (r) => r.v.irish, n: 12, min: id === "metros" ? TOWN_MIN : 0, text: (x) => pct(x), color: "#4f9a5a", label: "Irish speakers" });
  };
  segmented(gBody, { label: "Places", value: counties ? "counties" : "states", options: [...(counties ? [{ value: "counties", label: "Electoral areas" }] : []), { value: "metros", label: "Towns" }, { value: "states", label: "Counties" }], onChange: drawIrish });
  gBody.appendChild(gHost);
  drawIrish(counties ? "counties" : "states");
  if (counties) {
    const h = mk("div");
    gBody.appendChild(h);
    parts.push(placeHist(ctx, h, { level: counties, field: "irish", domain: [0.2, 0.8], ramp: app.lensById?.get("irish")?.ramp, markers: [{ v: n.irish, label: `State ${pct(n.irish)}` }] }));

    // --- religion -----------------------------------------------------------------------------------------------
    const fBody = section(el, { title: "Religion", note: "What people wrote on the census form, not how often they go to church. County figures are means of their electoral areas (≈)." });
    highLow(ctx, fBody, { level: states, f: (r) => r.v.no_religion, text: (x) => pct(x), sub: (r) => `${pct(r.v.catholic, 0)} Catholic`, titles: ["Most with no religion", "Fewest with no religion"], color: "#7cc2a0", label: "No religion by county" });
    fBody.insertAdjacentHTML("beforeend", `<h4 class="adv-h4">Age and religion</h4>`);
    parts.push(placeScatter(ctx, fBody, { levels: ["counties", "states"], x: { key: "catholic" }, y: { key: "no_religion" }, c: { key: "over_65" }, height: 280 }));
  }

  el.insertAdjacentHTML("beforeend", sourcesHtml(data, [...(won?.sources || []), "census_2022"], [
    "Visitor numbers are from 2022 or 2024, the latest year each site has, so close ranks should not be compared too finely.",
    "Only heritage sites run by the Office of Public Works are ranked. The Cliffs of Moher, the Guinness Storehouse and other busy attractions are run by others and are not in the data.",
    "Only Killarney has a visitor count among the national parks, so parks are ordered by area.",
    ...smallAreasNote(data),
  ]));
  return viewOf(...parts);
}
