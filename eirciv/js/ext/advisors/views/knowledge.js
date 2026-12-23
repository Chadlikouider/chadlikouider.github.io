// Knowledge advisor: degrees, professional jobs (the Science yield), broadband and the universities.
import { fin, ratio, RAMPS } from "../core/util.js";
import { pct, int, count3 } from "../core/fmt.js";
import { barList } from "../core/charts.js";
import { section, tiles, segmented, mapPicker, sourcesHtml } from "../core/view.js";
import { placeBars, placeHist, placeScatter, placeTable, smallAreasNote, viewOf } from "../core/places.js";
import { focusPoint } from "../core/frame.js";

const TOWN_MIN = 5000;

export async function mount(ctx) {
  const { app, data, el, link } = ctx;
  const won = await app.loadData("wonders").catch(() => null);
  const n = data.nat;
  const { metros, counties } = data.levels;
  const sci = app.data.nation.yields?.find((y) => y.key === "science");
  const natShare = ratio(n.yields?.science, n.employed);

  el.insertAdjacentHTML("beforeend", tiles([
    { label: "Professionals", value: count3(n.yields?.science), sub: "the Science yield", color: sci?.color },
    { label: "Degree holders", value: pct(n.degrees), sub: "of adults out of education" },
    { label: "Broadband", value: pct(n.broadband), sub: "of households" },
  ]));

  const mapRow = document.createElement("div");
  mapRow.className = "adv-sec adv-mapsec";
  el.appendChild(mapRow);
  mapPicker(ctx, mapRow, {
    value: "degrees",
    options: [["degrees", "Degrees"], ["professionals", "Professionals"]].filter(([id]) => app.lensById?.get(id)).map(([id, label]) => ({ value: id, label, lens: () => id }))
      .concat({ value: "terrain", label: "Terrain", lens: () => null }),
  });

  // --- science yield --------------------------------------------------------------------------------------------
  const sBody = section(el, { title: "The Science yield", note: `${sci?.description || ""} The share ranking covers towns of ${int(TOWN_MIN)} people or more.` });
  const sHost = document.createElement("div");
  const share = (r) => ratio(r.v.y_science, r.v.employed);
  const drawSci = (mode) => {
    sHost.innerHTML = "";
    placeBars(ctx, sHost, mode === "abs"
      ? { level: metros, f: (r) => r.v.y_science, n: 12, text: count3, sub: (r) => `${pct(share(r))} of workers`, color: sci?.color, label: "Most professionals" }
      : { level: metros, f: share, n: 12, min: TOWN_MIN, text: (v) => pct(v), sub: (r) => `×${(share(r) / natShare).toFixed(2)} the State`, color: sci?.color, label: "Highest share of professionals" });
  };
  segmented(sBody, { label: "Rank by", value: "share", options: [{ value: "share", label: "Share of workers" }, { value: "abs", label: "Most workers" }], onChange: drawSci });
  sBody.appendChild(sHost);
  drawSci("share");

  // --- universities ---------------------------------------------------------------------------------------------
  const unis = (won?.wonders || []).filter((w) => w.kind === "university");
  if (unis.length) {
    const uBody = section(el, { title: "Universities", note: "The 12 biggest universities by students, 2024/25. A university with several campuses is drawn at one place." });
    barList(uBody, {
      rank: true, ariaLabel: "Universities by students",
      rows: unis.map((w) => ({ key: w.id, label: w.short || w.name, full: w.name, sub: data.countyName.get(w.state) || "", value: w.metrics?.students, text: fin(w.metrics?.students) ? int(w.metrics.students) : "–", color: sci?.color, w })),
      onHover: (r) => link.hover(r ? { cells: new Set([r.w.cell]), label: r.w.name } : null),
      onClick: (r) => focusPoint(app, r.w.x, r.w.y, Math.min(app.cam.maxScale, (app.cam.fitScale || 1) * 3)),
    });
  }

  const parts = [];
  // --- degrees and work -----------------------------------------------------------------------------------------
  const dBody = section(el, { title: "Degrees and unemployment", note: "Adults with a degree across, unemployment up; colour = broadband. Drag to select; hover the map to find a place." });
  parts.push(placeScatter(ctx, dBody, { levels: ["counties", "metros", "states"], x: { key: "degrees" }, y: { key: "unemployment" }, c: { key: "broadband", ramp: RAMPS.seq } }));

  if (counties) {
    const bBody = section(el, { title: "Who is offline", note: "Electoral areas by the share of households with broadband. Hover a bar to outline those areas." });
    const host = document.createElement("div");
    bBody.appendChild(host);
    parts.push(placeHist(ctx, host, { level: counties, field: "broadband", domain: [0.65, 1], ramp: RAMPS.seq, markers: [{ v: n.broadband, label: `State ${pct(n.broadband)}` }] }));
    placeTable(ctx, bBody, { level: counties, caption: "Broadband and degrees by electoral area", sort: "broadband", dir: "asc", cols: [{ key: "population", label: "People" }, { key: "broadband", bar: "rgba(74,134,214,.4)", max: 1 }, { key: "degrees" }] });
  }

  el.insertAdjacentHTML("beforeend", sourcesHtml(data, ["census_2022", "hea_students"], [
    "Professionals are counted where they live, not where they work, by occupation: a teacher and an engineer both count.",
    "Degrees are shares of people aged 15 and over who have finished their education, so students are left out.",
    "Broadband is what households reported in 2022. It says nothing about speed, and coverage may have changed since.",
    ...smallAreasNote(data),
  ]));
  return viewOf(...parts);
}
