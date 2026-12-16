---
name: feature-flag-plan
description: Detailed plan (2026-12-16) for database feature flags in the backend, with SQL and file changes; first flag herdr_chat; nothing built yet
metadata:
  type: project
---

Feature flags live in the backend database. They are changed directly in the database or on an admin page, and the backend, frontend and Python agent follow them. First flag: `herdr_chat`, off by default. See [[herdr-chat-plan]] for why. Status 2026-12-16: nothing built; a first attempt by the `backend` agent was rolled back because the user stopped it.

## What the code looks like (checked)
- Backend modules: common, db, user-management, storage, agent, core. Only core has controllers, facades and `AuditService`.
- `SecurityConfig` already has the three rules we need: `/api/v1/admin/**` needs ADMIN, `/api/v1/internal/**` needs SERVICE (the API key filter), everything else needs a login. No security change.
- `AuditService.record(actor, action, entityType, entityId, oldValues, newValues)` writes `audit_logs`. `entity_id` there is a UUID, so a flag needs a UUID id, not only a text key.
- Migrations are in `db-module`, last is V20. Tables use `uuid_generate_v4()` ids and `created_at` / `updated_at` columns.
- No cache library in the backend yet.
- Frontend admin pages are in `duckutils-fe/src/app/Admin/<Page>`, routes in `src/routes/_main/admin/`, audit actions listed in `Admin/constants.ts` with a translation each.
- Python agent calls the backend through `src/clients/backend_client.py`.

## SQL: `V21__feature_flags.sql`
```sql
-- A switch an admin turns on or off without a deploy. The key is what the code asks for.
CREATE TABLE feature_flags (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    flag_key VARCHAR(100) NOT NULL UNIQUE,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    description VARCHAR(500) NOT NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL, -- the admin who last changed it, empty for a change made in the database
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO feature_flags (flag_key, enabled, description)
VALUES ('herdr_chat', FALSE, 'Answer the Duck chat with a Claude agent on a server, through Herdr');
```
Turn it on or off by hand (shows up within 5 seconds):
```sql
UPDATE feature_flags SET enabled = TRUE, updated_at = CURRENT_TIMESTAMP WHERE flag_key = 'herdr_chat';
UPDATE feature_flags SET enabled = FALSE, updated_at = CURRENT_TIMESTAMP WHERE flag_key = 'herdr_chat';
```

## Backend changes
- `duckutils-be/pom.xml`: add `<module>feature-flag-module</module>`; `core-module/pom.xml`: depend on it.
- New `feature-flag-module`: `entities/FeatureFlag`, `repositories/FeatureFlagRepository`, `services/FeatureFlagService` (interface) and `services/impl/FeatureFlagServiceImpl`.
- Service: `Map<String, Boolean> enabledFlags()` (cached 5 seconds), `List<FeatureFlag> list()`, `FeatureFlag setEnabled(key, enabled, adminId)` (clears the cache, 404 error for an unknown key).
- Core: `facade/FeatureFlagFacade` (calls the service and `AuditService`, turns `updated_by` into the admin's email), `dto/featureflag/*`, `controller/FeatureFlagController` (`/api/v1/feature-flags`), `controller/FeatureFlagInternalController` (`/api/v1/internal/feature-flags`), and two admin methods added to `AdminController` or a small `AdminFeatureFlagController` under `/api/v1/admin/feature-flags`.
- Audit action `FEATURE_FLAG_CHANGED`, entity type `FEATURE_FLAG`, entity id = the flag's id, old and new values `{"enabled": false}` and `{"enabled": true}`.
- Tests: service (cache, update, unknown key), controllers (roles, shapes), migration on a clean database.

## Endpoints
- `GET /api/v1/feature-flags` (logged in): `{"flags": {"herdr_chat": false}}` inside the usual `ResponseDto`.
- `GET /api/v1/internal/feature-flags` (API key): same shape.
- `GET /api/v1/admin/feature-flags`: list of `{key, enabled, description, updatedAt, updatedBy}`.
- `PUT /api/v1/admin/feature-flags/{key}` with `{"enabled": true}`: returns the updated item.

## Python agent changes (after backend)
- `src/clients/backend_client.py`: `get_feature_flags()` on the internal endpoint.
- `src/services/chat/reply_service.py`: helper that says if `herdr_chat` is on, with a 5 second cache; backend unreachable means last answer, or off if none. On only logs for now.
- Keep `HERDR_MACHINE` and the timeout in env settings (`core/config.py`, `.env.example`), since they are server settings, not flags.

## Frontend changes (after backend)
- `src/app/Admin/FeatureFlags/` page with a toggle per flag, a route `src/routes/_main/admin/feature-flags.tsx`, and a link in the admin menu.
- `FEATURE_FLAG_CHANGED` in `Admin/constants.ts` `AUDIT_ACTIONS`, with its translation.
- Optional `useFeatureFlags` hook reading `GET /api/v1/feature-flags` once.

Open questions: frontend hook now or only the admin page; keep the 5 second cache or none.

**Why:** the user wants to flip the Herdr chat route from the database or an admin page without a deploy.
**How to apply:** backend first, then py-agent and frontend in parallel; leader reads each diff, runs builds and tests, commits to main. Plans stay in this folder, never in `/tmp`: [[plans-in-local-memory]].

## Update 2026-12-16: who can use a flag (audience)
The user wants to control who gets a flag: only the user, everyone except some people, or everyone.
- Model: `enabled` stays the master switch (off = nobody). New `audience` enum on the flag: `ALL`, `ONLY_LISTED`, `ALL_EXCEPT_LISTED`, plus a table `feature_flag_users(flag_id, user_id)` holding the list. Migration V22 (V21 is applied on dev databases, never edit it); existing rows get `ALL`, so nothing changes for them.
- Effective value per user: enabled=false -> off; ALL -> on; ONLY_LISTED -> on if the user is in the list; ALL_EXCEPT_LISTED -> on if the user is not in the list.
- `GET /api/v1/feature-flags` returns the effective value for the current user (same JSON shape). `GET /api/v1/internal/feature-flags?userId=<uuid>` returns it for that user; no userId = a user in no list (ONLY_LISTED off, ALL_EXCEPT_LISTED on).
- Admin list items add `audience` and `users` ([{id, email, name}]); `PUT /api/v1/admin/feature-flags/{key}` takes `{"enabled": bool, "audience": "...", "userIds": [uuid]}` (a full replace), unknown user id = 400, audit entry with old and new values.
- Agent: `FeatureFlagService.is_enabled(flag, user_id)`, cached per user (bounded); the model list is per user, so the backend passes the user id to the agent's models endpoint.
- Frontend: admin editor per flag (mode picker, search users by email, chips); the flag cache must be reset on login and logout, because the answer now depends on the user.
