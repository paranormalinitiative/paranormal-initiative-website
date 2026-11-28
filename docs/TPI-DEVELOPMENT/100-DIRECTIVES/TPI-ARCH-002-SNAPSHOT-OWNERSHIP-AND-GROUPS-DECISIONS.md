# TPI-ARCH-002 — Recovery Snapshot Ownership and Pending Groups Decisions

Status: IMPLEMENTED (new snapshots) / DECISION REQUIRED (legacy snapshots, Groups roles)

Scope: `functions/api/[[path]].js`, `scripts/verify/tpi-arch-001-media-authorization.mjs`,
`scripts/verify/tpi-studioflow-091-video-setup.mjs`

This memo closes the recovery-snapshot exposure recorded by
`TPI-ARCH-001-APPLICATION-BOUNDARY-SEPARATION.md` for **newly created** snapshots and
records two decisions that only the owner can make. It does not change Groups/Paranormal
Teams, does not change any member permission, and does not run a migration or backfill.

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
| Object with no `ownerId` (legacy) | 200 if key known | 200 (unchanged — see §2) |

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

**Current behavior of legacy objects is deliberately unchanged.** Denying them at
`/api/media/` would remove owner recovery before a replacement exists, which this
directive forbids. They remain URL-secret, which is the exposure being tracked here.

## 3. Decision required — legacy snapshot policy

### Option 1 (recommended) — Owner-approved metadata backfill

List the prefix, and for each object whose `customMetadata.ownerId` is absent:

1. Read the workspace segment from the key.
2. Look up `studio_workspaces` and require `owner_id` to equal the key's user segment.
   If the workspace row is missing, deleted, or the owner does not match, **skip the
   object** and report it — it stays on legacy behavior.
3. Rewrite the object with the same bytes and the same `title`/`version`/`createdAt`
   metadata plus `ownerId` and `workspaceId` (R2 metadata updates require a re-put of
   the same body; content is byte-identical).
4. Verify with `head()` that `ownerId` is present and the body hash is unchanged.

- **Preserves owner recovery:** yes, and removes anonymous access for every backfilled object.
- **Requires:** explicit owner approval, a production R2 write window, and a dry-run
  report first.
- **Migration:** none. **D1 writes:** none.
- **Rollback:** re-put the original metadata set (ownerId removed) per object from the
  recorded before-state; bodies are never modified, so rollback is metadata-only and
  idempotent.
- **Residual:** objects skipped for missing/mismatched workspace rows remain URL-secret
  and are listed for a follow-up decision.

### Option 2 — Authenticated recovery through an audited migration map

Write the approved key → owner mapping to a checked-in, reviewable artifact and read it
from the Worker to authorize legacy objects. No R2 writes.

- **Preserves owner recovery:** yes, if the map is complete.
- **Requires:** a durable code path for a finite legacy set, plus a rule for objects
  absent from the map (deny → owner loss).
- **Cost:** permanent authorization surface; not recommended unless Option 1 is refused.

### Option 3 — Quarantine legacy snapshots until ownership is proven

Deny `/api/media/` for unstamped snapshots today.

- **Removes anonymous access:** immediately.
- **Loses owner recovery:** yes, unless every object is proven first. This conflicts with
  the directive's stop condition and must not be executed as-is.

### Option 4 — Retain URL-secret behavior under an explicit security exception

No change. Document the accepted exposure with an expiry and a compensating control
(e.g., snapshots are bounded to 20 per workspace and ids are UUID-based).

- **Preserves owner recovery:** yes. **Removes anonymous access:** no.
- Only acceptable as a time-boxed exception with the owner's explicit sign-off.

**Recommendation:** Option 1, sequenced as: inventory → dry-run report → owner approval →
backfill → verification → re-run this suite with the legacy branch removed. Until that
approval exists, no legacy object is touched.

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
