// City View "Districts": what the town specialises in (districts.json) as strategy-game districts, plus the
// Encampment tier from military.json. A jobs district is an industry with a high share of the town's workers; a site
// district is a real port, airport, college or heritage site in or next to the town.
//
//   cityDistricts(ddata, mil, id) → [district]   the town's districts, strongest first, each with what the dock and
//                                                the map plaques need ({id, name, short, color, icon, lq, emp, …})
//   badgeOf(ddata, id) → {label, text, color, icon, district} | null | undefined   the city-type badge
//   districtsHtml(m, ddata, mil) → HTML          the section body
//   badgeHtml(m, ddata) → HTML                   the header badge
import { COUNTRY, esc, int, pct } from "../../format.js";
import { compact } from "./fmt.js";
import { icon } from "../../ui/icon.js";
import { hasIcon } from "../../icons.js";

// Stand-ins when icons.js lacks the icon the catalog names, and the emoji used when it lacks both.
const FALLBACK = {
  campus: ["y-science", "🎓"], commercial_hub: ["y-gold", "💰"], industrial_zone: ["y-production", "🏭"], mart: ["y-food", "🐄"],
  harbor: [null, "⚓"], aerodrome: [null, "✈️"], theater_square: ["y-culture", "🎭"], government_plaza: ["i-public_admin", "🏛"],
  encampment: [null, "⛺"],
};
const SHORT = {
  campus: "Campus", commercial_hub: "Commerce", industrial_zone: "Industry", mart: "Mart", harbor: "Harbour", aerodrome: "Airport",
  theater_square: "Heritage", government_plaza: "Gov. plaza", encampment: "Encampment",
};
const TIER = { garrison: "Garrison", fortress: "Fortress" };

const catCache = new WeakMap();
function catalog(ddata) {
  let m = catCache.get(ddata);
  if (!m) catCache.set(ddata, (m = new Map((ddata?.catalog || []).map((c) => [c.id, c]))));
  return m;
}

export function iconFor(id, cat) {
  if (cat?.icon && hasIcon(cat.icon)) return cat.icon;
  const f = FALLBACK[id]?.[0];
  return f && hasIcon(f) ? f : null;
}

const instCache = new WeakMap();
function installationsById(mil) {
  let m = instCache.get(mil);
  if (!m) instCache.set(mil, (m = new Map((mil?.installations || []).map((i) => [i.id, i]))));
  return m;
}

/**
 * The town's districts: districts.json entries (strongest first), with military.json's Encampment merged in (its
 * tier label; added at the end when only military.json has one).
 */
export function cityDistricts(ddata, mil, id) {
  const cat = catalog(ddata);
  const row = ddata?.cities?.[id] || null;
  const mc = mil?.cities?.[id] || null;
  const out = [];
  for (const d of row?.districts || []) {
    const c = cat.get(d.id) || {};
    out.push({
      ...d, name: c.name || d.id, color: c.color || "#5a6a7a", icon: iconFor(d.id, c), emoji: FALLBACK[d.id]?.[1] || "◆",
      cat: c, short: SHORT[d.id] || c.name || d.id, mapLq: d.lq, military: d.id === "encampment" ? mc : null,
    });
  }
  if (mc && !out.some((d) => d.id === "encampment")) {
    const c = cat.get("encampment") || {};
    out.push({
      id: "encampment", name: c.name || "Encampment", color: c.color || "#8a4a3a", icon: iconFor("encampment", c), emoji: "⛺",
      cat: c, lq: null, emp: null, short: TIER[mc.tier] || "Encampment", mapLq: null, military: mc, militaryOnly: true,
    });
  }
  for (const d of out) {
    if (d.military) d.tierLabel = TIER[d.military.tier] || d.military.tier;
  }
  return out;
}

/** The city-type badge; undefined while districts.json is loading, null when there is none. */
export function badgeOf(ddata, id) {
  if (!ddata) return ddata; // undefined (loading) or null (missing)
  const row = ddata.cities?.[id];
  if (!row) return null;
  if (!row.badge) return { label: "Diversified", text: "No single industry or site stands out.", color: "#6a7484", icon: null, district: null };
  const c = catalog(ddata).get(row.badge.district) || {};
  return { ...row.badge, color: c.color || "#6a7484", icon: iconFor(row.badge.district, c), emoji: FALLBACK[row.badge.district]?.[1] };
}

export function badgeHtml(m, ddata) {
  const b = badgeOf(ddata, m.city.id);
  if (!b) return "";
  return `<span class="cv-type${b.district ? "" : " plain"}" style="--tc:${esc(b.color)}" title="City type: ${esc(b.text || b.label)} (${esc(ddata.vintage || "")})">
    <span class="cv-type-ic">${icon(b.icon, b.emoji || "◆", { size: 13 })}</span>${esc(b.label)}</span>`;
}

function lqTag(lq, tip) {
  if (lq == null) return "";
  const cls = lq >= 1.25 ? "hi" : lq <= 0.75 ? "lo" : "mid";
  return `<span class="cv-lq ${cls}" title="${esc(tip || `${lq.toFixed(2)}× the national share of workers`)}">×${lq.toFixed(1)}</span>`;
}

const SITES_SHOWN = 4;

