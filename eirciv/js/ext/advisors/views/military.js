// Military advisor ("General"): the Defence Forces' sites, open and former (military.json). The source has no troop
// numbers and no spending, so this view has none either.
import { esc, fin, el as mk } from "../core/util.js";
import { int, count3 } from "../core/fmt.js";
import { stackedBars, sizeLegend } from "../core/charts.js";
import { createTable } from "../core/table.js";
import { section, tiles, chips, segmented, sourcesHtml } from "../core/view.js";
import { rowsHighlight, extendData } from "../core/data.js";
import { frameBox, focusPoint } from "../core/frame.js";

const COMP_COLOR = { army: "#7d9a46", navy: "#3f6fc2", air_force: "#6fb3e0" };
const TIER_LABEL = { major: "Major", base: "Base", site: "Site" };
const FORMER_COLOR = "#8b8070";
const ha = (v) => (fin(v) ? `${int(v)} ha` : "–");

export async function mount(ctx) {
  const { app, data, el, link } = ctx;
  await extendData(data, ["military"]);
  const mil = app.data.military;
  if (!mil) {
    el.innerHTML = `<p class="adv-empty pad">military.json is not built, so the General has nothing to report.</p>`;
    return {};
  }
  const { states, metros } = data.levels;
  const comps = (mil.components || []).map((c) => ({ ...c, color: COMP_COLOR[c.id] || "#9a9aa8" }));
  const compById = new Map(comps.map((c) => [c.id, c]));
  const insts = (mil.installations || []).map((it) => ({ ...it, key: it.id, former: it.status === "former" }));
  const byKey = new Map(insts.map((it) => [it.key, it]));
  const nat = mil.national || {};
  const cName = (abbr) => data.countyName.get(abbr) || "";
  const st = { comps: new Set(comps.map((c) => c.id)), show: "open", state: null };
  const biggest = [...insts].filter((it) => !it.former && fin(it.area_ha)).sort((a, b) => b.area_ha - a.area_ha)[0];

  el.insertAdjacentHTML("beforeend", tiles([
    { label: "Open sites", value: int(nat.open), sub: "barracks, camps, ranges" },
    { label: "Former sites", value: int(nat.former), sub: "closed by 2022" },
    { label: "Defence land", value: ha(nat.area_ha), sub: biggest ? `${Math.round((biggest.area_ha / nat.area_ha) * 100)}% of it at the Curragh` : "" },
  ]) + `<p class="adv-callout">${esc(mil.caveats || "")}</p>`);

  // --- sites ----------------------------------------------------------------------------------------------------
  const iBody = section(el, { title: "Sites", kicker: esc(mil.vintage || ""), note: `Circle area follows the size of the site. ${esc(mil.rules?.tier || "")}` });
  const nOf = (id) => insts.filter((it) => it.component === id).length;
  chips(iBody, { label: "Services", items: comps.filter((c) => nOf(c.id)).map((c) => ({ key: c.id, label: c.name, color: c.color, count: nOf(c.id) })), onChange: (on) => { st.comps = on; apply(); } });
  segmented(iBody, { label: "Status", value: st.show, options: [{ value: "open", label: "Open" }, { value: "former", label: "Former" }, { value: "all", label: "Both" }], onChange: (v) => { st.show = v; apply(); } });
  const chip = mk("div", "adv-row adv-filterbar");
  iBody.appendChild(chip);
  chip.addEventListener("click", (e) => { if (e.target.closest("[data-clear-state]")) setState(null); });
  const aMax = Math.max(1, ...insts.map((it) => it.area_ha || 0));
  iBody.insertAdjacentHTML("beforeend", sizeLegend([100, 500, 1500], (v) => 20 * Math.sqrt(v / aMax), (v) => `${int(v)} ha`, "Circle area = size of the site"));
  const table = createTable(iBody, {
    caption: "Defence Forces sites", search: "Search sites and counties", rank: true, maxHeight: 300, rows: [], sort: { key: "area", dir: "desc" },
    searchText: (r) => `${r.name} ${cName(r.state)} ${compById.get(r.component)?.name || ""}`,
    columns: [
      { key: "name", label: "Site", align: "l", width: "minmax(0,1.9fr)", value: (r) => r.name, html: (r) => `<i class="dot" style="background:${r.former ? FORMER_COLOR : compById.get(r.component)?.color}"></i>${esc(r.name)}${r.former ? ` <span class="sub">former</span>` : ""}` },
      { key: "component", label: "Service", align: "l", width: "minmax(0,.9fr)", hideBelow: 400, value: (r) => compById.get(r.component)?.name, text: (r) => compById.get(r.component)?.name || r.component },
      { key: "state", label: "County", align: "l", width: "minmax(0,.8fr)", value: (r) => cName(r.state), text: (r) => cName(r.state) || "–" },
      { key: "area", label: "Area", width: "minmax(0,.7fr)", value: (r) => r.area_ha, text: (r) => ha(r.area_ha), title: "Hectares; – where the list gives none" },
    ],
    onHover: (r) => { link.hover(r ? { cells: new Set(r.cells?.length ? r.cells : [r.cell]), label: r.name } : null); bubbles.setHot(r ? r.key : null); },
    onClick: (r) => flyTo(r),
  });
  const flyTo = (r) => focusPoint(app, r.x, r.y, Math.min(app.cam.maxScale, Math.max(app.cam.scale, (app.cam.fitScale || 1) * 3)));

  // --- by county ------------------------------------------------------------------------------------------------
  const sBody = section(el, { title: "By county", note: "Click a county to show only its sites; click it again to clear." });
  const sHost = mk("div");
  let stacks = null;
  const drawCounties = (metric) => {
    sHost.innerHTML = "";
    const area = metric === "area";
    stacks = stackedBars(sHost, {
      ariaLabel: "Defence sites by county", fmt: area ? ha : int,
      keys: area ? [{ key: "area", label: "Open sites", color: COMP_COLOR.army }] : [{ key: "open", label: "Open", color: COMP_COLOR.army }, { key: "former", label: "Former", color: FORMER_COLOR }],
      rows: Object.entries(mil.states || {}).map(([k, s]) => ({ key: k, label: cName(k), parts: area ? { area: s.area_ha } : { open: s.open, former: s.former }, total: area ? s.area_ha : s.open + s.former, text: area ? ha(s.area_ha) : [s.open ? `${s.open} open` : "", s.former ? `${s.former} former` : ""].filter(Boolean).join(", ") }))
        .filter((r) => r.total > 0).sort((a, b) => b.total - a.total),
      onHover: (x) => link.hover(x ? rowsHighlight(states, [states.byKey.get(x.row.key)], { dim: true }) : null),
      onClick: (x) => setState(st.state === x.row.key ? null : x.row.key, true),
    });
    if (st.state) stacks.setSelected(st.state);
  };
  segmented(sBody, { label: "Measure", value: "sites", options: [{ value: "sites", label: "Sites" }, { value: "area", label: "Land" }], onChange: drawCounties });
  sBody.appendChild(sHost);

  // --- garrison towns -------------------------------------------------------------------------------------------
  const gBody = section(el, { title: "Garrison towns", note: esc(mil.rules?.encampment || mil.rule || "") });
  const towns = metros.rows.filter((r) => mil.cities?.[r.key]);
  const gTable = createTable(gBody, {
    caption: "Garrison towns", rank: true, maxHeight: 260, rows: towns, sort: { key: "area", dir: "desc" },
    columns: [
      { key: "name", label: "Town", align: "l", width: "minmax(0,1.6fr)", value: (r) => r.name, html: (r) => `${esc(r.name)} <span class="sub">${esc(r.sub)}</span>` },
      { key: "tier", label: "Rank", align: "l", value: (r) => r.v.encampment, text: (r) => r.v.encampment || "–" },
      { key: "sites", label: "Sites", value: (r) => mil.cities[r.key].installation_count, text: (r) => int(mil.cities[r.key].installation_count) },
      { key: "area", label: "Land", value: (r) => mil.cities[r.key].area_ha || null, text: (r) => ha(mil.cities[r.key].area_ha || null) },
    ],
    onHover: (r) => link.hover(r ? rowsHighlight(metros, [r]) : null),
    onClick: (r) => metros.focus(r),
  });

  el.insertAdjacentHTML("beforeend", sourcesHtml(data, mil.sources || ["defence_property"], [
    esc(mil.caveats || ""),
    "The list shows each site's status in 2022; sites may have opened, closed or been sold since.",
    "The size of a site says nothing about how many people serve there: training land is large, city barracks are small.",
  ].filter(Boolean)));

  // --- map ------------------------------------------------------------------------------------------------------
  const bubbles = ctx.bubbles("bases", {
    rMax: 20, minR: 3.5, alpha: 0.6,
    tip: (b) => `<b>${esc(b.it.name)}</b><br>${esc(compById.get(b.it.component)?.name || "")} · ${b.it.former ? "Former site" : esc(TIER_LABEL[b.it.tier] || "")}${fin(b.it.area_ha) ? ` · ${ha(b.it.area_ha)}` : ""} · Co. ${esc(cName(b.it.state))}`,
    onHover: (b) => table.setHot(b ? b.key : null),
    onClick: (b) => { table.setHot(b.key); flyTo(b.it); },
  });
  function setState(abbr, fly = false) {
    st.state = abbr;
    stacks?.setSelected(abbr);
    apply();
    const r = abbr ? states.byKey.get(abbr) : null;
    const box = r && fly ? app.highlightBounds({ states: new Set([r.ref]) }) : null;
    if (box) frameBox(app, box, { pad: 30, maxScale: 2.6 });
  }
  function apply() {
    const vis = insts.filter((it) => st.comps.has(it.component) && (st.show === "all" || it.former === (st.show === "former")) && (!st.state || it.state === st.state));
    table.setRows(vis);
    bubbles.set(vis.map((it) => ({ key: it.key, x: it.x, y: it.y, value: it.area_ha || 0, color: it.former ? FORMER_COLOR : compById.get(it.component)?.color, it })), { vMax: aMax });
    const r = st.state ? states.byKey.get(st.state) : null;
    link.base(r ? { states: new Set([r.ref]), dimOthers: true } : null);
    chip.innerHTML = r ? `<span class="adv-fchip">County: <b>${esc(r.name)}</b> · ${count3(vis.length)} sites<button type="button" data-clear-state aria-label="Clear the county filter">✕</button></span>` : "";
  }
  drawCounties("sites");
  apply();

  return {
    onMapHover(h) {
      const r = h.cell >= 0 ? states.rowAtCell(h.cell) : null;
      stacks?.setHot(r ? r.key : null);
      const fort = h.item?.kind === "fort" ? byKey.get(h.item.data?.id) : null;
      if (fort) table.setHot(fort.key);
      const m = h.cell >= 0 ? metros.rowAtCell(h.cell) : null;
      gTable.setHot(m && mil.cities?.[m.key] ? m.key : null, false);
    },
    onMapClick(ev) {
      const fort = ev.item?.kind === "fort" ? byKey.get(ev.item.data?.id) : null;
      if (fort) { table.setHot(fort.key); flyTo(fort); return true; }
      // A click on a county (not a town) filters the view to it; a second click clears it.
      if (ev.city || ev.state == null) return false;
      const abbr = states.rows[ev.state]?.key;
      if (!abbr) return false;
      setState(st.state === abbr ? null : abbr);
      return true;
    },
    onEscape() {
      if (st.state) { setState(null); return true; }
      return false;
    },
  };
}
