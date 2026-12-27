// Shared by every scene. Colours, small drawing helpers, and the sample numbers for the catalogue.
export const C = { ink: "#160327", paper: "#fffafc", lime: "#d4ff3a", pink: "#ff2d87", orange: "#ff7a1a", yellow: "#ffe14d",
  violet: "#4b1aa9", deep: "#2a0b66", teal: "#17a78e", grey: "#8f7bb8" };

// Names from the repo are strangers' text: always go through esc() on their way into draw().
export const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const cut = (text, n) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

export const mono = (x, y, size, text, fill = C.paper, more = "") =>
  `<text x="${x}" y="${y}" font-family="JetBrains Mono, monospace" font-weight="700" font-size="${size}" fill="${fill}" ${more}>${esc(text)}</text>`;
export const display = (x, y, size, text, fill = C.paper, more = "") =>
  `<text x="${x}" y="${y}" font-family="Inter Display, system-ui, sans-serif" font-weight="900" font-size="${size}" fill="${fill}" ${more}>${esc(text)}</text>`;
export const box = (x, y, w, h, fill, rx = 3, more = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" ${more}/>`;

export function svg(markup) {
  const holder = document.createElement("div");
  holder.innerHTML = `<svg viewBox="0 0 160 100" aria-hidden="true">${markup}</svg>`;
  return holder.firstChild;
}

// Rotate or scale around a point of the drawing (viewBox units), not the element's own box.
export const at = (x, y) => ({ svgOrigin: `${x} ${y}` });
// The same, set once in the markup: GSAP reads it as the element's origin. Use it when several tweens turn or
// scale the same element, because passing svgOrigin again in every tween drifts.
export const pivot = (x, y) => `data-svg-origin="${x} ${y}"`;

// A tweenable value that redraws whenever it changes: tl.to(driven(0, draw), { v: 1 }).
export const driven = (value, draw) => { draw(value); return { get v() { return value; }, set v(next) { value = next; draw(next); } }; };
