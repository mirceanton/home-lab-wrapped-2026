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


def test_follows_rename_redirect():
    def handler(req: httpx.Request):
        if req.url.path == "/repos/old/name":
            return httpx.Response(301, headers={"Location": "https://api.github.com/repositories/42"})
        assert req.url.path == "/repositories/42"
        return httpx.Response(200, json={"full_name": "Owner/New-Name", "private": False, "size": 1})

    async def run():
        async with httpx.AsyncClient(base_url="https://api.github.com", transport=httpx.MockTransport(handler)) as gh:
            return await github_meta(gh, "old/name")

    assert asyncio.run(run())["full_name"] == "Owner/New-Name"
