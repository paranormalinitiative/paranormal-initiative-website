# TPI-ARCH-002 — Recovery Snapshot Ownership and Pending Groups Decisions

Status: COMPLETED (all snapshots) / DECISION REQUIRED (Groups roles)

Scope: `functions/api/[[path]].js`, `scripts/verify/tpi-arch-001-media-authorization.mjs`,
`scripts/verify/tpi-studioflow-091-video-setup.mjs`

This memo closes the recovery-snapshot exposure recorded by
`TPI-ARCH-001-APPLICATION-BOUNDARY-SEPARATION.md` for all snapshots and records the
remaining Groups decision that only the owner can make. It does not change
Groups/Paranormal Teams or any member permission, and it does not use a database
migration.

## 1. What changed for new snapshots

`handleCreateStudioWorkspaceSnapshot` now writes a server-resolved `ownerId` (and the
owning `workspaceId`) into the R2 `customMetadata` of every snapshot it creates. The
existing listing fields (`title`, `version`, `createdAt`) and the snapshot document
(`applicationId`, `snapshotFormatVersion`, `snapshotId`, `createdAt`, `workspace`) are
unchanged, so snapshot listing and restore behavior are untouched.

`GET /api/media/studioflow-project-snapshots/...` now authorizes these objects from that
metadata alone:

| Requester | Before | After |
| --- | --- | --- |
| Anonymous, key known | 200 | **401** |
| Owner | 200, public long-lived cache | 200, **`private, no-store`** |
| Unrelated member | 200 if key known | **404** |
| Object with incomplete ownership metadata | 200 if key known | **404** |

The object key is never parsed for identity. A snapshot stored under
`.../member-2/...` whose metadata says `ownerId: owner-1` is served to `owner-1` and
refused to `member-2`; the verification suite asserts exactly that.

The authenticated recovery route
(`GET /api/studio/workspaces/:workspaceId/snapshots/:snapshotId`) is unchanged: it still
requires `requireStudioAccess` plus `getOwnedStudioWorkspace`, which is the existing
Studio owner check. It never authorizes from the key.

## 2. Legacy snapshot inventory

**What exists today.** Snapshots are R2 objects under
`studioflow-project-snapshots/<userId>/<workspaceId>/<snapshotId>.json`. They have no D1
row and no table: the workspace row (`studio_workspaces.owner_id`) is the only related
ownership record. Objects written before this directive carry
`customMetadata { title, version, createdAt }` only — **no owner identity of any kind**.

**Evidence available for a legacy object.**

| Evidence | Available? | Can it prove ownership? |
| --- | --- | --- |
| R2 `customMetadata.ownerId` | No (pre-directive objects) | No |
| D1 row keyed by snapshot | No table exists | No |
| `studio_workspaces.owner_id` for the workspace in the key | Yes, if the workspace still exists | Only combined with an approved mapping process — the key's segments are not evidence by themselves |
| Snapshot body `workspace.id` + `workspace.ownerId`? | Body contains `workspace` payload without `owner_id` | No |
| Key path segments | Yes | **Never sufficient** — the current boundary exists because keys are locators, not credentials |

**Measured since (read-only).** The production inventory was completed in
[`TPI-ARCH-004-LEGACY-SNAPSHOT-INVENTORY-AND-PROTECTION-PLAN.md`](TPI-ARCH-004-LEGACY-SNAPSHOT-INVENTORY-AND-PROTECTION-PLAN.md):
282 objects, **0 with `ownerId` or `workspaceId`**, all with the legacy
`createdAt,title,version` metadata set, across 38 workspaces and 2 accounts, of
which 154 objects belong to 21 soft-deleted workspaces. Every key's account
segment matches its workspace row's `owner_id` (0 conflicts, 0 missing rows),
but no object is provable independently of its key, so all 282 need owner
approval before any metadata update. The installed Wrangler (4.110.0) has no
`r2 object list`; the prefix is enumerated through the binding
(`list({ prefix, include: ["customMetadata"] })` plus `head()`), never by
reading a body.

