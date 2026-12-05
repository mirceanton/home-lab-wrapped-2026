// Draws a persona art recipe (see src/wrapped/enrich.py: clean_art) as inline SVG.
// The recipe is model output, so it is treated as untrusted data: only known shape types,
// numbers clamped to the canvas, colours that match #rrggbb, animations from a fixed list.
// Nothing from it is ever parsed as markup; every node is built with createElementNS.

const NS = "http://www.w3.org/2000/svg";
const HEX = /^#[0-9a-f]{6}$/i;
const ANIMS = new Set(["none", "spin", "pulse", "float", "bob", "blink", "orbit", "wiggle", "twinkle"]);
const MOTIONS = new Set(["pop", "drop", "spin", "rise"]);

const num = (value, lo, hi, fallback) => {
  const n = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return n === undefined ? undefined : Math.min(Math.max(n, lo), hi);
};

function node(tag, attrs) {
  const el = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  return el;
}

function polygon(cx, cy, radii, count, rotate) {
  const points = [];
  for (let i = 0; i < count * radii.length; i++) {
    const r = radii[i % radii.length];
    const angle = (rotate - 90) * Math.PI / 180 + i * Math.PI / (count * radii.length / 2);
    points.push(`${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`);
  }
  return points.join(" ");
}

function shapeNode(shape, color) {
  const rotate = num(shape.rotate, -180, 180, 0);
  switch (shape.type) {
    case "circle":
      return node("circle", { cx: num(shape.cx, 0, 100, 50), cy: num(shape.cy, 0, 100, 50), r: num(shape.r, 1, 50, 10), fill: color });
    case "ring":
      return node("circle", { cx: num(shape.cx, 0, 100, 50), cy: num(shape.cy, 0, 100, 50), r: num(shape.r, 1, 50, 10),
        fill: "none", stroke: color, "stroke-width": num(shape.width, 1, 20, 4) });
    case "rect": {
      const x = num(shape.x, 0, 100, 0), y = num(shape.y, 0, 100, 0);
      const w = num(shape.w, 1, 100, 10), h = num(shape.h, 1, 100, 10);
      return node("rect", { x, y, width: w, height: h, rx: num(shape.rx, 0, 50, 0), fill: color,
        transform: `rotate(${rotate} ${x + w / 2} ${y + h / 2})` });
    }
    case "star": {
      const r = num(shape.r, 1, 50, 10);
      return node("polygon", { points: polygon(num(shape.cx, 0, 100, 50), num(shape.cy, 0, 100, 50), [r, r * 0.45],
        Math.round(num(shape.points, 4, 8, 5)), rotate), fill: color });
    }
    case "triangle":
      return node("polygon", { points: polygon(num(shape.cx, 0, 100, 50), num(shape.cy, 0, 100, 50),
        [num(shape.r, 1, 50, 10)], 3, rotate), fill: color });
    case "wave": {
      const y = num(shape.y, 0, 100, 50), amp = num(shape.amp, 1, 20, 5);
      const waves = Math.round(num(shape.waves, 1, 6, 3));
      const step = 100 / (waves * 2);
      let d = `M0 ${y}`;
      for (let i = 0; i < waves * 2; i++) {
        d += ` Q${(i * step + step / 2).toFixed(2)} ${(y + (i % 2 ? amp : -amp)).toFixed(2)} ${((i + 1) * step).toFixed(2)} ${y}`;
      }
      return node("path", { d, fill: "none", stroke: color, "stroke-width": num(shape.width, 1, 12, 4), "stroke-linecap": "round" });
    }
    case "line": {
      if (!Array.isArray(shape.points)) return null;
      const points = shape.points.slice(0, 8)
        .filter((p) => Array.isArray(p) && p.length === 2)
        .map(([x, y]) => [num(x, 0, 100), num(y, 0, 100)])
        .filter(([x, y]) => x !== undefined && y !== undefined);
      if (points.length < 2) return null;
      return node("polyline", { points: points.map((p) => p.join(",")).join(" "), fill: "none", stroke: color,
        "stroke-width": num(shape.width, 1, 12, 4), "stroke-linecap": "round", "stroke-linejoin": "round" });
    }
    default:
      return null;
  }
}

export function renderArt(art) {
  if (!art || typeof art !== "object" || !Array.isArray(art.palette) || !Array.isArray(art.shapes)) return null;
  const palette = art.palette.filter((c) => typeof c === "string" && HEX.test(c)).slice(0, 4);
  if (palette.length < 2) return null;
  const svg = node("svg", { viewBox: "0 0 100 100", class: "persona-art", "aria-hidden": "true", focusable: "false" });
  for (const shape of art.shapes.slice(0, 14)) {
    if (!shape || typeof shape !== "object") continue;
    const index = Number.isInteger(shape.color) && shape.color >= 0 && shape.color < palette.length ? shape.color : 0;
    const el = shapeNode(shape, palette[index]);
    if (!el) continue;
    el.dataset.anim = ANIMS.has(shape.anim) ? shape.anim : "none";
    svg.append(el);
  }
  if (svg.childElementCount < 3) return null;
  svg.dataset.motion = MOTIONS.has(art.motion) ? art.motion : "pop";
  return svg;
}

