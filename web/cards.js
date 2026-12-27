import { fallbackArt, renderArt } from "./art.js";
import { reserve } from "./personas.js";
import { summaryCard } from "./summary.js";

const numbers = new Intl.NumberFormat("en-US");
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function element(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}

export function label(value) {
  return typeof value === "string" ? value.trim() : "";
}

function aiText(value) {
  return Array.from(label(value)).slice(0, 140).join("");
}

const positive = (value) => Number.isSafeInteger(value) && value > 0;
const percent = (value) => Number.isFinite(value) && value >= 0 && value <= 100;
const count = (value) => numbers.format(value);
const countOf = (value, word) => `${count(value)} ${word}${value === 1 ? "" : "s"}`;
const validHour = (value) => Number.isInteger(value) && value >= 0 && value < 24;
const time = (hour) => `${String(hour).padStart(2, "0")}:00`;
const ordinal = (n) => {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th";
  return `${n}${suffix}`;
};

function ranked(value, nameKey, numberKey, limit) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry) => label(entry?.[nameKey]) && positive(entry?.[numberKey]))
    .slice(0, limit)
    .map((entry) => ({ name: label(entry[nameKey]), value: entry[numberKey], bot: entry.bot === true }));
}

function titleClass(name) {
  if (name.length > 38) return "long-name";
  if (name.length > 15) return "compact-name";
  return "";
}

function statTitle(value, title) {
  const numberClass = value.length > 8 ? "dense" : value.length > 5 ? "compact" : "";
  const heading = element("h2");
  heading.append(element("span", `stat-number ${numberClass}`, value), element("strong", "", title));
  return heading;
}

