// Commerce advisor ("Master of Trade"): the ports and airports, and the road and rail network (infrastructure.json).
import { esc, fin, ratio, el as mk } from "../core/util.js";
import { int, pct, count3, signedPct } from "../core/fmt.js";
import { barList, sizeLegend } from "../core/charts.js";
import { section, tiles, segmented, sourcesHtml } from "../core/view.js";
import { placeBars } from "../core/places.js";
import { focusPoint } from "../core/frame.js";

const PORT_COLOR = "#4f9ad6", AIR_COLOR = "#e6cf86";

export async function mount(ctx) {
  const { app, el, link, data } = ctx;
  const infra = await app.loadData("infrastructure");
  if (!infra) {
    el.innerHTML = `<p class="adv-empty pad">infrastructure.json is not built, so the Master of Trade has nothing to report.</p>`;
    return {};
  }
  const v = infra.vintage || {};
  const ports = (infra.ports || []).map((p) => ({ ...p, key: `p${p.id}` }));
  const airports = (infra.airports || []).map((a) => ({ ...a, key: `a${a.id}` }));
  const county = (abbr) => data.countyName.get(abbr) || "";
  const total = (list, k) => list.reduce((a, x) => a + (fin(x[k]) ? x[k] : 0), 0);
  const goods = total(ports, "tonnes"), pax = total(airports, "passengers");
  const top = ports[0], topAir = airports[0];

  el.insertAdjacentHTML("beforeend", tiles([
    { label: "Goods through ports", value: `${count3(goods)} t`, sub: `${int(ports.length)} ports, ${v.ports || ""}`, color: PORT_COLOR },
    { label: "Air passengers", value: count3(pax), sub: `arrivals and departures, ${v.airports || ""}`, color: AIR_COLOR },
    { label: "Through Dublin", value: pct(ratio(topAir?.passengers, pax), 0), sub: `of air passengers, ${pct(ratio(top?.tonnes, goods), 0)} of port goods` },
  ]));

  const sites = new Map([...ports, ...airports].map((s) => [s.key, s]));
  let portBars = null, airBars = null, portBubbles = null, airBubbles = null;
  const hoverSite = (s) => {
    link.hover(s ? { cells: new Set(s.cell != null ? [s.cell] : []), label: s.name } : null);
    portBubbles?.setHot(s ? s.key : null);
    airBubbles?.setHot(s ? s.key : null);
  };
  const flyTo = (p) => { if (p) focusPoint(app, p.x, p.y, Math.min(app.cam.maxScale, Math.max(app.cam.scale, (app.cam.fitScale || 1) * 3))); };
  const link2 = { onHover: (r) => hoverSite(r ? sites.get(r.key) : null), onClick: (r) => flyTo(sites.get(r.key)) };

  // --- ports ----------------------------------------------------------------------------------------------------
  const pBody = section(el, { title: "Ports", kicker: esc(v.ports || ""), note: esc(infra.rules?.ports || "") });
  const pHost = mk("div");
  const drawPorts = (k) => {
    pHost.innerHTML = "";
    portBars = barList(pHost, {
      rank: true, ariaLabel: "Busiest ports", ...link2,
      rows: ports.filter((p) => fin(p[k])).sort((a, b) => b[k] - a[k]).map((p) => ({ key: p.key, label: p.name, sub: k === "tonnes" ? `${pct(p.tonnes / goods)} of the total` : county(p.state), value: p[k], text: k === "tonnes" ? `${count3(p[k])} t` : int(p[k]), color: PORT_COLOR })),
    });
  };
  segmented(pBody, { label: "Rank by", value: "tonnes", options: [{ value: "tonnes", label: "Goods" }, { value: "arrivals", label: "Ship arrivals" }], onChange: drawPorts });
  pBody.appendChild(pHost);
  drawPorts("tonnes");

  // --- airports -------------------------------------------------------------------------------------------------
  const aBody = section(el, { title: "Airports", kicker: esc(v.airports || ""), note: esc(infra.rules?.airports || "") });
  const aHost = mk("div");
  const drawAir = (k) => {
    aHost.innerHTML = "";
    airBars = barList(aHost, {
      rank: true, ariaLabel: "Busiest airports", ...link2,
      rows: airports.filter((a) => fin(a[k])).sort((a, b) => b[k] - a[k]).map((a) => {
        const ch = k === "passengers" && a.passengers_prev > 0 ? a.passengers / a.passengers_prev - 1 : null;
        return { key: a.key, label: a.name, sub: fin(ch) ? `${signedPct(ch)} on ${a.year - 1}` : county(a.state), value: a[k], text: k === "freight_tonnes" ? `${count3(a[k])} t` : count3(a[k]), color: AIR_COLOR };
      }),
    });
    const none = airports.filter((a) => !fin(a[k])).map((a) => a.name);
    if (none.length) aHost.insertAdjacentHTML("beforeend", `<p class="adv-note">No figure published: ${esc(none.join(", "))}.</p>`);
  };
  segmented(aBody, { label: "Rank by", value: "passengers", options: [{ value: "passengers", label: "Passengers" }, { value: "flights", label: "Flights" }, { value: "freight_tonnes", label: "Freight" }], onChange: drawAir });
  aBody.appendChild(aHost);
  drawAir("passengers");

  // --- on the map -----------------------------------------------------------------------------------------------
  const mBody = section(el, { title: "On the map" });
  const sizeBox = mk("div");
  const pMax = Math.max(1, ...ports.map((p) => p.tonnes || 0)), aMax = Math.max(1, ...airports.map((a) => a.passengers || 0));
  portBubbles = ctx.bubbles("ports", {
    rMax: 24, minR: 3, alpha: 0.5,
    tip: (b) => `<b>${esc(b.it.name)}</b><br>Port · <b>${count3(b.it.tonnes)} t</b> of goods (${b.it.year}) · rank ${b.it.rank}<br><span class="sub">${int(b.it.arrivals)} ship arrivals</span>`,
    onHover: (b) => portBars?.setHot(b ? b.key : null),
    onClick: (b) => { portBars?.setHot(b.key); flyTo(b.it); },
  });
  airBubbles = ctx.bubbles("airports", {
    rMax: 24, minR: 3, alpha: 0.5,
    tip: (b) => `<b>${esc(b.it.name)}</b><br>${esc(infra.hubs?.[b.it.hub] || "Airport")} · <b>${count3(b.it.passengers)}</b> passengers (${b.it.year})${fin(b.it.freight_tonnes) ? `<br><span class="sub">${count3(b.it.freight_tonnes)} t of freight</span>` : ""}`,
    onHover: (b) => airBars?.setHot(b ? b.key : null),
    onClick: (b) => { airBars?.setHot(b.key); flyTo(b.it); },
  });
  const drawSites = (show) => {
    const P = show === "both" || show === "ports", A = show === "both" || show === "air";
    portBubbles.set(P ? ports.filter((p) => fin(p.tonnes)).map((p) => ({ key: p.key, x: p.x, y: p.y, value: p.tonnes, color: PORT_COLOR, it: p })) : [], { vMax: pMax });
    airBubbles.set(A ? airports.filter((a) => fin(a.passengers)).map((a) => ({ key: a.key, x: a.x, y: a.y, value: a.passengers, color: AIR_COLOR, it: a })) : [], { vMax: aMax });
    sizeBox.innerHTML = (P ? sizeLegend([1e6, 1e7], (x) => 24 * Math.sqrt(x / pMax), (x) => `${count3(x)} t`, "Ports (blue): goods") : "")
      + (A ? sizeLegend([1e6, 1e7], (x) => 24 * Math.sqrt(x / aMax), (x) => count3(x), "Airports (gold): passengers") : "");
  };
  segmented(mBody, { label: "Show", value: "both", options: [{ value: "both", label: "Ports & airports" }, { value: "ports", label: "Ports" }, { value: "air", label: "Airports" }, { value: "none", label: "None" }], onChange: drawSites });
  mBody.appendChild(sizeBox);
  drawSites("both");

  // --- who works in trade ---------------------------------------------------------------------------------------
  const wBody = section(el, { title: "Who works in transport", note: "Share of residents at work in transport and communications (Census 2022), towns of 5,000 people or more. The census group includes IT and telecoms." });
  placeBars(ctx, wBody, { level: data.levels.metros, f: (r) => r.v.j_transport, n: 8, min: 5000, text: (x) => pct(x), color: PORT_COLOR, label: "Towns by transport and communications jobs" });

  const nBody = section(el, { title: "Roads and rails", open: false });
  nBody.innerHTML = `<p class="adv-note">${esc(infra.rules?.roads || "")}</p><p class="adv-note">${esc(infra.rules?.rail || "")}</p><p class="adv-note">Switch the road, rail and site art on or off from the <b>Map</b> menu beside Resources.</p>`;

  el.insertAdjacentHTML("beforeend", sourcesHtml(data, infra.sources || [], [
    "Port figures are goods handled, in and out together; the data here does not split imports from exports.",
    "Ferries carry lorries as well as people, so ports with ferry routes, such as Dublin and Rosslare, have many arrivals.",
    "There is no data on what moves between towns, so no trade routes are drawn.",
    "The roads and railways are map art from Natural Earth, simplified: some lines and stations are missing.",
  ]));

  return {
    onMapHover(h) {
      if (h.item?.kind === "port") portBars?.setHot(`p${h.item.data?.id}`);
      if (h.item?.kind === "airport") airBars?.setHot(`a${h.item.data?.id}`);
    },
    onMapClick(ev) {
      if (ev.item?.kind === "port" || ev.item?.kind === "airport") { flyTo(ev.item.data); return true; }
      return false;
    },
  };
}
