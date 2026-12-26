# db-module

## Migrations and data

- **Flyway migrations** (`src/main/resources/db/migration/V<n>__<name>.sql`) keep **schema changes only**: tables,
  columns, indexes, constraints. They run by themselves when the backend starts. No migration inserts or updates rows.
- **Data changes** (inserting or updating rows, such as adding a feature flag) go in a separate file,
  `src/main/resources/db/data/<yyyymmdd>_<name>.sql`, that **a person runs by hand** with `psql`. Flyway only scans
  `classpath:db/migration`, so it never runs these. Write them so that running twice does no harm
  (`ON CONFLICT DO NOTHING`, `WHERE NOT EXISTS`), and start each with a comment that says what it does and how to run it.

Example:

```bash
psql -h localhost -U root -d duckutils -v ON_ERROR_STOP=1 -f duckutils-be/db-module/src/main/resources/db/data/20261226_prompt_cache_flag.sql
```

Data files so far:

- `20261226_prompt_cache_flag.sql`: the `prompt_cache` feature flag.
- `20261226_rename_herdr_chat_to_claude_agent.sql`: renames the feature flag `herdr_chat` (seeded by V21, which is
  never edited) to `claude_agent` (`FeatureFlagKey.CLAUDE_AGENT`): the chat model picker shows the Claude models and
  the chat is answered with Claude Code. Keeps `enabled`, the audience and the listed users; if `claude_agent` already
  exists it is kept and the `herdr_chat` row is deleted. Run it when the backend with the new key is deployed: until
  then the flag has no row under its new name. A fresh database still gets `herdr_chat` from V21, so run it there too.

A flag that is in `FeatureFlagKey` but has no row yet is simply not listed or applied, until its data file is run.
