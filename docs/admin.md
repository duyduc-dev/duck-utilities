# Admin page

For people with `ROLE_ADMIN`: manage users, read the audit log, read a user's chats, and sign in as a user.
The pages are under `/admin` in the frontend; the API is `/api/v1/admin/**`.

## Make the first admin

There is no screen for the first one. Add the role in the database (the schema is `workspace`):

```sql
INSERT INTO workspace.user_roles (user_id, role_id)
SELECT u.id, r.id FROM workspace.users u, workspace.roles r
WHERE u.email = 'you@example.com' AND r.name = 'ROLE_ADMIN';
```

After that, an admin can make others admins on the user's page.

## What it does

| Page | API | Notes |
|---|---|---|
| Users | `GET /users?query&active&role&page&size` | search by name or email |
| User | `GET /users/{id}` | with counts of chats and PDF jobs |
| | `PATCH /users/{id}/active` | a deactivated user is refused at the next request |
| | `PUT /users/{id}/roles` | `{ "roles": ["ROLE_USER", "ROLE_ADMIN"] }` |
| User's chats | `GET /users/{id}/conversations`, `GET /conversations/{id}` | read only |
| Sign in as | `POST /users/{id}/impersonate` | see below |
| Audit log | `GET /audit-logs?action&actorId&entityType&entityId&from&to` | newest first |
| Server | `GET /server-health` | RAM, swap, disk and the `duckutils-*` containers, from the ops service; 503 when it is not there |
| Claude agents | `GET /claude-agents`, `DELETE /claude-agents/{name}` | the running chat agents; a busy one cannot be closed |

The ops service (`deploy/ops/ops.py`) runs only in the server's compose stack. It holds the Docker socket, which is
root on the server, so it answers `GET /health` and nothing else, has no published port and is reachable by the
backend only, with `OPS_SECRET`.

An admin cannot change their own roles or active flag. The role is read from the database on every request, so a
change takes effect at once.

## Audit log

Every change, and every read of a user's content, writes a row to `audit_logs` in the same transaction as the action
(`AuditService`): the admin, the action, what it was done to, the old and new values, the IP and the user agent.

| Action | When |
|---|---|
| `USER_ACTIVATED`, `USER_DEACTIVATED` | the active flag changed (setting the same value logs nothing) |
| `USER_ROLES_CHANGED` | the roles changed, with the old and new list |
| `CLAUDE_AGENT_CLOSED` | an admin closed a chat's Claude agent |
| `ADMIN_LIST_CONVERSATIONS`, `ADMIN_VIEW_CONVERSATION` | an admin read a user's chats |
| `IMPERSONATION_START`, `IMPERSONATION_END` | an admin signed in as a user, and left |

## Signing in as a user

The admin gets an access token of the user and acts as them, with full access, until they leave. Rules:

- Only an **active, non-admin** user, and never yourself.
- The token lasts 60 minutes and has **no refresh token**. When it ends, the frontend returns to the admin's own session.
- The token carries `impersonatedBy` (the admin's id). A request with it never has `ROLE_ADMIN`, so the admin API is closed to it.
- Frontend: the admin's own tokens wait in `useAuthStore.impersonation`; a banner on every page says who you are
  signed in as, with "Back to my account" (`POST /api/auth/impersonation/end`, then the admin tokens are restored).
- What the admin does while signed in as the user is recorded as the user's own actions.
