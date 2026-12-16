"""The admin routes of the Claude agents, with the fake `herdr` command."""

import pytest
from fastapi.testclient import TestClient

from src.api import deps
from src.core.config import Settings, get_settings
from src.main import app
from tests.test_herdr_chat import AGENT, CONVERSATION, Clock, answer, herdr, make_service

__all__ = ["herdr"]

URL = f"{get_settings().api_prefix}/claude-agents"


@pytest.fixture
def service(herdr, tmp_path):
    service = make_service(tmp_path, clock=Clock(), herdr_max_agents=3, herdr_idle_minutes=7)
    app.dependency_overrides[deps.get_herdr_chat_service] = lambda: service
    yield service
    app.dependency_overrides.clear()


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(deps, "get_settings", lambda: Settings(internal_api_key="key"))
    return TestClient(app, headers={"X-API-Key": "key"})


def test_only_the_chat_agents_are_listed(herdr, service, client):
    answer(service, conversation=CONVERSATION)

    body = client.get(URL).json()

    assert body["enabled"] is True
    assert set(body) == {"enabled", "maxAgents", "idleMinutes", "agents"}
    assert body["agents"] == [
        {
            "name": AGENT,
            "conversationId": CONVERSATION,
            "state": "idle",
            "busy": False,
            "model": "sonnet",
            "idleSeconds": 0,
        }
    ]


def test_an_agent_from_before_a_restart_has_the_conversation_of_its_folder(
    herdr, service, client, tmp_path
):
    (tmp_path / "work" / CONVERSATION).mkdir(parents=True)
    service._settings.herdr_work_dir = str(tmp_path / "work")
    herdr.agents[AGENT] = {"status": "working", "tab": "w1:t7", "pane": "w1:p7"}

    agent = client.get(URL).json()["agents"][0]

    assert agent["conversationId"] == CONVERSATION
    assert agent["state"] == "working"
    assert agent["model"] is None
    assert agent["idleSeconds"] is None


def test_without_herdr_it_is_not_enabled(herdr, service, client):
    herdr.down = True

    body = client.get(URL).json()

    assert body["enabled"] is False
    assert body["agents"] == []
    assert client.delete(f"{URL}/{AGENT}").status_code == 503


def test_stopping_an_agent_closes_its_tab_only(herdr, service, client):
    answer(service, conversation=CONVERSATION)
    others = set(herdr.agents) - {AGENT}

    assert client.delete(f"{URL}/{AGENT}").status_code == 204
    assert set(herdr.agents) == others
    assert client.delete(f"{URL}/{AGENT}").status_code == 404


def test_another_agent_is_never_stopped(herdr, service, client):
    assert client.delete(f"{URL}/leader").status_code == 400
    assert "leader" in herdr.agents
    assert herdr.commands("tab", "close") == []


def test_a_busy_agent_is_not_stopped(herdr, service, client):
    herdr.agents[AGENT] = {"status": "working", "tab": "w1:t7", "pane": "w1:p7"}
    service._busy.add(AGENT)

    assert client.delete(f"{URL}/{AGENT}").status_code == 409
    assert AGENT in herdr.agents


@pytest.mark.usefixtures("service")
def test_the_routes_need_the_api_key(client):
    client.headers.clear()

    assert client.get(URL).status_code == 401
    assert client.delete(f"{URL}/{AGENT}").status_code == 401
