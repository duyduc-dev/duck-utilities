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

A flag that is in `FeatureFlagKey` but has no row yet is simply not listed or applied, until its data file is run.
