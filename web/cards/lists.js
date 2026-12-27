import { aiText, count, element, eyebrow, label, positive, ranked, trackList } from "./kit.js";

export const genres = {
  theme: "genres",
  name: "Top genres",
  wipe: ["circle(0% at 88% 8%)", "circle(170% at 88% 8%)"],

  draw({ report, copy, line }) {
    const top = ranked(report.top_genres, "name", "commits", 5);
    if (!top.length) return null;
    for (const genre of top) {
      if (Object.hasOwn(copy.genres ?? {}, genre.name)) genre.friendly = aiText(copy.genres[genre.name]);
    }
    return { lead: eyebrow(line("genres")), title: element("h2", "", "Top genres"), list: trackList(top, "commit", true) };
  },

  // Each genre is its own beat: name rises, then its bar shoots across.
  play(m, { lead, title, list }, [a, b, c]) {
    m.shape(a, "pop", 0);
    m.shape(b, "pop", 0.1);
    m.shape(c, "pop", 0.2);
    m.rise(m.lines(lead), 0.1);
    m.rise(m.words(title), 0.15, 0.08);
    [...list.children].forEach((row, i) => {
      const at = 0.55 + i * 0.16;
      m.rise(m.lines(...row.querySelectorAll(":scope > :not(.track-bar)")), at, 0.04);
      m.tl.from(row.querySelector(".track-bar"), { scaleX: 0, duration: 0.8, ease: "power4.out", clearProps: "transform" }, at + 0.1);
    });
    m.drift(a, 0.8, { x: -60, y: 70 }, 3.4);
    m.drift(b, 0.9, { x: 70, rotation: 30 }, 3.3);
    m.drift(c, 0.9, { x: -50, y: -40 }, 3);
  },
};

export const repeat = {
  theme: "repeat",
  name: "On repeat",
  wipe: ["polygon(0% 0%, 0% 0%, 0% 0%, 0% 0%)", "polygon(0% 0%, 220% 0%, 0% 220%, 0% 0%)"],

  draw({ report, caption }) {
    const top = ranked(report.on_repeat, "app", "commits", 5);
    if (!top.length) return null;
    // Apps you kept fixing that didn't make it to the end of the year get stamped.
    const removed = report.apps?.removed_sample;
    const gone = new Set((Array.isArray(removed) ? removed : []).map((app) => label(app).toLocaleLowerCase()).filter(Boolean));
    const list = trackList(top, "commit");
    [...list.children].forEach((row, index) => {
      if (!gone.has(top[index].name.toLocaleLowerCase())) return;
      row.classList.add("deleted");
      const strike = element("span", "strike");
      strike.setAttribute("aria-hidden", "true");
      row.append(strike, element("span", "stamp", "Deleted"));
    });
    return { lead: eyebrow("The apps you touched most"), title: element("h2", "", "On repeat"), caption: caption("on_repeat"), list };
  },

  // Rows slam in from the left; the number one gets a beat.
  play(m, { lead, title, caption, list }, [a, b, c]) {
    m.shape(a, "pop", 0);
    m.shape(b, "spin", 0.15);
    m.shape(c, "flyLeft", 0.2);
    m.rise(m.words(title), 0.1, 0.08);
    m.rise(m.lines(lead), 0.05);
    m.tl.from(list.children, { xPercent: -130, duration: 0.6, stagger: 0.1, ease: "power4.out", clearProps: "transform" }, 0.35);
    list.querySelectorAll(".track-count").forEach((n, i) => m.count(n, 0.4 + i * 0.1, 0.8));
    m.beat(list.firstChild, 1.25, 1.05, "50% 50%");
    // Apps you fixed until you deleted them: glitch, strike, stamp, and the list takes the hit.
    const gone = list.querySelectorAll(".deleted");
    gone.forEach((row, i) => {
      const at = 1.6 + i * 0.75;
      m.tl.to(row, { keyframes: [{ x: -8, y: 3 }, { x: 7, y: -2 }, { x: -5, y: 2 }, { x: 4, y: -3 }, { x: 0, y: 0 }].map((k) => ({ ...k, duration: 0.05, ease: "none" })) }, at);
      m.tl.from(row.querySelector(".strike"), { scaleX: 0, duration: 0.24, ease: "power4.inOut", clearProps: "transform" }, at + 0.25);
      m.tl.from(row.querySelector(".stamp"), { scale: 3.4, opacity: 0, rotation: -26, duration: 0.24, ease: "power4.in", clearProps: "transform,opacity" }, at + 0.45);
      m.tl.to(list, { keyframes: [-10, 9, -6, 4, 0].map((x) => ({ x, duration: 0.04, ease: "none" })) }, at + 0.69);
      m.tl.from(row.querySelectorAll(":scope > :is(.track-rank, .track-name, .track-count)"), { opacity: 1, duration: 0.4, ease: "power2.out", clearProps: "opacity" }, at + 0.7);
    });
    m.rise(m.lines(caption), gone.length ? 1.9 + gone.length * 0.75 : 1.1);
    m.drift(a, 0.9, { x: 70, y: 60 }, 3.6);
    m.drift(b, 1, { rotation: "+=70", x: -40 }, 3.8);
    m.drift(c, 1.1, { x: 140 }, 3.2);
  },
};

