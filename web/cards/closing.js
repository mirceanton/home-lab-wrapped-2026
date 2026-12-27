import { fallbackArt, renderArt } from "../art.js";
import { reserve } from "../personas.js";
import { summaryCard } from "../summary.js";
import { aiText, count, countOf, element, eyebrow, paragraph, percent, positive, ranked, titleClass } from "./kit.js";

const personaName = ({ report, copy }) => (report.totals?.commits === 0 ? "" : aiText(copy.persona?.name));

export const personality = {
  theme: "personality",
  name: "Listening personality",
  wipe: ["polygon(100% 0%, 100% 0%, 100% 0%, 100% 0%)", "polygon(100% 0%, -120% 0%, 100% 220%, 100% 0%)"],

  draw(story) {
    const name = personaName(story);
    if (!name) return null;
    const { report, copy: { persona } } = story;
    const why = aiText(persona.why);
    const art = element("div", "personality-art");
    art.setAttribute("aria-hidden", "true");
    reserve(art, persona.art, report);
    art.append((persona.live && renderArt(report.ai?.persona?.art)) // can arrive later, see replaceArt()
      || (persona.art === "owl" && owl())
      || renderArt(fallbackArt(name)));
    return { art, lead: eyebrow("Your listening personality"), title: element("h2", titleClass(name), name), why: why && paragraph(why) };
  },

  // The persona's emblem drops/pops/spins in, then its parts keep moving.
  play(m, { art, lead, title, why }, [a, b, c]) {
    if (art.querySelector(".owl")) return lightsOut(m, { art, lead, title, why }, [a, b, c]);
    const scene = art.querySelector(".persona-scene"); // plays on its own timeline, see personas.js
    m.shape(a, "pop", 0);
    m.shape(b, "pop", 0.1);
    m.shape(c, "flyRight", 0.1);
    m.emblem(art.querySelector(".persona-art"), 0);
    m.rise(m.lines(lead), scene ? 0.4 : 0.15);
    m.rise(m.words(title), scene ? 0.5 : 0.2, 0.1, 0.7);
    m.rise(m.lines(why), scene ? 0.9 : 0.8);
    if (scene) return; // enough going on
    m.drift(a, 0.6, { x: 60, y: -40 }, 2.6);
    m.drift(b, 0.6, { x: -50, y: -40 }, 2.6);
    m.drift(c, 0.9, { x: -90 }, 2.3);
  },
};

// The night owl from the Short: two big eyes and a beak.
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

// Lights out: two eyes open in the dark and blink, the lights come up, and then the owl gets groggy.
function lightsOut(m, { art, lead, title, why }, [a, b, c]) {
  const { tl, player } = m;
  const eyes = art.querySelectorAll(".owl-eye");
  const lids = art.querySelectorAll(".owl-lid");
  const pupils = art.querySelectorAll(".owl-pupil");
  const scene = player.querySelector(".scene");
  if (scene) {
    const lights = element("div", "lights-out");
    lights.setAttribute("aria-hidden", "true");
    scene.before(lights);
    m.restores.push(() => lights.remove());
    tl.fromTo(lights, { opacity: 1 }, { opacity: 0, duration: 0.5, ease: "power2.inOut" }, 1.0);
  }
  const size = eyes[0]?.offsetWidth || 200;
  const glow = (spread, blur, alpha) => `0px 0px ${Math.round(size * blur)}px ${Math.round(size * spread)}px rgba(212,255,58,${alpha})`;
  tl.fromTo(eyes, { scaleY: 0.05, scaleX: 0.7, opacity: 0 }, { scaleY: 0.05, scaleX: 1, opacity: 1, duration: 0.25, ease: "power2.out" }, 0.15);
  tl.to(eyes, { scaleY: 1, duration: 0.45, ease: "back.out(2.4)", stagger: 0.05 }, 0.4);
  tl.fromTo(eyes, { boxShadow: glow(0, 0, 0) }, { boxShadow: glow(0.09, 0.33, 0.55), duration: 0.5, ease: "power2.out" }, 0.45);
  tl.fromTo(pupils, { scale: 0.6, xPercent: 0, yPercent: 0 }, { scale: 1.15, duration: 0.5, ease: "power3.out" }, 0.5);
  tl.fromTo(lids, { scaleY: 0 }, { scaleY: 1, duration: 0.09, yoyo: true, repeat: 1, ease: "power2.in" }, 0.85);
  tl.to(eyes, { boxShadow: glow(0, 0.16, 0.25), duration: 0.6 }, 1.05);
  tl.from(art.querySelector(".owl-beak"), { scale: 0, duration: 0.4, ease: "back.out(3)" }, 1.1);
  m.shape(a, "pop", 1.0);
  m.shape(b, "pop", 1.05);
  m.shape(c, "flyRight", 1.05);
  m.rise(m.lines(lead), 1.1);
  m.rise(m.words(title), 1.15, 0.1, 0.7);
  m.rise(m.lines(why), 1.6);
  // Groggy: the lids sag, the eyes wander down, one slow heavy blink, then they droop further.
  tl.to(lids, { scaleY: 0.4, duration: 0.7, ease: "sine.inOut" }, 1.9);
  tl.to(pupils, { scale: 1, xPercent: 6, yPercent: 22, duration: 0.8, ease: "sine.inOut" }, 1.9);
  tl.to(lids, { keyframes: [{ scaleY: 1, duration: 0.32, ease: "sine.in" }, { scaleY: 1, duration: 0.18 }, { scaleY: 0.48, duration: 0.5, ease: "sine.out" }] }, 2.75);
  tl.to(lids, { scaleY: 0.62, duration: 0.9, ease: "sine.inOut" }, 3.9);
  tl.to(pupils, { xPercent: -3, yPercent: 30, duration: 0.9, ease: "sine.inOut" }, 3.9);
  m.drift(a, 1.6, { x: 60, y: -40 }, 2.6);
  m.drift(b, 1.6, { x: -50, y: -40 }, 2.6);
  m.drift(c, 1.9, { x: -90 }, 2.3);
}

export const summary = {
  theme: "summary",
  name: "Your year in review",
  wipe: ["inset(100% 0% 0% 0%)", "inset(0% 0% 0% 0%)"],

  draw(story) {
    const { totals, you, top_artists: artists, on_repeat: repeat } = story.report;
    const facts = [
      ["Commits", positive(totals?.commits) && count(totals.commits)],
      ["Bot share", positive(totals?.commits) && percent(totals?.bot_share) && `${totals.bot_share}%`],
      ["Top artist", ranked(artists, "name", "commits", 1)[0]?.name],
      ["On repeat", ranked(repeat, "app", "commits", 1)[0]?.name],
      ["Longest streak", positive(you?.longest_streak) && countOf(you.longest_streak, "day")],
      ["Personality", personaName(story)],
    ].filter(([, value]) => value);
    return { content: summaryCard(story.identity, facts, story.caption("summary")) };
  },

  // The share card rises into place.
  play(m, { content }) {
    m.tl.from(content.querySelector("canvas"), { y: 260, scale: 0.9, rotation: -3, duration: 0.8, ease: "power4.out", clearProps: "transform" }, 0);
    m.rise(m.lines(content.querySelector(".copy")), 0.5);
    m.tl.from(content.querySelectorAll(".summary-actions > *"), { y: 50, opacity: 0, duration: 0.5, stagger: 0.12, ease: "power3.out", clearProps: "transform,opacity" }, 0.6);
  },
};
