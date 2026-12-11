import pytest
from httpx import AsyncClient, ASGITransport
import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from main import app


@pytest.mark.anyio
async def test_health_endpoint():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"


@pytest.mark.anyio
async def test_chat_endpoint_missing_fields():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post("/api/ai/chat", json={})
    assert response.status_code == 200
    data = response.json()
    assert "error" in data


@pytest.mark.anyio
async def test_rag_reindex_endpoint(monkeypatch):
    from rag import rag
    # Patch the concrete RAGSystem (rag.rag) rather than the LazyRAG proxy:
    # monkeypatch.setattr on the proxy delegates through __setattr__/__getattr__
    # and its teardown delattr fails on pytest >= 8.4 when the real attribute
    # was never materialized. The endpoint calls rag._ensure_embedder() and
    # rag.ingest_project() — both delegate to this instance.
    real = rag.rag
    monkeypatch.setattr(real, "_ensure_embedder", lambda: True, raising=False)
    monkeypatch.setattr(real, "ingest_project", lambda force=False: None, raising=False)
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/api/ai/rag/reindex")
    assert response.status_code == 200
    data = response.json()
    assert data.get("success") is True