For each key, record: `ownerSegment` (segment 2), `workspaceSegment` (segment 3), `size`,
`uploaded`, and the presence of `customMetadata.ownerId`. No object content is read.
ARCH-004 records that measurement, the dry-run classification and the
byte-identical backfill/rollback procedure that a later approved directive would
use.

The complete production snapshot population has since been backfilled with
server-derived `ownerId` and `workspaceId`. The media route now refuses any
snapshot that lacks either field, so no snapshot falls through to public
delivery. See `TPI-ARCH-009` for the storage verification and `TPI-ARCH-010`
for the strict route contract.

## 3. Resolved snapshot policy

The owner-approved metadata backfill is complete. All 282 production snapshot
objects were re-put with identical bodies, keys, sizes, and ETags, adding only
server-derived `ownerId` and `workspaceId`. The final inventory found zero
missing fields and zero ownership mismatches.

The Worker now refuses a snapshot when either ownership field is absent and
never uses the object key as authorization. Anonymous callers receive `401`,
unrelated authenticated callers receive `404`, and the owner receives a
private, no-store response. See `TPI-ARCH-009` for the storage evidence and
`TPI-ARCH-010` for the route implementation and regression contract.

## 4. Decision required separately — Groups / Paranormal Teams roles

Nothing in this directive changes Groups. Current deployed behavior is owner-only:

- any visitor may submit a Team (`POST /teams`, always `pending`, `REGISTERED_TEAM`);
- only signed-in members may claim (`POST /teams/:id/claim`) or edit
  (`PUT /teams/:id`, gated by `team_members` role `owner`/`admin` **or** the legacy
  `user.role` of `owner`/`admin`);
- `team_members` rows are created only when an administrator approves a claim
  (`role = 'owner'`) and removed only on Team deletion;
- `role = 'admin'` and `role = 'member'` are schema-reachable but no product route
  creates or edits them;
- `/admin/teams*` requires the staff/admin guard only;
- no StudioFlow or Nova capability reads Teams tables, and no Teams route reads Studio,
  Nova, or editorial authority.

Pending owner decision (no implementation is authorized by this directive):

1. **Retain owner-only Groups (recommended).** Matches deployed behavior; no new attack
   surface; no migration; no review workflow needed.
2. **Implement formal owner/admin/member management.** Requires a membership-management
   API, an approval/review workflow, audit logging, and its own directive.
3. **Define a different Groups role model.** Requires the intended model to be specified
   before any design work.

## 5. Browser-test isolation repair (TPI-091)

`scripts/verify/tpi-studioflow-091-video-setup.mjs` previously reset Home by writing
`studioflow.route` into `localStorage` **while the Studio SPA was mounted**, then calling
`refresh()`. A mounted Studio view rewrites that key and the active-Studio identity, so
the reload could boot into the Studio workspace, where the Home control never renders.
The failure alternated between identical sequential runs.

The suite now:

1. leaves the application for a same-origin document that runs no application code;
2. clears only that disposable Firefox profile's StudioFlow routing/capture keys
   (`studioflow.route`, `studioflow.microphoneDeviceId`,
   `studioflow.tpiActiveStudioId.v1`, `studioflow.activeBroadcastId`,
   `studioflow.activeStudioId`, `studioflow.tpiWorkspaceCache.v2`);
3. performs an explicit navigation to the Studio application;
4. waits for the rendered application shell (`readyState`, populated `#root`), then uses
   the product's own exit path if a Studio was restored from the server;
5. re-navigates deliberately (up to three times) until a fresh document reaches Home
   **without** a restored workspace, and fails loudly if a workspace is always restored;
6. waits for the Home surface (`.home-page` present, no `.production-bar`, no
   `.right-rail`) before searching for Home controls.

The last point matters beyond routing: a workspace restored at boot opens a capture
stream, so the setup entry then reuses that stream and issues no fresh
`getUserMedia` call. The suite asserts the first audio request after a reload carries the
stored `deviceId`, so continuing from a post-exit workspace made that assertion fail
intermittently. Landing only on a clean Home boot removes the reuse without changing what
is asserted. The two microphone-preference reloads use the same helper and pass the
preference they are testing instead of writing routing keys into the running SPA.

No assertion was relaxed and no timeout was increased to hide the race; a new check
asserts Home is the rendered surface rather than a restored Studio.
