import pytest
from fastapi.testclient import TestClient

from app import main


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("CODELEARNING_DB", str(tmp_path / "test.db"))
    main.guard.reset()
    main.sign_ups.reset()
    with TestClient(main.app) as test_client:
        yield test_client


@pytest.fixture
def learner(client):
    """A client that is logged in as a new learner."""
    assert client.post("/api/signup", json={"username": "Zoe", "password": "banana-split"}).status_code == 201
    return client
