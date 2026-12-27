"""What a render job makes from the player's pictures (player.py): a link preview, or the video."""
from __future__ import annotations

import asyncio
import base64
import html
import shutil
import tempfile
from pathlib import Path

from . import media
from . import metrics as m
from . import settings as s
from .player import Player

FPS = 30
END_HOLD = 3  # seconds the last card holds before the video ends
VIDEO_SIZE = (1080, 1920)


class Renderer:
    def __init__(self, player: Player | None = None):
        self.player = player or Player()

    async def start(self) -> None:
        await self.player.start()

    async def stop(self) -> None:
        await self.player.stop()

    async def og(self, repo: str, year: int, card: int, report: dict) -> bytes:
        """The 1200x630 link preview for one card: the card as people see it, next to a title, in the
        card's own colours. IndexError when there is no such card."""
        story, colors = await self.player.picture(repo, year, report, card)
        art = base64.b64encode(story).decode()
        font = lambda family, weight, file: (  # noqa: E731
            f'@font-face {{ font-family: "{family}"; font-weight: {weight}; src: url("assets/fonts/{file}"); }}')
        page = f"""<!doctype html><meta charset="utf-8"><style>
          {font("Inter Display", 900, "InterDisplay-Black.otf")}
          {font("JetBrains Mono", 700, "JetBrainsMono-Bold.ttf")}
          body {{ margin: 0; width: 1200px; height: 630px; box-sizing: border-box; overflow: hidden;
                 display: flex; align-items: center; gap: 72px; padding: 0 88px;
                 background: #17092b; color: #fffafc; --accent: #d4ff3a; font-family: "Inter Display", system-ui, sans-serif; }}
          img {{ height: 510px; border-radius: 26px; box-shadow: 0 18px 60px #0008; }}
          p {{ margin: 0; }}
          .eyebrow {{ font: 700 28px "JetBrains Mono", monospace; color: var(--accent); letter-spacing: .04em; }}
          h1 {{ margin: 18px 0 30px; font: 900 96px/.92 "Inter Display", system-ui, sans-serif; letter-spacing: -.045em; }}
          .repo {{ font: 700 34px "JetBrains Mono", monospace; overflow-wrap: anywhere; }}
          .tag {{ margin-top: 40px; font: 700 28px "JetBrains Mono", monospace; color: var(--accent); }}
        </style>
        <img src="data:image/png;base64,{art}" alt="">
        <div><p class="eyebrow">HOMELAB WRAPPED</p><h1>{html.escape(str(year))}</h1>
        <p class="repo">{html.escape(repo)}</p><p class="tag">Make yours · tag @mirceanton</p></div>"""
        return await self.player.sheet(page, colors, media.OG_SIZE)

    async def video(self, repo: str, year: int, report: dict, out: Path) -> None:
        """The whole story as an MP4. Nothing waits on real time, so it takes as long as the CPU needs, and
        more parts (RENDER_VIDEO_WORKERS) render in parallel."""
        tmp = Path(tempfile.mkdtemp(prefix="video-", dir=out.parent))
        try:
            paths = [tmp / f"part-{i}.mp4" for i in range(max(1, s.RENDER_VIDEO_WORKERS))]
            async with self.player.story(repo, year, report, fps=FPS, hold=END_HOLD, parts=len(paths)) as parts:
                counts = await asyncio.gather(*(encode(frames, path) for frames, path in zip(parts, paths)))
            m.RENDER_FRAMES.inc(sum(counts))
            if len(paths) == 1:
                paths[0].replace(out)
            else:  # same encoder settings and a keyframe at each start, so the parts join without re-encoding
                listing = tmp / "parts.txt"
                listing.write_text("".join(f"file '{path.name}'\n" for path in paths))
                await run_ffmpeg("-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy",
                                 "-movflags", "+faststart", str(out))
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


async def encode(frames, path: Path) -> int:
    """JPEG frames into an H.264 file. Returns how many there were."""
    ffmpeg = await asyncio.create_subprocess_exec(
        "ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", str(FPS),
        "-c:v", "mjpeg", "-i", "-", "-vf", f"scale={VIDEO_SIZE[0]}:{VIDEO_SIZE[1]}:flags=lanczos:out_range=tv,format=yuv420p",
        "-color_range", "tv",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart", "-an", str(path),
        stdin=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    try:
        count = 0
        async for frame in frames:
            ffmpeg.stdin.write(frame)
            await ffmpeg.stdin.drain()
            count += 1
        ffmpeg.stdin.close()
        _, err = await ffmpeg.communicate()
    except BaseException:
        ffmpeg.kill()
        await ffmpeg.wait()
        raise
    if ffmpeg.returncode:
        raise RuntimeError(f"ffmpeg failed: {err.decode(errors='replace')[:300]}")
    return count


async def run_ffmpeg(*args: str) -> None:
    proc = await asyncio.create_subprocess_exec("ffmpeg", "-nostdin", "-loglevel", "error", "-y", *args,
                                                stderr=asyncio.subprocess.PIPE)
    _, err = await proc.communicate()
    if proc.returncode:
        raise RuntimeError(f"ffmpeg failed: {err.decode(errors='replace')[:300]}")
