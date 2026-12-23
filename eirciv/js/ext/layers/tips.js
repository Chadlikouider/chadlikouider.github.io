// Hover tooltips for the map-art layers (HTML strings; every data value is escaped). Each says where the number comes
// from and the caveat that matters for it.
import { esc, compact, int } from "../../format.js";
import { FORT_KINDS, fortKind, WONDER_KINDS } from "../../render/art/sites.js";

const muted = (s) => `<span class="muted">${s}</span>`;
const num = (n) => (n == null || !Number.isFinite(n) ? "–" : compact(n));
const sign = (x) => (x > 0 ? "+" : x < 0 ? "−" : "±");
// "CO" → "Co. Cork" (the abbreviation when the county is unknown)
const county = (m, abbr) => {
  const st = m.w.raw.states?.find((s) => s.abbr === abbr);
  return st ? `Co. ${st.name}` : abbr || "";
};

export const tips = {
  port(p, m) {
    const lines = [
      `<b>${esc(p.name)} Port</b> ${muted(esc(county(m, p.state)))}`,
      `#${esc(p.rank)} by goods handled · <b>${num(p.tonnes)}</b> tonnes (${esc(p.year ?? "")})`,
    ];
    if (p.arrivals != null) lines.push(`${int(p.arrivals)} ship arrivals`);
    return lines.join("<br>");
  },
  airport(a, m) {
    const hubs = m.data.infrastructure?.hubs || {};
    const lines = [`<b>${esc(a.name)}</b> ${muted(esc([a.id, county(m, a.state)].filter(Boolean).join(", ")))}`, esc(hubs[a.hub] || "Airport")];
    if (a.passengers != null) {
      let ch = "";
      if (a.passengers_prev > 0) {
        const r = a.passengers / a.passengers_prev - 1;
        ch = ` (${sign(r)}${Math.abs(r * 100).toFixed(1)}% on ${a.year - 1})`;
      }
      lines.push(`<b>${num(a.passengers)}</b> passengers in ${esc(a.year)}${ch}`);
      if (a.flights != null) lines.push(`${int(a.flights)} flights${a.freight_tonnes ? ` · ${int(a.freight_tonnes)} tonnes of freight` : ""}`);
    } else lines.push(muted("No passenger count in the source."));
    return lines.join("<br>");
  },
  fort(f, m) {
    const comp = m.data.military?.components?.find((c) => c.id === f.component);
    const name = comp?.name || FORT_KINDS[fortKind(f.component)]?.name || "Defence site";
    const former = f.status === "former";
    const tier = { major: "Major site", base: "Barracks or camp", site: "Small site" }[f.tier] || "";
    const lines = [
      `<b>${esc(f.name)}</b> ${muted(esc(county(m, f.state)))}`,
      former ? `${esc(name)} · closed` : `${esc(name)} · ${esc(tier)}`,
    ];
    if (f.area_ha != null && f.area_ha > 0) lines.push(`${f.area_ha >= 10 ? int(f.area_ha) : f.area_ha.toFixed(1)} hectares`);
    lines.push(muted("Sized by land area: no troop numbers are published per site."));
    return lines.join("<br>");
  },
  range(r, m) {
    return [`<b>${esc(r.name)}</b> ${muted(esc(county(m, r.state)))}`, `Restricted ground · ${int(r.area_km2)} km²`].join("<br>");
  },
  wonder(x, m) {
    const k = WONDER_KINDS[x.kind]?.name || "Wonder";
    const rule = m.data.wonders?.rules?.find((r) => r.id === x.rule);
    const mt = x.metrics || {};
    const lines = [`<b>${esc(x.name)}</b> ${muted(esc(county(m, x.state)))}`];
    if (x.rule === "unesco") lines.push(`World Heritage Site since ${esc(mt.inscribed ?? "–")}`);
    else if (x.rule === "national_park") lines.push(`National park · #${esc(x.rank)} by area`);
    else if (x.kind === "university") lines.push(`${esc(k)} · #${esc(x.rank)} by students`);
    else lines.push(`Heritage site · #${esc(x.rank)} by visits`);
    if (mt.area_ha != null) lines.push(`${int(mt.area_ha / 100)} km²`);
    if (mt.students != null) lines.push(`<b>${int(mt.students)}</b> students (${esc(mt.year)})`);
    if (mt.visits != null) lines.push(`<b>${num(mt.visits)}</b> visits (${esc(mt.year)})`);
    if (mt.note) lines.push(esc(mt.note));
    if (rule?.text) lines.push(muted(esc(rule.text)));
    return lines.join("<br>");
  },
};
