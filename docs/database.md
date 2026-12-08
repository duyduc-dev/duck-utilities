# Database setup (local development)

The agent and the backend share one PostgreSQL database, `duckutils`.
The user and password below are for local development only.

## 1. Create the container (once)

```bash
docker run -d \
  --name postgres \
  -e POSTGRES_USER=root \
  -e POSTGRES_PASSWORD=Password \
  -e POSTGRES_DB=duckutils \
  -p 127.0.0.1:5432:5432 \
  -v pgdata:/var/lib/postgresql \
  postgres:19
```

- Mount the volume at `/var/lib/postgresql`. Since PostgreSQL 18, mounting
  `/var/lib/postgresql/data` makes the container exit at startup.
- The version is pinned because data from one major version does not open in another.
- `127.0.0.1:` keeps the database reachable from this machine only.

Later, use `docker start postgres` and `docker stop postgres`. The data stays in the `pgdata` volume.

## 2. Agent

In `duckutils-agent/.env`:

```env
DB_HOST=localhost
DB_PORT=5432
DB_USER=root
DB_PASSWORD=Password
DB_NAME=duckutils
```

Create the tables (once, and again after new migrations):

```bash
cd duckutils-agent
uv sync --extra dev
uv run alembic upgrade head
```

See [alembic.md](alembic.md) for more on migrations. The agent's tables are in the `agent_workspace` schema. LangGraph's checkpoint tables
are created when the agent starts.

## 3. Backend

The backend does not read `.env` by itself, so export the login before starting it:

```bash
export DB_USERNAME=root
export DB_PASSWORD=Password
```

Flyway creates its tables on startup, from `duckutils-be/db-module/src/main/resources/db/migration/`.

Note: as of 2026-12-07 the backend does not start yet, because of errors in its own code
(JWT secret format, `AuditLog.ip_address` type, a query in `RefreshTokenRepository`).

## Useful commands

```bash
docker ps                                            # is it running?
docker logs --tail 20 postgres                       # why did it stop?
docker exec -it postgres psql -U root -d duckutils   # open a SQL shell
```

Start over with an empty database. **This deletes all data:**

```bash
docker rm -f postgres
docker volume rm pgdata
```
