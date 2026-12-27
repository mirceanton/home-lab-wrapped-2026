import { count, countOf, element, eyebrow, percent, positive, ranked, statTitle, titleClass, trackList } from "./kit.js";

export const intro = {
  theme: "intro",
  name: "Your Homelab Wrapped",
  wipe: ["circle(0% at 50% 50%)", "circle(150% at 50% 50%)"],

  draw({ identity }) {
    const title = element("h2", "", "Your");
    title.append(element("span", "title-year", identity.year), document.createTextNode("Homelab Wrapped"));
    return { title, repo: element("p", "repo-name", identity.repo) };
  },

  play(m, { title, repo }, [a, b, c]) {
    m.shape(a, "pop", 0);
    m.shape(b, "pop", 0.1);
    m.shape(c, "flyRight", 0.3);
    m.rise(m.words(title), 0.05, 0.09, 0.7);
    m.rise(m.lines(repo), 0.7);
    m.drift(a, 0.8, { x: -40, y: 30 }, 2.6);
    m.drift(b, 0.9, { x: 60, y: -40, rotation: 25 }, 3.2);
    m.drift(c, 1.1, { x: -60 }, 2.4);
  },
};

export const commits = {
  theme: "commits",
  name: "Total plays",
  wipe: ["circle(0% at 50% 55%)", "circle(150% at 50% 55%)"],

  draw({ report: { totals }, caption }) {
    if (!positive(totals?.commits)) return null;
    return {
      lead: eyebrow("Total plays"),
      title: statTitle(count(totals.commits), totals.commits === 1 ? "commit" : "commits"),
      caption: caption("total"),
      breakdown: percent(totals.bot_share) && breakdown(totals),
    };
  },

  play(m, { lead, title, caption, breakdown }, [a, b, c]) {
    m.shape(a, "pop", 0);
    m.shape(b, "pop", 0.1);
    m.shape(c, "spin", 0.2);
    const [number, word] = m.words(title);
    m.rise(m.lines(lead), 0.15);
    m.rise(number, 0.2, 0, 0.6);
    m.count(title.querySelector(".stat-number"), 0.2, 1.3);
    m.beat(number.parentElement, 1.5);
    m.rise(word, 0.45);
    m.rise(m.lines(caption), 1.1);
    if (breakdown) m.tl.from(breakdown.querySelector(".share-meter span"), { scaleX: 0, transformOrigin: "0% 50%", duration: 1, ease: "power4.out", clearProps: "transform" }, 1.3);
    m.drift(a, 0.6, { x: 50, y: 40 }, 3);
    m.drift(b, 0.6, { x: -50, y: -30 }, 3.4);
    m.drift(c, 0.9, { rotation: "+=140" }, 4);
  },
};

function breakdown(totals) {
  const node = element("div", "commit-breakdown");
  const meter = element("div", "share-meter");
  meter.setAttribute("aria-hidden", "true");
  const fill = element("span");
  fill.style.width = `${totals.bot_share}%`;
  meter.append(fill);
  const labels = element("div", "commit-labels");
  const named = (name, value, fallback) =>
    `${name} · ${Number.isSafeInteger(value) && value >= 0 ? count(value) : `${fallback}%`}`;
  labels.append(
    element("span", "commit-label bots", named("Bots", totals.bot_commits, totals.bot_share)),
    element("span", "commit-label humans", named("Humans", totals.human_commits, 100 - totals.bot_share)),
  );
  node.append(meter, labels);
  return node;
}

