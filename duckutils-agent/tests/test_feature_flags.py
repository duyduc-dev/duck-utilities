import asyncio

import httpx

from src.clients.backend_client import BackendClient
from src.core.config import Settings
from src.core.feature_flags import FeatureFlag
from src.services.feature_flag_service import FeatureFlagService

FIRST_CALL = 1
BACKEND_DOWN = "backend is down"


class FakeBackend:
    """Stands in for the backend: answers with its flags, or is down when it has none."""

    def __init__(self, flags: dict[str, bool] | None):
        self.flags = flags
        self.calls = 0

    async def get_feature_flags(self):
        self.calls += 1
        if self.flags is None:
            raise httpx.ConnectError(BACKEND_DOWN)

        return self.flags


class FakeClock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def make_service(backend: FakeBackend, clock: FakeClock | None = None) -> FeatureFlagService:
    return FeatureFlagService(Settings(), backend=backend, clock=clock or FakeClock())


def is_enabled(service: FeatureFlagService, flag: FeatureFlag = FeatureFlag.HERDR_CHAT) -> bool:
    return asyncio.run(service.is_enabled(flag))


def set_flags(monkeypatch, *flags_on: FeatureFlag):
    """For tests of other code: the backend says these flags are on and every other flag is off."""

    async def get_feature_flags(_self):
        return {flag.value: flag in flags_on for flag in FeatureFlag}

    monkeypatch.setattr(BackendClient, "get_feature_flags", get_feature_flags)


def test_flag_on():
    service = make_service(FakeBackend({"herdr_chat": True}))

    assert is_enabled(service) is True


def test_flag_off():
    service = make_service(FakeBackend({"herdr_chat": False}))

    assert is_enabled(service) is False


def test_flag_the_backend_does_not_list_is_off():
    service = make_service(FakeBackend({}))

    assert is_enabled(service) is False


def test_each_flag_has_its_own_answer():
    service = make_service(FakeBackend({"herdr_chat": True, "browser_tools": False}))

    assert is_enabled(service, FeatureFlag.HERDR_CHAT) is True
    assert is_enabled(service, FeatureFlag.BROWSER_TOOLS) is False


def test_a_key_that_is_not_in_the_enum_is_ignored():
    service = make_service(FakeBackend({"unknown_flag": True, "herdr_chat": True}))

    assert is_enabled(service) is True
    assert "unknown_flag" not in service._flags


def test_answer_is_kept_for_five_seconds():
    backend = FakeBackend({"herdr_chat": True})
    clock = FakeClock()
    service = make_service(backend, clock)
    assert is_enabled(service) is True

    # within 5 seconds the backend is not asked again, even if the flag changed
    backend.flags = {"herdr_chat": False}
    clock.now += 4
    assert is_enabled(service) is True
    assert backend.calls == FIRST_CALL


def test_answer_is_refreshed_after_five_seconds():
    backend = FakeBackend({"herdr_chat": True})
    clock = FakeClock()
    service = make_service(backend, clock)
    assert is_enabled(service) is True

    backend.flags = {"herdr_chat": False}
    clock.now += 6
    assert is_enabled(service) is False
    assert backend.calls == FIRST_CALL + 1


def test_backend_down_without_an_earlier_answer_is_off():
    service = make_service(FakeBackend(None))

    assert is_enabled(service) is False


def test_backend_down_keeps_the_last_answer():
    backend = FakeBackend({"herdr_chat": True})
    clock = FakeClock()
    service = make_service(backend, clock)
    assert is_enabled(service) is True

    backend.flags = None
    clock.now += 6

    assert is_enabled(service) is True


def test_backend_down_is_not_asked_again_within_five_seconds():
    backend = FakeBackend(None)
    clock = FakeClock()
    service = make_service(backend, clock)
    assert is_enabled(service) is False

    clock.now += 4
    assert is_enabled(service) is False
    assert backend.calls == FIRST_CALL


def test_backend_client_reads_the_flags():
    seen = []

    def handler(request):
        seen.append(request)
        return httpx.Response(200, json={"status": 200, "data": {"flags": {"herdr_chat": True}}})

    client = BackendClient(Settings(internal_api_key="key"), transport=httpx.MockTransport(handler))

    assert asyncio.run(client.get_feature_flags()) == {"herdr_chat": True}
    assert seen[0].url.path == "/api/v1/internal/feature-flags"
    assert seen[0].headers["X-API-Key"] == "key"