export const bot = {
  theme: "bot",
  name: "The bot’s most played",
  wipe: ["inset(0% 0% 0% 100%)", "inset(0% 0% 0% 0%)"],

  draw({ report, caption }) {
    const deps = ranked(report.top_deps, "name", "updates", 3);
    const bumps = ranked(report.most_bumped, "app", "commits", deps.length ? 2 : 5);
    if (!deps.length && !bumps.length) return null;
    const group = (title, items, unit) => {
      const node = element("div", "group");
      node.append(element("h3", "eyebrow", title), trackList(items, unit));
      return node;
    };
    return {
      title: element("h2", "", "The bot’s most played"),
      caption: caption("bot_favourite"),
      deps: deps.length && group("Dependency updates", deps, "update"),
      bumps: bumps.length && group("Apps bots touched most", bumps, "commit"),
    };
  },

  // The bot's card spins like a record and its tracks come in from the right.
  play(m, { title, caption, deps, bumps }, [a, disc, c]) {
    if (disc) {
      m.tl.from(disc, { x: 500, rotation: "-=120", duration: 0.9, ease: "power4.out" }, 0);
      m.tl.to(disc, { rotation: "+=360", duration: 4, ease: "none", repeat: -1 }, 0.9);
    }
    m.shape(a, "pop", 0.05);
    m.shape(c, "spin", 0.2);
    m.rise(m.words(title), 0.1, 0.08);
    m.rise(m.lines(caption), 0.55);
    [deps, bumps].filter(Boolean).forEach((group, i) => {
      const at = 0.75 + i * 0.35;
      m.rise(m.lines(group.querySelector("h3")), at);
      m.tl.from(group.querySelectorAll("li"), { xPercent: 120, duration: 0.55, stagger: 0.08, ease: "power4.out", clearProps: "transform" }, at + 0.1);
      group.querySelectorAll(".track-count").forEach((n, j) => m.count(n, at + 0.1 + j * 0.08, 0.8));
    });
    m.drift(a, 1, { x: 60, y: 50 }, 2.9);
    m.drift(c, 1, { rotation: "-=60", y: 40 }, 2.8);
  },
};

export const apps = {
  theme: "apps",
  name: "New releases and skipped tracks",
  wipe: ["inset(50% 0% 50% 0%)", "inset(0% 0% 0% 0%)"],

  draw({ report: { apps }, caption }) {
    if (!(apps?.rebuilt === true || positive(apps?.new) || positive(apps?.removed))) return null;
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
    return {
      lead: eyebrow("The app lineup"),
      title: element("h2", "", apps.rebuilt ? "You rebuilt everything" : "New releases & skipped tracks"),
      caption: caption("apps"),
      stats: stats.childElementCount > 0 && stats,
      added: samples(apps.new_sample, apps.rebuilt ? "New or rebuilt" : "New"),
      skipped: samples(apps.removed_sample, "Skipped", "skipped-names"),
    };
  },

  // Stats land, then the skipped apps get struck out and the card shudders.
  play(m, { lead, title, caption, stats, added, skipped }, [a, b]) {
    m.shape(a, "pop", 0);
    m.shape(b, "pop", 0.1);
    m.rise(m.lines(lead), 0.05);
    m.rise(m.words(title), 0.1, 0.1, 0.6);
    if (stats) {
      m.tl.from(stats.children, { y: 120, opacity: 0, duration: 0.55, stagger: 0.12, ease: "power4.out", clearProps: "transform,opacity" }, 0.5);
      stats.querySelectorAll("dd").forEach((n, i) => m.count(n, 0.55 + i * 0.12, 1));
    }
    m.rise(m.lines(caption, added, skipped), 0.9, 0.12);
    if (skipped) {
      m.tl.to(skipped, { opacity: 0.55, duration: 0.3 }, 1.95);
      m.tl.fromTo(m.card, { x: 0 }, { x: 10, duration: 0.05, yoyo: true, repeat: 3, ease: "none", clearProps: "transform" }, 2);
    }
    m.drift(a, 1, { x: -50, y: -40, rotation: 20 }, 3.2);
    m.drift(b, 1, { x: 60 }, 3.4);
  },
};

function samples(items, title, className = "") {
  if (!Array.isArray(items)) return null;
  const names = items.map(label).filter(Boolean).slice(0, 3);
  if (!names.length) return null;
  const node = element("p", "samples");
  node.append(element("strong", "", title), document.createTextNode(" · "), element("span", className, names.join(", ")));
  return node;
}
