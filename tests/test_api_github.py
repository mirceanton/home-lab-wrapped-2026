import asyncio

import httpx

from wrapped.api import github_meta


def test_falls_back_to_anonymous_on_401(monkeypatch):
    seen = []

    def handler(req: httpx.Request):
        auth = req.headers.get("authorization", "<none>")
        seen.append(auth)
        if auth != "<none>":
            return httpx.Response(401, json={"message": "Bad credentials"})
        return httpx.Response(200, json={"full_name": "a/b", "private": False, "visibility": "public", "size": 1})

    async def run():
        async with httpx.AsyncClient(base_url="https://api.github.com", transport=httpx.MockTransport(handler),
                                     headers={"Authorization": "Bearer stale"}) as gh:
            return await github_meta(gh, "a/b")

    meta = asyncio.run(run())
    assert meta["full_name"] == "a/b"
    assert seen == ["Bearer stale", "<none>"]
