"""The checkpointer runs on a pool that checks its connections, and the pool is closed after."""

import asyncio

from src.db import checkpointer as module


class FakePool:
    instances = []

    def __init__(self, conninfo, **kwargs):
        self.conninfo, self.kwargs = conninfo, kwargs
        self.opened = self.closed = False
        FakePool.instances.append(self)

    check_connection = staticmethod(lambda conn: None)

    async def open(self, wait=False):
        self.opened = True

    async def close(self):
        self.closed = True


class FakeSaver:
    def __init__(self, pool):
        self.pool, self.set_up = pool, 0

    async def setup(self):
        self.set_up += 1


def test_the_pool_replaces_dead_connections_and_closes_with_the_app(monkeypatch):
    FakePool.instances.clear()
    monkeypatch.setattr(module, "AsyncConnectionPool", FakePool)
    monkeypatch.setattr(module, "AsyncPostgresSaver", FakeSaver)

    async def scenario():
        async with module.open_checkpointer("postgresql://x") as saver:
            pool = FakePool.instances[0]
            assert pool.opened and not pool.closed
            assert saver.pool is pool and saver.set_up == 1  # set up once
            return pool

    pool = asyncio.run(scenario())
    assert pool.closed
    assert pool.kwargs["check"] is FakePool.check_connection
    assert pool.kwargs["max_size"] == 3
    assert pool.kwargs["max_lifetime"] > 0
    assert pool.kwargs["kwargs"]["autocommit"] is True
    assert pool.kwargs["kwargs"]["prepare_threshold"] == 0
    assert pool.kwargs["kwargs"]["row_factory"] is module.dict_row


def test_the_pool_closes_when_setup_fails(monkeypatch):
    FakePool.instances.clear()

    class Broken(FakeSaver):
        async def setup(self):
            raise RuntimeError("no database")

    monkeypatch.setattr(module, "AsyncConnectionPool", FakePool)
    monkeypatch.setattr(module, "AsyncPostgresSaver", Broken)

    async def scenario():
        async with module.open_checkpointer("postgresql://x"):
            pass

    try:
        asyncio.run(scenario())
    except RuntimeError:
        pass
    assert FakePool.instances[0].closed
