// Citizen figures for the City View's Citizens rows: cached canvases of the people in render/art/people.js, and the
// colours the rows use in their legends.
//
//   figureCanvas(row, key, cssH, dpr) → canvas   a cached canvas of one figure, cssH css px tall, 2:3 aspect
//   CATEGORY_COLOR[row][key]                the colour a category uses in legends and the national bar
import { drawCitizen } from "../../render/art/people.js";

// Picked to stay apart within a row and readable on the dark dock.
export const CATEGORY_COLOR = {
  workforce: {
    executive: "#3d4f86", scholar: "#8a5bc4", engineer: "#2f8fc4", clerk: "#c9a23a", builder: "#e0b020", healer: "#d8dde4",
    seller: "#d07a3a", maker: "#8a5a3a", labourer: "#6c9a3a",
  },
  age: { child: "#7cc4e8", young: "#5fae6a", midlife: "#c08a4a", elder: "#a8a4b8" },
  commute: { drive: "#c0503a", passenger: "#d0a040", transit: "#3a8ad0", walk: "#5fae6a", cycle: "#9a6ac4", home: "#c9a45c" },
  education: { primary: "#7a7f88", secondary: "#a88a5a", vocational: "#5f9ac4", degree: "#3a6ad0", postgrad: "#7a3ac4" },
  nativity: { born_ireland: "#5f9a7a", born_uk: "#c9a45c", born_eu: "#5a8ac0", born_world: "#c45a7a" },
};

const cache = new Map(); // `${row}|${key}|${cssH}|${dpr}` → canvas

export function figureCanvas(row, key, cssH, dpr = 1) {
  const k = `${row}|${key}|${cssH}|${dpr}`;
  let cv = cache.get(k);
  if (cv) return cv;
  const cssW = Math.round((cssH * 2) / 3);
  cv = document.createElement("canvas");
  cv.width = Math.ceil(cssW * dpr);
  cv.height = Math.ceil(cssH * dpr);
  const ctx = cv.getContext("2d");
  ctx.scale(dpr, dpr);
  drawCitizen(ctx, key, cssW / 2, cssH / 2, cssH, { row, color: CATEGORY_COLOR[row]?.[key] });
  cache.set(k, cv);
  return cv;
}
