// What the cards are drawn with: checks on the report's values, and the bits of DOM that more than one card has.
const numbers = new Intl.NumberFormat("en-US");

export function element(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}

export function label(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function aiText(value) {
  return Array.from(label(value)).slice(0, 140).join("");
}

export const positive = (value) => Number.isSafeInteger(value) && value > 0;
export const percent = (value) => Number.isFinite(value) && value >= 0 && value <= 100;
export const count = (value) => numbers.format(value);
export const countOf = (value, word) => `${count(value)} ${word}${value === 1 ? "" : "s"}`;

export const eyebrow = (text) => element("p", "eyebrow", text);
// Plain text; `backticks` mark code.
export const paragraph = (text) => {
  const node = element("p", "copy");
  text.split("`").forEach((part, index) => part && node.append(index % 2 ? element("code", "", part) : part));
  return node;
};

export function ranked(value, nameKey, numberKey, limit) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry) => label(entry?.[nameKey]) && positive(entry?.[numberKey]))
    .slice(0, limit)
    .map((entry) => ({ name: label(entry[nameKey]), value: entry[numberKey], bot: entry.bot === true }));
}

export function titleClass(name) {
  if (name.length > 38) return "long-name";
  if (name.length > 15) return "compact-name";
  return "";
}

export function statTitle(value, title) {
  const numberClass = value.length > 8 ? "dense" : value.length > 5 ? "compact" : "";
  const heading = element("h2");
  heading.append(element("span", `stat-number ${numberClass}`, value), element("strong", "", title));
  return heading;
}

export function trackList(entries, unit, bars = false) {
  const list = element("ol", "track-list");
  list.setAttribute("role", "list");
  const max = Math.max(...entries.map((entry) => entry.value));
  entries.forEach((entry, index) => {
    const row = element("li");
    const rank = element("span", "track-rank", String(index + 1).padStart(2, "0"));
    rank.setAttribute("aria-hidden", "true");
    const value = element("span", "track-count", count(entry.value));
    value.append(element("span", "sr-only", entry.value === 1 ? ` ${unit}` : ` ${unit}s`));
    const name = element("span", "track-name", entry.friendly || entry.name);
    if (entry.friendly) name.append(element("span", "track-raw-name", entry.name));
    row.append(rank, name, value);
    if (bars) {
      const bar = element("span", "track-bar");
      bar.setAttribute("aria-hidden", "true");
      bar.style.width = `${100 * entry.value / max}%`;
      row.append(bar);
    }
    list.append(row);
  });
  return list;
}
