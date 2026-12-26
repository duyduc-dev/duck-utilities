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

    def __init__(
        self,
        flags: dict[str, bool] | None,
        per_user: dict[str, dict[str, bool] | None] | None = None,
    ):
        self.flags = flags
        # user id -> the flags for that user (None: the backend is down for them)
        self.per_user = per_user or {}
        self.calls = 0
        self.asked_for: list[str | None] = []

    async def get_feature_flags(self, user_id=None):
        self.calls += 1
        self.asked_for.append(user_id)
        flags = self.per_user.get(user_id, self.flags)
        if flags is None:
            raise httpx.ConnectError(BACKEND_DOWN)

        return flags


class FakeClock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def make_service(backend: FakeBackend, clock: FakeClock | None = None) -> FeatureFlagService:
    return FeatureFlagService(Settings(), backend=backend, clock=clock or FakeClock())


def is_enabled(
    service: FeatureFlagService,
    flag: FeatureFlag = FeatureFlag.CLAUDE_AGENT,
    user_id: str | None = None,
) -> bool:
    return asyncio.run(service.is_enabled(flag, user_id))


def set_flags(monkeypatch, *flags_on: FeatureFlag):
    """For tests of other code: the backend says these flags are on and every other flag is off."""

    async def get_feature_flags(_self, _user_id=None):
        return {flag.value: flag in flags_on for flag in FeatureFlag}

    monkeypatch.setattr(BackendClient, "get_feature_flags", get_feature_flags)


def test_flag_on():
    service = make_service(FakeBackend({"claude_agent": True}))

    assert is_enabled(service) is True


def test_flag_off():
    service = make_service(FakeBackend({"claude_agent": False}))

    assert is_enabled(service) is False


def test_flag_the_backend_does_not_list_is_off():
    service = make_service(FakeBackend({}))

    assert is_enabled(service) is False


def test_each_flag_has_its_own_answer():
    service = make_service(FakeBackend({"claude_agent": True, "browser_tools": False}))

    assert is_enabled(service, FeatureFlag.CLAUDE_AGENT) is True
    assert is_enabled(service, FeatureFlag.BROWSER_TOOLS) is False


def test_a_key_that_is_not_in_the_enum_is_ignored():
    service = make_service(FakeBackend({"unknown_flag": True, "claude_agent": True}))

    assert is_enabled(service) is True
    assert "unknown_flag" not in service._answers[None].flags


def test_answer_is_kept_for_five_seconds():
    backend = FakeBackend({"claude_agent": True})
    clock = FakeClock()
    service = make_service(backend, clock)
    assert is_enabled(service) is True

    # within 5 seconds the backend is not asked again, even if the flag changed
    backend.flags = {"claude_agent": False}
    clock.now += 4
    assert is_enabled(service) is True
    assert backend.calls == FIRST_CALL


def test_answer_is_refreshed_after_five_seconds():
    backend = FakeBackend({"claude_agent": True})
    clock = FakeClock()
    service = make_service(backend, clock)
    assert is_enabled(service) is True

    backend.flags = {"claude_agent": False}
    clock.now += 6
    assert is_enabled(service) is False
    assert backend.calls == FIRST_CALL + 1


def test_backend_down_without_an_earlier_answer_is_off():
    service = make_service(FakeBackend(None))

    assert is_enabled(service) is False


def test_backend_down_keeps_the_last_answer():
    backend = FakeBackend({"claude_agent": True})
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
        return httpx.Response(200, json={"status": 200, "data": {"flags": {"claude_agent": True}}})

    client = BackendClient(Settings(internal_api_key="key"), transport=httpx.MockTransport(handler))

    assert asyncio.run(client.get_feature_flags()) == {"claude_agent": True}
    assert seen[0].url.path == "/api/v1/internal/feature-flags"
    assert seen[0].headers["X-API-Key"] == "key"


# --- flags for one user ---

ALICE = "11111111-1111-1111-1111-111111111111"
BOB = "22222222-2222-2222-2222-222222222222"


def test_the_backend_client_sends_the_user_id_when_it_has_one():
    seen = []

    def handler(request):
        seen.append(request)
        return httpx.Response(200, json={"status": 200, "data": {"flags": {"claude_agent": True}}})

    client = BackendClient(Settings(internal_api_key="key"), transport=httpx.MockTransport(handler))

    asyncio.run(client.get_feature_flags(ALICE))
    asyncio.run(client.get_feature_flags())

    assert seen[0].url.params["userId"] == ALICE
    assert "userId" not in seen[1].url.params