function trackList(entries, unit, bars = false) {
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

function chart(data, labels, ticks, highlight) {
  if (!Array.isArray(data)) return null;
  const values = labels.map((_, index) => positive(data[index]) ? data[index] : 0);
  const max = Math.max(...values);
  if (!max) return null;

  const figure = element("figure", "chart");
  const bars = element("div", "chart-bars");
  bars.setAttribute("aria-hidden", "true");
  bars.style.gridTemplateColumns = `repeat(${values.length}, minmax(0, 1fr))`;
  values.forEach((value, index) => {
    const bar = element("span", index === highlight ? "highlight" : "");
    bar.style.setProperty("--height", `${100 * value / max}%`);
    bar.title = `${labels[index]} · ${countOf(value, "commit")}`;
    bars.append(bar);
  });
  const axis = element("div", "chart-labels");
  axis.setAttribute("aria-hidden", "true");
  axis.append(...ticks.map((tick) => element("span", "", tick)));
  figure.append(bars, axis, element("figcaption", "sr-only", values
    .map((value, index) => `${labels[index]}: ${countOf(value, "commit")}`)
    .join(". ")));
  return figure;
}

function appSamples(items, title) {
  if (!Array.isArray(items)) return null;
  const names = items.map(label).filter(Boolean).slice(0, 3);
  if (!names.length) return null;
  const line = element("p", "samples");
  line.append(element("strong", "", title), document.createTextNode(" · "),
    element("span", title === "Skipped" ? "skipped-names" : "", names.join(", ")));
  return line;
}

export function buildCards(report, identity) {
  const { repo, year } = identity;
  // copy: picked from the handmade library. ai: what the library had no answer for. Both are plain text.
  const { totals, you, apps, peak, personality, ai, copy: library } = report;
  const cards = [];
  const add = (theme, name, ...content) => {
    const node = element("article", `card ${theme}`);
    node.append(...content.filter(Boolean));
    cards.push({ theme, name, node });
  };
  const eyebrow = (text) => element("p", "eyebrow", text);
  const copy = (text) => {
    const node = element("p", "copy");
    text.split("`").forEach((part, index) => part && node.append(index % 2 ? element("code", "", part) : part));
    return node;
  };
  const line = (card) => aiText(library?.lines?.[card] ?? ai?.lines?.[card]);
  const caption = (card, fallback = "") => {
    const text = line(card) || fallback;
    return text && copy(text);
  };

  const intro = element("h2", "", "Your");
  intro.append(element("span", "title-year", year), document.createTextNode("Homelab Wrapped"));
  add("intro", "Your Homelab Wrapped",
    intro,
    element("p", "repo-name", repo));

  if (positive(totals?.commits)) {
    const breakdown = element("div", "commit-breakdown");
    const botMeter = element("div", "share-meter");
    botMeter.setAttribute("aria-hidden", "true");
    const fill = element("span");
    fill.style.width = `${percent(totals.bot_share) ? totals.bot_share : 0}%`;
    botMeter.append(fill);
    const labels = element("div", "commit-labels");
    const breakdownLabel = (name, value, fallback) =>
      `${name} · ${Number.isSafeInteger(value) && value >= 0 ? count(value) : `${fallback}%`}`;
    labels.append(
      element("span", "commit-label bots", breakdownLabel("Bots", totals.bot_commits, totals.bot_share)),
      element("span", "commit-label humans", breakdownLabel("Humans", totals.human_commits, 100 - totals.bot_share)),
    );
    breakdown.append(botMeter, labels);
    add("commits", "Total plays",
      eyebrow("Total plays"),
      statTitle(count(totals.commits), totals.commits === 1 ? "commit" : "commits"),
      caption("total", !percent(totals.bot_share) ? ""
        : totals.bot_share >= 50 ? "Well, “you” is doing a lot of work here…"
        : `${totals.bot_share}% came from bots.`),
      percent(totals.bot_share) && breakdown);
  }

  const artists = ranked(report.top_artists, "name", "commits", 3);
  const topArtist = artists[0];
  if (topArtist) {
    const isBot = report.top_artist_is_bot === true || topArtist.bot;
    const suffix = isBot && topArtist.name.match(/\[bot\]$/i)?.[0];
    const name = suffix ? topArtist.name.slice(0, -suffix.length) : topArtist.name;
    const heading = element("h2", titleClass(name), name);
    if (suffix) heading.append(element("span", "bot-suffix", suffix));
    // Share of every commit in the repo, with the one number that deserves a comment.
    const share = positive(totals?.commits) ? Math.round(100 * topArtist.value / totals.commits) : 0;
    let shareLine = null;
    if (share > 0 && share <= 100) {
      shareLine = element("p", "artist-share");
      shareLine.append(element("span", "share-pct", `${share}%`));
      if (share === 69) shareLine.append(element("span", "nice", "(nice)"));
      shareLine.append(element("span", "eyebrow", "of all commits"));
    }
    // When a bot headlines, say where you placed, then how many were in the race.
    const you = label(report.you?.name).toLocaleLowerCase();
    const place = you ? report.top_artists.findIndex((a) => label(a?.name).toLocaleLowerCase() === you) + 1 : 0;
    let placing = null;
    if (isBot && place > 1 && positive(totals?.authors)) {
      placing = element("p", "copy placing");
      const field = element("span", "placing-field", `Out of ${count(totals.authors)}. `);
      field.append(element("span", "trophy", "🏆"));
      placing.append(element("span", "placing-rank", `You came ${ordinal(place)}…`), field);
    }
    add("artist", "Top artist",
      eyebrow("Your top artist"),
      heading,
      element("p", "eyebrow badge", `${countOf(topArtist.value, "commit")}${isBot && !suffix ? " · Bot" : ""}`),
      shareLine,
      // The library's "You came 2nd. Out of 2." is this block; its other lines replace it.
      (/^You came /.test(line("top_artist") || "You came ") && placing) || caption("top_artist", isBot ? "A bot headlined your own repo. You get backstage passes." : ""),
      artists.length > 1 && trackList(artists, "commit", true));
  }

  const genres = ranked(report.top_genres, "name", "commits", 5);
  for (const names of [ai?.genres, library?.genres]) {
    if (!names || typeof names !== "object" || Array.isArray(names)) continue;
    for (const genre of genres) {
      if (Object.hasOwn(names, genre.name)) genre.friendly = aiText(names[genre.name]);
    }
  }
  if (genres.length) {
    add("genres", "Top genres", eyebrow(aiText(library?.lines?.genres) || "By your own commits"),
      element("h2", "", "Top genres"),
      trackList(genres, "commit", true));
  }

  const repeat = ranked(report.on_repeat, "app", "commits", 5);
  if (repeat.length) {
    // Apps you kept fixing that didn't make it to the end of the year get stamped.
    const gone = new Set((Array.isArray(apps?.removed_sample) ? apps.removed_sample : [])
      .map((app) => label(app).toLocaleLowerCase()).filter(Boolean));
    const list = trackList(repeat, "commit");
    let deleted = 0;
    [...list.children].forEach((row, index) => {
      if (!gone.has(repeat[index].name.toLocaleLowerCase())) return;
      deleted += 1;
      row.classList.add("deleted");
      const strike = element("span", "strike");
      strike.setAttribute("aria-hidden", "true");
      row.append(strike, element("span", "stamp", "Deleted"));
    });
    add("repeat", "On repeat", eyebrow("The apps you touched most"), element("h2", "", "On repeat"),
      caption("on_repeat", deleted ? "Fixed it… until there was nothing left to fix." : ""),
      list);
  }

  const deps = ranked(report.top_deps, "name", "updates", 3);
  const bumps = ranked(report.most_bumped, "app", "commits", deps.length ? 2 : 5);
  if (deps.length || bumps.length) {
    const group = (title, items, unit) => {
      const node = element("div", "group");
      node.append(element("h3", "eyebrow", title), trackList(items, unit));
      return node;
    };
    add("bot", "The bot’s most played",
      element("h2", "", "The bot’s most played"),
      caption("bot_favourite"),
      deps.length && group("Dependency updates", deps, "update"),
      bumps.length && group("Apps bots touched most", bumps, "commit"));
  }

  if (apps?.rebuilt === true || positive(apps?.new) || positive(apps?.removed)) {
    const stats = element("dl", "app-grid");
    for (const [title, value] of [
      ["Tried this year", apps.tried],
      [apps.rebuilt ? "New or rebuilt" : "New releases", apps.new],
      ["Skipped tracks", apps.removed],
      [apps.rebuilt ? "Survived the rebuild" : "Kept on rotation", apps.survivors],
    ]) {
      if (!positive(value)) continue;
      const item = element("div");
      item.append(element("dt", "eyebrow", title), element("dd", "", count(value)));
      stats.append(item);
    }
    add("apps", "New releases and skipped tracks", eyebrow("The app lineup"),
      element("h2", "", apps.rebuilt ? "You rebuilt everything" : "New releases & skipped tracks"),
      caption("apps", positive(apps.removed) ? "Rest in /dev/null 🙏" : ""),
      stats.childElementCount > 0 && stats,
      appSamples(apps.new_sample, apps.rebuilt ? "New or rebuilt" : "New"),
      appSamples(apps.removed_sample, "Skipped"));
  }

  const night = report.night_owl;
  if (positive(night?.commits)) {
    const latest = night.latest;
    const when = [label(latest?.time), label(latest?.date)].filter(Boolean).join(" · ");
    const subject = label(latest?.subject);
    // "← late, or early?" points at the time of the commit, so it goes next to it.
    const said = line("night_owl") || "← late, or early?";
    const aside = said.startsWith("←") ? said : "";
    const terminal = element("div", "terminal");
    terminal.append(eyebrow("Latest-night commit"));
    if (when) {
      const stamp = eyebrow(when);
      if (aside && label(latest?.time)) stamp.append(element("span", "aside", aside));
      terminal.append(stamp);
    }
    if (subject) terminal.append(element("p", "", subject));
    add("night", "Night owl", eyebrow("Night owl"),
      statTitle(count(night.commits), night.commits === 1 ? "late-night commit" : "late-night commits"),
      copy(!aside ? said : percent(night.pct) ? `${night.pct}% landed between midnight and 5 AM.` : "Between midnight and 5 AM."),
      (when || subject) && terminal);
  }

  const peakHour = report.peak_hour;
  const peakDay = label(peak?.day);
  const busiest = report.busiest_month;
  const month = label(busiest?.month);
  const hourChart = chart(report.hours, Array.from({ length: 24 }, (_, hour) => time(hour)),
    ["00:00", "06:00", "12:00", "18:00", "23:00"], peakHour);
  const monthChart = chart(report.months, months, ["Jan", "Apr", "Jul", "Oct", "Dec"],
    months.indexOf(month.slice(0, 3)));

  if (peakDay || validHour(peak?.hour) || validHour(peakHour) || month || hourChart || monthChart) {
    const timingGroup = (heading, detail, distribution, chartTitle) => {
      const group = element("div", "timing-detail");
      if (heading) group.append(element("h3", "", heading));
      if (detail) group.append(eyebrow(detail));
      if (distribution) group.append(element("p", "eyebrow chart-title", chartTitle), distribution);
      return group;
    };
    const slot = [peakDay, validHour(peak?.hour) ? time(peak.hour) : ""].filter(Boolean).join(" · ");
    add("peak", "Peak listening", element("h2", "", "Peak listening"),
      caption("peak"),
      (slot || validHour(peakHour) || hourChart) && timingGroup(
        slot || (validHour(peakHour) ? time(peakHour) : ""),
        slot && positive(peak?.commits) ? `${countOf(peak.commits, "commit")} in your busiest slot` : "",
        hourChart, validHour(peakHour) ? `Commits by local hour · Peak ${time(peakHour)}` : "Commits by local hour"),
      (month || monthChart) && timingGroup(
        month ? `${month} was busiest` : "",
        month && positive(busiest?.commits) ? countOf(busiest.commits, "commit") : "",
        monthChart, "Commits by month"));
  }

  // The library's persona, unless nothing stood out and a live one was written for this repo.
  const handmade = library?.persona?.name && !(library.persona.fallback && ai?.persona?.name) ? library.persona : null;
  const persona = handmade || (ai?.persona?.name ? ai.persona : personality);
  const personalityName = totals?.commits === 0 ? "" : aiText(persona?.name);
  if (personalityName) {
    const why = aiText(persona.why);
    const art = element("div", "personality-art");
    art.setAttribute("aria-hidden", "true");
    if (handmade) reserve(art, handmade.art, report);
    art.append((!handmade && renderArt(persona.art))
      || ((handmade?.art === "owl" || /night owl/i.test(personalityName)) && owl())
      || renderArt(fallbackArt(personalityName)));
    add("personality", "Listening personality", art, eyebrow("Your listening personality"),
      element("h2", titleClass(personalityName), personalityName),
      why && copy(why));
  }

  const summary = [
    ["Commits", positive(totals?.commits) && count(totals.commits)],
    ["Bot share", positive(totals?.commits) && percent(totals?.bot_share) && `${totals.bot_share}%`],
    ["Top artist", topArtist?.name],
    ["On repeat", repeat[0]?.name],
    ["Longest streak", positive(you?.longest_streak) && countOf(you.longest_streak, "day")],
    ["Personality", personalityName],
  ].filter(([, value]) => value);
  add("summary", "Your year in review", summaryCard(identity, summary, element, caption("summary")));

  return cards;
}

// The night owl from the Short: two big eyes and a beak. motion.js wakes it up (barely).
function owl() {
  const node = element("div", "owl");
  const eyes = element("div", "owl-eyes");
  for (let i = 0; i < 2; i += 1) {
    const eye = element("span", "owl-eye");
    eye.append(element("span", "owl-pupil"), element("span", "owl-lid"));
    eyes.append(eye);
  }
  node.append(eyes, element("span", "owl-beak"));
  return node;
}

// Swap in persona art that finished generating after the Wrapped started playing.
export function replaceArt(cards, art) {
  const svg = renderArt(art);
  const holder = cards.find((card) => card.theme === "personality")?.node.querySelector(".personality-art");
  if (!svg || !holder) return null;
  holder.replaceChildren(svg);
  return svg;
}
