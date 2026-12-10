"""The LangGraph checkpointer, on a pool of connections that replaces the dead ones.

A single connection breaks for good when Postgres restarts. The pool checks a connection before
it hands it out, and replaces it if it is dead.
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

POOL_MAX_SIZE = 3  # the server's memory is tight
POOL_MAX_LIFETIME_SECONDS = 1800


@asynccontextmanager
async def open_checkpointer(conninfo: str) -> AsyncIterator[AsyncPostgresSaver]:
    """A checkpointer with its tables set up. The pool closes when the block ends."""
    pool = AsyncConnectionPool(
        conninfo,
        min_size=1,
        max_size=POOL_MAX_SIZE,
        max_lifetime=POOL_MAX_LIFETIME_SECONDS,
        check=AsyncConnectionPool.check_connection,
        # what AsyncPostgresSaver requires of its connections
        kwargs={"autocommit": True, "prepare_threshold": 0, "row_factory": dict_row},
        open=False,
    )
    await pool.open(wait=True)
    try:
        checkpointer = AsyncPostgresSaver(pool)
        await checkpointer.setup()
        yield checkpointer
    finally:
        await pool.close()
