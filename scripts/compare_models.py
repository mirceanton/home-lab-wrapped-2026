"""Run the caption and persona-art prompts through several models, side by side.

    LLM_BASE_URL=... LLM_API_KEY=... python scripts/compare_models.py \
        --captions qwen3.7-flash --art qwen3.8-flash --art qwen4-35b-a3b \
        --art openai:gpt-6-luna fixtures/*.json > compare.json

Captions run once per repo (the first --captions model); every --art model then draws the same
persona, so only the model differs. A model written as "openai:<name>" goes to OPENAI_BASE_URL
(default https://api.openai.com/v1) with OPENAI_API_KEY. The output JSON holds, per repo and model,
the parsed reply, whether it passed the app's validation, latency and prompt/completion tokens.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time

import httpx

from wrapped import enrich as llm


THINKING_ONLY = set(filter(None, os.environ.get("THINKING_ONLY_MODELS", "glm-5.3").split(",")))


def chat(model: str, system: str, user: str, max_tokens: int, temperature: float) -> dict:
    openai = model.startswith("openai:")
    name = model.removeprefix("openai:")
    base = os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1") if openai else llm.BASE_URL
    key = os.environ.get("OPENAI_API_KEY", "") if openai else llm.API_KEY
    body = {"model": name, "response_format": {"type": "json_object"},
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
    if openai:
        body["max_completion_tokens"] = max_tokens
    else:
        # Some models (GLM on the token plan) only run with thinking on: give them room for the reasoning.
        thinking = name in THINKING_ONLY
        body |= {"max_tokens": max_tokens * 4 if thinking else max_tokens, "temperature": temperature,
                 "enable_thinking": thinking}
    started = time.monotonic()
    try:
        r = httpx.post(f"{base.rstrip('/')}/chat/completions", json=body, timeout=120,
                       headers={"Authorization": f"Bearer {key}"})
        r.raise_for_status()
        data = r.json()
        usage = data.get("usage") or {}
        out = {"seconds": round(time.monotonic() - started, 2),
               "prompt_tokens": usage.get("prompt_tokens"), "completion_tokens": usage.get("completion_tokens")}
        try:
            out["reply"] = json.loads(data["choices"][0]["message"]["content"])
        except (ValueError, KeyError, TypeError) as e:
            out["error"] = f"unparseable reply: {e}"
        return out
    except httpx.HTTPError as e:
        detail = getattr(getattr(e, "response", None), "text", "")[:300]
        return {"seconds": round(time.monotonic() - started, 2), "error": f"{e} {detail}".strip()}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--captions", action="append", required=True)
    ap.add_argument("--art", action="append", default=[])
    ap.add_argument("reports", nargs="+")
    args = ap.parse_args()
    results = []
    for path in args.reports:
        report = json.load(open(path))
        repo = report.get("repo", path)
        print(f"{repo}", file=sys.stderr)
        entry = {"repo": repo, "captions": {}, "art": {}}
        facts = json.dumps(llm._facts(report))
        for model in args.captions:
            out = chat(model, llm.SYSTEM, facts, 900, 0.9)
            reply = out.get("reply") if isinstance(out.get("reply"), dict) else {}
            persona = reply.get("persona") if isinstance(reply.get("persona"), dict) else {}
            out["valid"] = bool(persona.get("name") and persona.get("why") and reply.get("lines"))
            entry["captions"][model] = out
            print(f"  captions {model}: {out.get('seconds')}s valid={out['valid']} {out.get('error', '')}",
                  file=sys.stderr)
        first = entry["captions"][args.captions[0]].get("reply") or {}
        persona = first.get("persona") or {}
        if not persona.get("name"):  # art is drawn for a persona: without one the comparison means nothing
            print("  no persona from the first captions model, skipping art", file=sys.stderr)
            results.append(entry)
            continue
        art_facts = json.dumps({
            "persona": {"name": persona.get("name"), "why": persona.get("why")},
            "top_genres": [(first.get("genres") or {}).get(g.get("name"), g.get("name"))
                           for g in report.get("top_genres", [])[:3]],
            "bot_share_pct": (report.get("totals") or {}).get("bot_share"),
            "night_owl_pct": (report.get("night_owl") or {}).get("pct")})
        for model in args.art:
            out = chat(model, llm.ART_SYSTEM, art_facts, 1200, 0.8)
            if "reply" in out:
                out["art"] = llm.clean_art(out["reply"]) if isinstance(out["reply"], dict) else None
                out["valid"] = out["art"] is not None
            entry["art"][model] = out
            print(f"  art {model}: {out.get('seconds')}s valid={out.get('valid')} {out.get('error', '')}",
                  file=sys.stderr)
        results.append(entry)
    json.dump(results, sys.stdout, indent=2, ensure_ascii=False)


if __name__ == "__main__":
    main()
