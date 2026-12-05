# syntax=docker/dockerfile:1
FROM python:3.13-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app
COPY pyproject.toml ./
COPY src ./src
RUN useradd --uid 65532 --no-create-home --shell /usr/sbin/nologin wrapped

FROM base AS api
RUN pip install ".[api]"
USER 65532
EXPOSE 8000
CMD ["python", "-m", "wrapped.api"]

FROM base AS worker
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/* && pip install ".[worker]"
ENV SCRATCH_DIR=/scratch
RUN mkdir /scratch && chown 65532 /scratch
USER 65532
CMD ["python", "-m", "wrapped.worker"]

# Headless Chromium + ffmpeg: renders link previews and the video from the render queue, uploads them to R2.
FROM base AS renderer
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
    && pip install ".[renderer]" && playwright install --with-deps chromium \
    && rm -rf /var/lib/apt/lists/*
USER 65532
CMD ["python", "-m", "wrapped.renderer"]