function districtCard(d, mil) {
  const c = d.cat || {};
  const facts = [];
  if (d.emp != null) facts.push(`<div><span>Workers</span><b>${compact(d.emp)}</b><small>${d.share != null ? `${pct(d.share, 1)} of the town` : ""}</small></div>`);
  if (d.strength != null) {
    facts.push(`<div title="Workers above the national norm: workers − workers ÷ ×N (how jobs districts are ranked)"><span>Above norm</span><b>${compact(Math.max(0, d.strength))}</b><small>workers</small></div>`);
  }
  const sites = d.sites || [];
  const siteHtml = sites.length ? `<div class="cv-dc-mil"><p class="cv-dc-inst">${sites.slice(0, SITES_SHOWN).map((x) =>
    `<span title="${esc(x.name)}: ${int(x.value)} ${esc(x.unit)}">${esc(x.name)} <small>${compact(x.value)} ${esc(x.unit.replace(/ a year$/, "/yr"))}</small></span>`).join("")}${
    sites.length > SITES_SHOWN ? `<small>+${sites.length - SITES_SHOWN} more</small>` : ""}</p></div>` : "";
  let milHtml = "";
  if (d.military) {
    const mc = d.military;
    const inst = installationsById(mil);
    const names = (mc.installations || []).map((i) => inst.get(i)?.name).filter(Boolean);
    const land = mc.area_ha > 0 ? `, ${int(mc.area_ha)} hectares` : "";
    milHtml = `<div class="cv-dc-mil">
      <p><b>${esc(d.tierLabel)}</b>${mc.naval ? " (naval)" : ""}: ${int(mc.installation_count)} open site${mc.installation_count === 1 ? "" : "s"}${land}.</p>
      ${names.length ? `<p class="cv-dc-inst">${names.slice(0, 5).map((n) => `<span>${esc(n)}</span>`).join("")}${
        names.length > 5 ? `<small>+${names.length - 5} more</small>` : ""}</p>` : ""}
    </div>`;
  }
  const title = d.military ? `${esc(d.name)} · ${esc(d.tierLabel)}` : esc(d.name);
  return `<div class="cv-dc" style="--dc:${esc(d.color)}" title="${esc(c.description || "")}">
    <div class="cv-dc-h"><span class="cv-dc-hex">${icon(d.icon, d.emoji, { size: 18 })}</span>
      <div class="cv-dc-t"><b>${title}</b><small>${esc(c.description || "")}</small></div>
      ${lqTag(d.lq, d.lq != null ? `This industry's share of the town's workers is ${d.lq.toFixed(2)}× the national share.` : "")}</div>
    ${facts.length ? `<div class="cv-dc-f">${facts.join("")}</div>` : ""}
    ${siteHtml}${milHtml}
  </div>`;
}

function topTable(row, ddata) {
  const top = row?.top || [];
  if (!top.length) return "";
  const max = Math.max(...top.map((t) => t.lq || 0), 1);
  return `<h4 class="cv-h4">Industries <span class="muted">most specialised first</span></h4>
  <div class="cv-top" role="table" aria-label="Industries, most specialised first">
    <div class="cv-top-r cv-top-hd" role="row"><span role="columnheader">Industry</span><span role="columnheader">Workers</span><span role="columnheader">Share</span><span role="columnheader">×${COUNTRY}</span></div>
    ${top.map((t) => {
      const title = ddata.industries?.[t.key]?.title || t.key;
      return `<div class="cv-top-r" role="row" title="${esc(title)}">
        <span role="cell" class="cv-top-n">${esc(title)}<i style="width:${((Math.log(1 + (t.lq || 0)) / Math.log(1 + max)) * 100).toFixed(1)}%"></i></span>
        <span role="cell">${compact(t.emp)}</span>
        <span role="cell">${pct(t.share, 0)}</span>
        <span role="cell"><b>${t.lq != null ? t.lq.toFixed(1) : "–"}</b></span></div>`;
    }).join("")}
  </div>`;
}

/** The Districts section body. ddata: districts.json (undefined while loading, null when missing). */
export function districtsHtml(m, ddata, mil) {
  if (ddata === undefined) return `<p class="muted cv-note">Loading districts…</p>`;
  if (!ddata) return `<p class="muted cv-note">District data is not available.</p>`;
  const id = m.city.id;
  const row = ddata.cities?.[id] || null;
  const list = cityDistricts(ddata, mil, id);
  const b = badgeOf(ddata, id);
  const lead = `<p class="cv-lead">${b?.district ? `<b class="cv-type-l" style="--tc:${esc(b.color)}">${esc(b.label)}</b> · ${esc(b.text || "")}. ` : ""}${
    row?.emp != null ? `${int(row.emp)} residents at work.` : ""}</p>`;
  const cards = list.length
    ? `<div class="cv-dcs">${list.map((d) => districtCard(d, mil)).join("")}</div>`
    : `<p class="muted cv-note">No district passes the rule here: the town's workers are spread like the country's, and it has no large site.</p>`;
  const milRule = mil?.rule && list.some((d) => d.military) ? `<p><b>Encampment:</b> ${esc(mil.rule)}</p>` : "";
  return `${lead}
    ${cards}
    ${topTable(row, ddata)}
    <div class="cv-schematic">
      <p><b>◆ On the map</b> each district stands as a plaque on a hex near the town. The positions are schematic: they show what the town has, not where it is.</p>
    </div>
    <details class="cv-more cv-rule"><summary>How districts are chosen</summary>
      <p>${esc(ddata.rule?.text || "")}</p>${milRule}
      <p>The census counts workers where they live, not where the employer is, so a commuter town shows its residents' industries.</p>
    </details>
    <p class="cv-note">${esc(ddata.vintage || "")}. ×N = the industry's share of workers compared with the national share.${
      mil && list.some((d) => d.military) ? ` Encampment: ${esc(mil.vintage || "")}.` : ""}</p>`;
}