// Fixed fallbacks for when the art model is off, slow or fails. Picked from the persona's name.
const P = ["#160327", "#d4ff3a", "#ff2d87", "#ffd60a"];
const PRESETS = {
  owl: { palette: P, motion: "drop", shapes: [
    { type: "triangle", cx: 30, cy: 26, r: 12, rotate: -15, color: 1 },
    { type: "triangle", cx: 70, cy: 26, r: 12, rotate: 15, color: 1 },
    { type: "circle", cx: 50, cy: 56, r: 36, color: 1, anim: "bob" },
    { type: "circle", cx: 36, cy: 48, r: 12, color: 0 },
    { type: "circle", cx: 64, cy: 48, r: 12, color: 0 },
    { type: "circle", cx: 38, cy: 46, r: 4, color: 3, anim: "blink" },
    { type: "circle", cx: 66, cy: 46, r: 4, color: 3, anim: "blink" },
    { type: "triangle", cx: 50, cy: 64, r: 6, rotate: 180, color: 2 },
  ] },
  robot: { palette: P, motion: "pop", shapes: [
    { type: "line", points: [[50, 18], [50, 8]], width: 4, color: 1 },
    { type: "circle", cx: 50, cy: 8, r: 5, color: 2, anim: "pulse" },
    { type: "rect", x: 20, y: 20, w: 60, h: 50, rx: 10, color: 1 },
    { type: "rect", x: 32, y: 34, w: 12, h: 12, rx: 3, color: 0, anim: "blink" },
    { type: "rect", x: 56, y: 34, w: 12, h: 12, rx: 3, color: 0, anim: "blink" },
    { type: "rect", x: 34, y: 56, w: 32, h: 5, rx: 2, color: 0 },
    { type: "rect", x: 30, y: 74, w: 40, h: 18, rx: 6, color: 2 },
  ] },
  sun: { palette: ["#160327", "#ffd60a", "#ff7a1a", "#ffffff"], motion: "rise", shapes: [
    { type: "star", cx: 50, cy: 46, r: 40, points: 8, color: 2, anim: "spin" },
    { type: "circle", cx: 50, cy: 46, r: 22, color: 1, anim: "pulse" },
    { type: "rect", x: 30, y: 74, w: 40, h: 18, rx: 4, color: 3 },
    { type: "ring", cx: 74, cy: 82, r: 6, width: 3, color: 3 },
    { type: "wave", y: 66, amp: 3, waves: 2, width: 3, color: 0, anim: "float" },
  ] },
  rocket: { palette: P, motion: "rise", shapes: [
    { type: "triangle", cx: 50, cy: 22, r: 14, color: 2 },
    { type: "rect", x: 38, y: 26, w: 24, h: 44, rx: 6, color: 1, anim: "bob" },
    { type: "circle", cx: 50, cy: 42, r: 6, color: 0 },
    { type: "triangle", cx: 34, cy: 66, r: 9, rotate: -30, color: 2 },
    { type: "triangle", cx: 66, cy: 66, r: 9, rotate: 30, color: 2 },
    { type: "triangle", cx: 50, cy: 82, r: 9, rotate: 180, color: 3, anim: "twinkle" },
  ] },
  gear: { palette: P, motion: "spin", shapes: [
    { type: "star", cx: 42, cy: 46, r: 30, points: 8, color: 1, anim: "spin" },
    { type: "circle", cx: 42, cy: 46, r: 10, color: 0 },
    { type: "star", cx: 74, cy: 74, r: 16, points: 6, color: 2, anim: "spin" },
    { type: "circle", cx: 74, cy: 74, r: 5, color: 0 },
    { type: "star", cx: 80, cy: 20, r: 6, points: 4, color: 3, anim: "twinkle" },
  ] },
};

export function fallbackArt(name = "") {
  const n = name.toLowerCase();
  const key = /night|owl|late|moon|midnight/.test(n) ? "owl"
    : /bot|delegat|robot|autom/.test(n) ? "robot"
    : /nine|9|office|day|sun|morning/.test(n) ? "sun"
    : /weekend|warrior|launch|ship/.test(n) ? "rocket"
    : /tinker|gear|build|fix/.test(n) ? "gear"
    : Object.keys(PRESETS)[[...n].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 5];
  return PRESETS[key];
}
