import { element } from "./cards/kit.js";

const WIDTH = 1080;
const HEIGHT = 1350;
const INK = "#160327";
const LIME = "#d4ff3a";
const TAGLINE = "Share your Wrapped and tag @mirceanton";

function paintSummary(canvas, { repo, year }, stats) {
  const ctx = canvas.getContext("2d");
  const background = ctx.createLinearGradient(64, 0, 930, HEIGHT);
  background.addColorStop(0, "#ff3b8f");
  background.addColorStop(.59, "#ff674d");
  background.addColorStop(1, "#ffa435");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.textBaseline = "alphabetic";

  const display = (size) => { ctx.font = `900 ${size}px "Inter Display", system-ui, sans-serif`; };
  const mono = (size) => { ctx.font = `700 ${size}px "JetBrains Mono", monospace`; };
  const circle = (x, y, radius, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  const fit = (text, width) => {
    if (ctx.measureText(text).width <= width) return text;
    const letters = Array.from(text);
    let low = 0;
    let high = letters.length;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      const candidate = `${letters.slice(0, middle).join("")}…`;
      if (ctx.measureText(candidate).width <= width) low = middle;
      else high = middle - 1;
    }
    return `${letters.slice(0, low).join("")}…`;
  };

  circle(1016, 94, 210, LIME);
  circle(1016, 94, 142, INK);
  for (const radius of [108, 91, 73]) {
    ctx.strokeStyle = "#b88bd76e";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(1016, 94, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  circle(1016, 94, 38, "#ff3b8f");
  circle(1016, 94, 10, INK);

  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.roundRect(68, 68, 172, 64, 14);
  ctx.fill();
  ctx.fillStyle = LIME;
  mono(41);
  ctx.fillText(year, 103, 114);

  ctx.fillStyle = INK;
  display(124);
  ctx.fillText("Homelab", 65, 265);
  ctx.fillText("Wrapped.", 65, 374);
  mono(43);
  ctx.fillText(fit(repo, 940), 71, 453);

  ctx.fillRect(70, 503, 940, 5);
  stats.forEach(([key, value], index) => {
    const x = 70 + (index % 2) * 484;
    const y = 602 + Math.floor(index / 2) * 170;
    mono(44);
    ctx.fillText(key.toUpperCase(), x, y);
    display(64);
    const size = Math.floor(64 * 450 / ctx.measureText(value).width);
    display(Math.min(64, Math.max(43, size)));
    ctx.fillText(fit(value, 450), x, y + 71);
  });

  if (!stats.length) {
    display(66);
    ctx.fillText("Your year in review", 70, 655);
  }

  ctx.fillStyle = INK;
  ctx.fillRect(0, 1150, WIDTH, 200);
  ctx.fillStyle = LIME;
  mono(45);
  ctx.fillText("Share your Wrapped", 70, 1237);
  ctx.fillStyle = "#fffafc";
  ctx.fillText("and tag @mirceanton", 70, 1294);
}

export function summaryCard(identity, stats, caption) {
  const wrapper = element("div", "summary-content");
  const heading = element("h2", "sr-only", `${identity.repo} · ${identity.year} Homelab Wrapped`);
  const details = element("dl", "sr-only");
  for (const [key, value] of stats) {
    details.append(element("dt", "", key), element("dd", "", value));
  }
  const canvas = element("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  canvas.setAttribute("aria-hidden", "true");

  const draw = () => paintSummary(canvas, identity, stats);
  draw();
  const fontsReady = Promise.allSettled([
    document.fonts.load('900 124px "Inter Display"'),
    document.fonts.load('700 41px "JetBrains Mono"'),
  ]).then(draw);

  const actions = element("div", "summary-actions");
  const download = element("button", "primary", "Download image");
  const video = element("button", "secondary", "Download video");
  video.hidden = Boolean(identity.demo);
  const message = element("p", "summary-status");
  message.setAttribute("role", "status");
  actions.append(download, video);
  wrapper.append(heading, details, canvas, element("p", "sr-only", TAGLINE));
  if (caption) wrapper.append(caption);
  wrapper.append(actions, message);

  download.addEventListener("click", async () => {
    message.textContent = "";
    download.disabled = true;
    try {
      await fontsReady;
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("PNG export failed");
      const url = URL.createObjectURL(blob);
      const link = element("a");
      link.href = url;
      link.download = `${identity.repo.replace("/", "-")}-${identity.year}-wrapped.png`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      message.textContent = "Couldn’t download the image. Try again.";
    } finally {
      download.disabled = false;
    }
  });

  // The video is rendered by the server (it usually started a few cards ago) and stored in the media
  // bucket. Poll until it exists, then hand the download to the browser: the file is served as an
  // attachment, so navigating to it downloads it instead of leaving the page.
  video.addEventListener("click", async () => {
    video.disabled = true;
    message.textContent = "Preparing your video. This takes about a minute…";
    const path = identity.repo.split("/").map(encodeURIComponent).join("/");
    const url = `/s/${path}/${identity.year}/wrapped.mp4`;
    try {
      for (let attempt = 0; attempt < 60; attempt++) {
        const response = await fetch(url, { redirect: "manual", cache: "no-store" });
        if (response.type === "opaqueredirect" || response.status === 302) {
          window.location.assign(url);
          message.textContent = "";
          return;
        }
        if (response.status === 429) throw new Error("Easy there. Try again in an hour.");
        if (response.status !== 202) throw new Error("Couldn’t make the video. Try again in a moment.");
        await new Promise((resolve) => setTimeout(resolve, 4_000));
      }
      throw new Error("The video is taking longer than usual. Try again in a minute.");
    } catch (error) {
      message.textContent = error.message || "Couldn’t make the video. Try again in a moment.";
    } finally {
      video.disabled = false;
    }
  });

  return wrapper;
}
