---
name: frontend-enum-not-derived-type
description: In TypeScript, never build a type from a variable; use a real enum
metadata:
  type: feedback
---

Do not create a type from a variable (`typeof X[number]`, `keyof typeof X`, an `as const` object or array used only to get a type). Use a TypeScript `enum` instead, for example `export enum FeatureFlagKey { HerdrChat = "herdr_chat" }`.

**Why:** the user said so on 2026-12-16 ("never create a type from variable pls, you can use enum") after the frontend agent was told to use an `as const` list for flag keys.
**How to apply:** when a task needs a fixed set of values in the frontend, say "use an enum" in the task for `frontend`, and check the diff for derived types. Older code such as `AUDIT_ACTIONS` in `duckutils-fe/src/app/Admin/constants.ts` still uses `as const`; do not rewrite it unless asked. If `tsconfig` forbids enums, ask the user. Related: [[feature-flag-plan]], [[plans-in-local-memory]].
