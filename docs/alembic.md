# Using Alembic (agent database)

Alembic manages the agent's tables. The backend uses Flyway instead.

Run every command from `duckutils-agent/`, with the database running (see [database.md](database.md)).
Alembic reads the login from `duckutils-agent/.env`.

## Daily commands

| Command | What it does |
|---|---|
| `uv run alembic upgrade head` | Apply all new migrations |
| `uv run alembic current` | Show the version the database is on |
| `uv run alembic history` | List migrations; `(head)` marks the newest |
| `uv run alembic check` | Check that the models and the database match |
| `uv run alembic downgrade -1` | Undo the last migration |
| `uv run alembic downgrade base` | Undo everything. **Deletes the agent's data** |

Run `upgrade head` after pulling code that adds a migration.

`uv run alembic heads` does not work here: it fails with `Could not determine revision id`.
Use `history` instead.

## What is where

```
duckutils-agent/
├── alembic.ini
├── alembic/
│   ├── env.py                      # connection, schema, models
│   └── versions/
│       └── 001_initial/
│           ├── main.py             # revision ids, upgrade(), downgrade()
│           ├── upgrade_statement.py
│           └── downgrade_statement.py
└── src/models/                     # one table per file
```

- Each migration is a folder, written in plain SQL. Only `main.py` is read as a migration
  (`src/db/migration_loader.py` does this).
- Tables are created in the `agent_workspace` schema. Alembic records the version in
  `agent_workspace.alembic_version`.
- LangGraph's `checkpoint*` tables are not managed by Alembic.

## Add a migration

Example: add a `note` column to `jobs`.

**1. Change the model** in `src/models/job.py`:

```python
note: Mapped[str | None] = mapped_column(Text)
```

A new model file must also be imported in `src/models/__init__.py`, or Alembic will not see it.

**2. Create the folder** `alembic/versions/002_add_job_note/` with three files.

`upgrade_statement.py`

```python
UPGRADE_STATEMENTS = [
    "ALTER TABLE jobs ADD COLUMN note TEXT",
]
```

`downgrade_statement.py`

```python
DOWNGRADE_STATEMENTS = [
    "ALTER TABLE jobs DROP COLUMN note",
]
```

`main.py`

```python
"""Add a note to jobs."""

from alembic import op

from .downgrade_statement import DOWNGRADE_STATEMENTS
from .upgrade_statement import UPGRADE_STATEMENTS

revision = "002_add_job_note"
down_revision = "001_initial"  # the migration before this one
branch_labels = None
depends_on = None


def upgrade() -> None:
    for statement in UPGRADE_STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    for statement in DOWNGRADE_STATEMENTS:
        op.execute(statement)
```

`revision` can be at most 32 characters.

**3. Apply and test it:**

```bash
uv run alembic upgrade head
uv run alembic check          # expect: No new upgrade operations detected.
uv run alembic downgrade -1
uv run alembic upgrade head
```

## Let Alembic suggest the changes

After changing a model, and with the database already at `head`:

```bash
uv run alembic revision --autogenerate -m "add job note"
```

This writes a single `.py` file in `alembic/versions/`, using `op.add_column(...)` and similar.
Read it before applying it: a renamed column or table shows up as a drop plus an add, which loses data.

To keep the folder layout, copy the changes into a folder migration and delete the generated file.
Do not keep both.

## See the SQL without running it

```bash
uv run alembic upgrade head --sql                           # from an empty database
uv run alembic upgrade 001_initial:002_add_job_note --sql   # one step
```

## Common problems

| Message | Fix |
|---|---|
| `Connection refused` | Start the database: `docker start postgres` |
| `password authentication failed` | Check `DB_USER` and `DB_PASSWORD` in `.env` |
| `Target database is not up to date` | Run `upgrade head` before `revision --autogenerate` |
| `Could not determine revision id` | You ran `heads`; use `history` |

Do not edit a migration that others have already applied. Add a new one.