export const artist = {
  theme: "artist",
  name: "Top artist",
  wipe: ["inset(100% 0% 0% 0%)", "inset(0% 0% 0% 0%)"],

  draw({ report, copy, line, caption }) {
    const artists = ranked(report.top_artists, "name", "commits", 3);
    const top = artists[0];
    if (!top) return null;
    const isBot = report.top_artist_is_bot === true || top.bot;
    const suffix = isBot && top.name.match(/\[bot\]$/i)?.[0];
    const name = suffix ? top.name.slice(0, -suffix.length) : top.name;
    const title = element("h2", titleClass(name), name);
    if (suffix) title.append(element("span", "bot-suffix", suffix));
    // Share of every commit in the repo, with the one number that deserves a comment.
    const share = positive(report.totals?.commits) ? Math.round(100 * top.value / report.totals.commits) : 0;
    const placed = copy.kinds.top_artist === "placing";
    return {
      lead: eyebrow("Your top artist"),
      title,
      badge: element("p", "eyebrow badge", `${countOf(top.value, "commit")}${isBot && !suffix ? " · Bot" : ""}`),
      share: share > 0 && share <= 100 && shareLine(share),
      placing: placed && placing(line("top_artist")),
      caption: !placed && caption("top_artist"),
      list: artists.length > 1 && trackList(artists, "commit", true),
    };
  },

  // Tease, then burst: the name lands late and big.
  play(m, { lead, title, badge, share, placing, caption, list }, [ring, b]) {
    m.rise(m.lines(lead), 0.1, 0, 0.7);
    m.shape(ring, "spin", 0.45);
    m.tl.from(ring, { scale: 1.6, duration: 0.6, ease: "power3.out" }, 0.45);
    m.shape(b, "pop", 0.55);
    m.rise(m.words(title), 0.55, 0.12, 0.65);
    m.tl.from(badge, { scale: 0, rotation: -10, duration: 0.75, ease: "back.out(1.6)", clearProps: "transform" }, 0.9);
    m.rise(m.lines(caption), 1.15);
    if (list) {
      m.tl.from(list.children, { xPercent: -110, duration: 0.6, stagger: 0.12, ease: "power4.out", clearProps: "transform" }, 1.3);
      m.tl.from(list.querySelectorAll(".track-bar"), { scaleX: 0, duration: 0.8, stagger: 0.25, ease: "power4.out", clearProps: "transform" }, 1.6);
      list.querySelectorAll(".track-count").forEach((n, i) => m.count(n, 1.3 + i * 0.12, 0.9));
    }
    m.tl.to(title, { rotation: -3, duration: 0.5, yoyo: true, repeat: 1, ease: "sine.inOut", transformOrigin: "0% 100%" }, 2.4);
    // The share counts up; (nice) only shows up once it lands on 69.
    if (share) {
      const [pct, of] = m.lines(share.querySelector(".share-pct"), share.querySelector(".eyebrow"));
      m.rise(pct, 1.0, 0, 0.6);
      m.count(pct, 1.0, 1.0);
      m.rise(of, 1.1);
      const nice = share.querySelector(".nice");
      if (nice) m.tl.from(nice, { scale: 0, rotation: -40, duration: 0.45, ease: "back.out(3)", clearProps: "transform" }, 1.95);
    }
    // "You came 2nd…", a beat, then "Out of 2." and the trophy.
    if (placing) {
      const trophy = placing.querySelector(".trophy");
      m.rise(m.lines(placing.querySelector(".placing-rank")), 2.0, 0, 0.65);
      m.rise(m.phrase(placing.querySelector(".placing-race")), 2.9, 0, 0.65);
      m.tl.from(trophy, { scale: 0, rotation: -30, duration: 0.5, ease: "back.out(3)" }, 3.15);
      m.tl.to(trophy, { rotation: 12, duration: 0.14, yoyo: true, repeat: 3, ease: "sine.inOut" }, 3.6);
    }
    m.drift(ring, 1.2, { x: -30, y: 40, scale: 1.1 }, 3);
    m.drift(b, 1.2, { x: -50, y: -50 }, 3.6);
  },
};

function shareLine(share) {
  const node = element("p", "artist-share");
  node.append(element("span", "share-pct", `${share}%`));
  if (share === 69) node.append(element("span", "nice", "(nice)"));
  node.append(element("span", "eyebrow", "of all commits"));
  return node;
}

// Staged: where you came, then how many were in the race.
function placing(text) {
  const [rank, race = ""] = text.split("\n");
  const node = element("p", "copy placing");
  const field = element("span", "placing-field");
  field.append(element("span", "placing-race", `${race} `), element("span", "trophy", "🏆"));
  node.append(element("span", "placing-rank", rank), field);
  return node;
}
