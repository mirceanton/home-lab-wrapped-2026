// Reports cached before copy.kinds existed say nothing about what a caption is, so it is read off its
// first words here, and what library.py settles now (placing, persona, defaults) is worked out here too.
// Nothing new belongs in this file: once those reports have expired (14 days), only demo/ai-sample.json needs it.
const numbers = new Intl.NumberFormat("en-US");
const label = (value) => (typeof value === "string" ? value.trim() : "");
const lower = (value) => label(value).toLocaleLowerCase();
const list = (value) => (Array.isArray(value) ? value : []);
const names = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
const positive = (value) => Number.isSafeInteger(value) && value > 0;
const ordinal = (n) => {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th";
  return `${n}${suffix}`;
};

// The copy block of a report, whatever its age.
export function settledCopy(report) {
  const { copy, ai, totals, apps } = report;
  if (copy?.kinds) return copy;

  const line = (card) => label(copy?.lines?.[card] ?? ai?.lines?.[card]);
  const removed = list(apps?.removed_sample).map(lower).filter(Boolean);
  const repeat = list(report.on_repeat).filter((entry) => label(entry?.app) && positive(entry.commits)).slice(0, 5);
  const share = totals?.bot_share;
  const lines = {
    total: line("total") || (!(Number.isFinite(share) && share >= 0 && share <= 100) ? ""
      : share >= 50 ? "Well, “you” is doing a lot of work here…" : `${share}% came from bots.`),
    genres: label(copy?.lines?.genres) || "By your own commits", // the one in ai.lines never showed
    on_repeat: line("on_repeat") || (repeat.some((entry) => removed.includes(lower(entry.app)))
      ? "Fixed it… until there was nothing left to fix." : ""),
    bot_favourite: line("bot_favourite"),
    apps: line("apps") || (positive(apps?.removed) ? "Rest in /dev/null 🙏" : ""),
    night_owl: line("night_owl") || "← late, or early?",
    peak: line("peak"),
    summary: line("summary"),
  };
  const kinds = lines.night_owl.startsWith("←") ? { night_owl: "aside" } : {};

  // "You came 2nd. Out of 2." under a bot is the placing. So is nothing at all, when you did place.
  const top = list(report.top_artists).find((entry) => label(entry?.name) && positive(entry.commits));
  const bot = Boolean(top) && (report.top_artist_is_bot === true || top.bot === true);
  const you = lower(report.you?.name);
  const place = you ? list(report.top_artists).findIndex((entry) => lower(entry?.name) === you) + 1 : 0;
  lines.top_artist = line("top_artist");
  if (/^You came /.test(lines.top_artist || "You came ") && bot && place > 1 && positive(totals?.authors)) {
    kinds.top_artist = "placing";
    lines.top_artist = `You came ${ordinal(place)}…\nOut of ${numbers.format(totals.authors)}.`;
  } else if (!lines.top_artist && bot) {
    lines.top_artist = "A bot headlined your own repo. You get backstage passes.";
  }

  // The library's persona, unless nothing stood out and a live one was written for this repo.
  let persona = copy?.persona;
  if (!persona?.name || (persona.fallback && ai?.persona?.name)) {
    persona = ai?.persona?.name ? { ...ai.persona, live: true, art: undefined } : { ...report.personality };
    if (/night owl/i.test(persona.name)) persona.art = "owl";
  }
  return { persona, lines, kinds, genres: { ...names(ai?.genres), ...names(copy?.genres) } };
}
