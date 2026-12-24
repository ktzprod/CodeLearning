import pytest
from fastapi.testclient import TestClient

from app import accounts, main


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("CODELEARNING_DB", str(tmp_path / "test.db"))
    for name in ("BACKUPS", "INVITES", "OWNER", "CONTACT", "HOST"):
        monkeypatch.delenv(f"CODELEARNING_{name}", raising=False)
    accounts.guard.reset()
    accounts.sign_ups.reset()
    with TestClient(main.app) as test_client:
        yield test_client


@pytest.fixture
def learner(client):
    """A client that is logged in as a new learner."""
    assert client.post("/api/signup", json={"username": "Zoe", "password": "banana-split", "consent": "self"}).status_code == 201
    return client
