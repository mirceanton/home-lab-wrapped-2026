// The story: which cards there are, in what order. Each one, in cards/, has a theme (its colours in styles.css
// and the shapes behind it), a wipe it comes in with, and two functions:
//   draw(story)             the card's parts by name, in the order they are stacked, or null when the report has
//                           nothing for it. A part that doesn't apply is null or false. It has to look finished
//                           as drawn: without GSAP, or with reduced motion, that is all there is.
//   play(m, parts, shapes)  its entrance, with the moves in motion.js. m.card is the whole card.
import { renderArt } from "./art.js";
import { apps, bot, genres, repeat } from "./cards/lists.js";
import { night, peak } from "./cards/habits.js";
import { artist, commits, intro } from "./cards/opening.js";
import { personality, summary } from "./cards/closing.js";
import { aiText, element, label, paragraph } from "./cards/kit.js";
import { settledCopy } from "./legacy.js";

export { element, label };

const CARDS = [intro, commits, artist, genres, repeat, bot, apps, night, peak, personality, summary];
for (const { theme, wipe, play } of CARDS) {
  if (!wipe || !play) throw new Error(`The ${theme} card has no entrance`);
}

export function buildCards(report, identity) {
  const copy = settledCopy(report); // settled by library.py: every line, name and persona, all of it plain text
  const line = (slot) => aiText(copy.lines?.[slot]);
  const caption = (slot) => line(slot) && paragraph(line(slot));
  const story = { report, identity, copy, line, caption };
  return CARDS.flatMap((card) => {
    const parts = card.draw(story);
    if (!parts) return [];
    const node = element("article", `card ${card.theme}`);
    node.append(...Object.values(parts).filter(Boolean));
    return { ...card, node, parts };
  });
}

// Swap in persona art that finished generating after the Wrapped started playing.
export function replaceArt(cards, art) {
  const svg = renderArt(art);
  const holder = cards.find((card) => card.theme === "personality")?.parts.art;
  if (!svg || !holder) return null;
  holder.replaceChildren(svg);
  return svg;
}