def test_two_users_can_have_different_answers():
    backend = FakeBackend(
        {"claude_agent": False},
        per_user={ALICE: {"claude_agent": True}, BOB: {"claude_agent": False}},
    )
    service = make_service(backend)

    assert is_enabled(service, user_id=ALICE) is True
    assert is_enabled(service, user_id=BOB) is False
    assert is_enabled(service) is False
    assert backend.asked_for == [ALICE, BOB, None]


def test_the_answer_is_kept_for_each_user_on_its_own():
    backend = FakeBackend({"claude_agent": True})
    service = make_service(backend)

    is_enabled(service, user_id=ALICE)
    is_enabled(service, user_id=ALICE)
    is_enabled(service, user_id=BOB)
    is_enabled(service)
    is_enabled(service)

    assert backend.asked_for == [ALICE, BOB, None]


def test_the_answer_of_a_user_is_refreshed_after_five_seconds():
    backend = FakeBackend({"claude_agent": True})
    clock = FakeClock()
    service = make_service(backend, clock)
    is_enabled(service, user_id=ALICE)

    clock.now += 5
    is_enabled(service, user_id=ALICE)

    assert backend.asked_for == [ALICE, ALICE]


def test_the_cache_keeps_the_most_recent_users_only():
    backend = FakeBackend({"claude_agent": True})
    service = make_service(backend)
    users = [f"user-{number}" for number in range(501)]

    for user in users:
        is_enabled(service, user_id=user)
    # the first user was dropped, the last is still kept
    is_enabled(service, user_id=users[-1])
    is_enabled(service, user_id=users[0])

    assert backend.asked_for == [*users, users[0]]
    assert len(service._answers) == 500  # noqa: SLF001, PLR2004


def test_a_user_who_is_asked_again_is_kept_longer():
    backend = FakeBackend({"claude_agent": True})
    service = make_service(backend)
    for number in range(500):
        is_enabled(service, user_id=f"user-{number}")
    is_enabled(service, user_id="user-0")  # now the most recent

    is_enabled(service, user_id="newcomer")  # drops user-1, not user-0
    is_enabled(service, user_id="user-0")

    assert backend.asked_for.count("user-0") == 1


def test_a_backend_that_is_down_keeps_the_last_answer_of_each_user():
    backend = FakeBackend({"claude_agent": False}, per_user={ALICE: {"claude_agent": True}})
    clock = FakeClock()
    service = make_service(backend, clock)
    is_enabled(service, user_id=ALICE)
    backend.per_user[ALICE] = None
    backend.flags = None
    clock.now += 6

    assert is_enabled(service, user_id=ALICE) is True
    # nothing was ever read for Bob: off
    assert is_enabled(service, user_id=BOB) is False


# --- herdr_chat became claude_agent ---


def test_the_old_key_decides_until_the_backend_lists_the_new_one():
    on = make_service(FakeBackend({"herdr_chat": True}))
    off = make_service(FakeBackend({"herdr_chat": False}))

    assert is_enabled(on, FeatureFlag.CLAUDE_AGENT) is True
    assert is_enabled(off, FeatureFlag.CLAUDE_AGENT) is False


def test_the_new_key_wins_over_the_old_one():
    service = make_service(FakeBackend({"claude_agent": False, "herdr_chat": True}))
    other = make_service(FakeBackend({"claude_agent": True, "herdr_chat": False}))

    assert is_enabled(service, FeatureFlag.CLAUDE_AGENT) is False
    assert is_enabled(other, FeatureFlag.CLAUDE_AGENT) is True


def test_the_claude_agent_flag_is_off_when_the_backend_lists_neither_key_or_is_down():
    assert FeatureFlag.CLAUDE_AGENT.is_on_by_default is False
    assert is_enabled(make_service(FakeBackend({})), FeatureFlag.CLAUDE_AGENT) is False
    assert is_enabled(make_service(FakeBackend(None)), FeatureFlag.CLAUDE_AGENT) is False


def test_the_old_key_is_per_user_too():
    backend = FakeBackend(
        {"herdr_chat": False},
        per_user={ALICE: {"herdr_chat": True}},
    )
    service = make_service(backend)

    assert is_enabled(service, FeatureFlag.CLAUDE_AGENT, ALICE) is True
    assert is_enabled(service, FeatureFlag.CLAUDE_AGENT, BOB) is False
