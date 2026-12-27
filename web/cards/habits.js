import { count, countOf, element, eyebrow, label, paragraph, percent, positive, statTitle } from "./kit.js";

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const validHour = (value) => Number.isInteger(value) && value >= 0 && value < 24;
const time = (hour) => `${String(hour).padStart(2, "0")}:00`;

export const night = {
  theme: "night",
  name: "Night owl",
  wipe: ["inset(0% 0% 100% 0%)", "inset(0% 0% 0% 0%)"],

  draw({ report: { night_owl: night }, copy, line, caption }) {
    if (!positive(night?.commits)) return null;
    // An aside comments on the time of the commit, so it goes next to it.
    const aside = copy.kinds.night_owl === "aside" ? line("night_owl") : "";
    return {
      lead: eyebrow("Night owl"),
      title: statTitle(count(night.commits), night.commits === 1 ? "late-night commit" : "late-night commits"),
      caption: (!aside && caption("night_owl"))
        || paragraph(percent(night.pct) ? `${night.pct}% landed between midnight and 5 AM.` : "Between midnight and 5 AM."),
      terminal: terminal(night.latest, aside),
    };
  },

  // The moon comes up, the last commit types itself out.
  play(m, { lead, title, caption, terminal }, [moon, hill, star]) {
    if (moon) {
      m.tl.from(moon, { y: 320, rotation: "-=40", duration: 1, ease: "power4.out" }, 0);
      m.drift(moon, 1, { y: 14, rotation: "+=12" }, 3);
    }
    if (hill) m.tl.from(hill, { y: 300, duration: 0.8, ease: "power3.out" }, 0.1);
    if (star) {
      m.tl.from(star, { scale: 0, duration: 0.4, ease: "back.out(3)" }, 0.3);
      m.tl.to(star, { opacity: 0.25, duration: 0.5, yoyo: true, repeat: -1, ease: "sine.inOut" }, 0.9);
    }
    const [number, word] = m.words(title);
    m.rise(m.lines(lead), 0.1);
    m.rise(number, 0.15, 0, 0.6);
    m.count(title.querySelector(".stat-number"), 0.15, 0.9);
    m.rise(word, 0.4);
    m.rise(m.lines(caption), 0.7);
    if (!terminal) return;
    m.tl.from(terminal, { y: 80, opacity: 0, duration: 0.5, ease: "power4.out", clearProps: "transform,opacity" }, 1.05);
    const subject = terminal.querySelector(".commit-subject");
    if (!subject) return;
    const text = subject.textContent;
    const caret = element("span", "caret");
    caret.setAttribute("aria-hidden", "true");
    const typed = document.createTextNode("");
    const state = { n: 0 };
    const typing = Math.min(1.6, text.length * 0.025);
    subject.replaceChildren(typed, caret);
    m.tl.to(state, {
      n: text.length, duration: typing, ease: "none",
      onUpdate: () => { typed.data = text.slice(0, Math.round(state.n)); },
    }, 1.35);
    m.tl.to(caret, { opacity: 0, duration: 0.01, yoyo: true, repeat: -1, repeatDelay: 0.4 }, 1.35);
    const aside = terminal.querySelector(".aside");
    if (aside) m.tl.from(aside, { scale: 0, rotation: -20, duration: 0.4, ease: "back.out(3)", clearProps: "transform" }, 1.45 + typing);
    m.restores.push(() => { subject.textContent = text; });
  },
};

function terminal(latest, aside) {
  const when = [label(latest?.time), label(latest?.date)].filter(Boolean).join(" · ");
  const subject = label(latest?.subject);
  if (!when && !subject) return null;
  const node = element("div", "terminal");
  node.append(eyebrow("Latest-night commit"));
  if (when) {
    const stamp = eyebrow(when);
    if (aside && label(latest.time)) stamp.append(element("span", "aside", aside));
    node.append(stamp);
  }
  if (subject) node.append(element("p", "commit-subject", subject));
  return node;
}

export const peak = {
  theme: "peak",
  name: "Peak listening",
  wipe: ["circle(0% at 18% 90%)", "circle(170% at 18% 90%)"],

  draw({ report, caption }) {
    const { peak, peak_hour: peakHour, busiest_month: busiest } = report;
    const day = label(peak?.day);
    const month = label(busiest?.month);
    const hourChart = chart(report.hours, Array.from({ length: 24 }, (_, hour) => time(hour)),
      ["00:00", "06:00", "12:00", "18:00", "23:00"], peakHour);
    const monthChart = chart(report.months, months, ["Jan", "Apr", "Jul", "Oct", "Dec"],
      months.indexOf(month.slice(0, 3)));
    const slot = [day, validHour(peak?.hour) ? time(peak.hour) : ""].filter(Boolean).join(" · ");
    const parts = {
      title: element("h2", "", "Peak listening"),
      caption: caption("peak"),
      hours: (slot || validHour(peakHour) || hourChart) && timing(
        slot || (validHour(peakHour) ? time(peakHour) : ""),
        slot && positive(peak?.commits) ? `${countOf(peak.commits, "commit")} in your busiest slot` : "",
        hourChart, validHour(peakHour) ? `Commits by local hour · Peak ${time(peakHour)}` : "Commits by local hour"),
      months: (month || monthChart) && timing(
        month ? `${month} was busiest` : "",
        month && positive(busiest?.commits) ? countOf(busiest.commits, "commit") : "",
        monthChart, "Commits by month"),
    };
    return parts.hours || parts.months ? parts : null;
  },

  // Bars build like a level meter, then the peak hour pulses.
  play(m, { title, caption, hours, months }, [a, b, c]) {
    m.shape(a, "pop", 0);
    m.shape(b, "pop", 0.1);
    m.shape(c, "flyRight", 0.2);
    m.rise(m.words(title), 0.05, 0.1, 0.65);
    m.rise(m.lines(caption), 0.45);
    [hours, months].filter(Boolean).forEach((group, i) => {
      const at = 0.6 + i * 0.45;
      m.rise(m.lines(...group.querySelectorAll(":scope > :is(h3, .eyebrow)")), at, 0.08);
      const bars = group.querySelectorAll(".chart-bars span");
      if (bars.length) m.tl.from(bars, { scaleY: 0, duration: 0.25, stagger: 0.025, ease: "back.out(2)", transformOrigin: "50% 100%", clearProps: "transform" }, at + 0.2);
      const peakBar = group.querySelector(".chart-bars .highlight");
      if (peakBar) m.tl.to(peakBar, { scaleY: 1.18, duration: 0.15, yoyo: true, repeat: 1, ease: "power2.out", transformOrigin: "50% 100%" }, at + 0.25 + bars.length * 0.025);
    });
    m.drift(a, 0.8, { x: -60, y: 50 }, 3.5);
    m.drift(b, 0.9, { x: 80, rotation: 30 }, 3.4);
    m.drift(c, 1, { x: -120 }, 3.2);
  },
};

function timing(heading, detail, distribution, chartTitle) {
  const group = element("div", "timing-detail");
  if (heading) group.append(element("h3", "", heading));
  if (detail) group.append(eyebrow(detail));
  if (distribution) group.append(element("p", "eyebrow chart-title", chartTitle), distribution);
  return group;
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
