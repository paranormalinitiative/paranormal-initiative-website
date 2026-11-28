# TPI-ARCH-004 — Legacy Recovery Snapshot Inventory and Dry-Run Protection Plan

Date: 2026-11-28
Status: **READ-ONLY INVENTORY COMPLETE / DRY-RUN ONLY / NO PRODUCTION WRITES**
Scope: production R2 `tpi-contributor-media`, prefix `studioflow-project-snapshots/`;
`functions/api/[[path]].js`; `scripts/verify/tpi-arch-001-media-authorization.mjs`

Authority: read-only task under
[`TPI-MASTER-AUTONOMOUS-AGENT-AUTHORITY.md`](TPI-MASTER-AUTONOMOUS-AGENT-AUTHORITY.md),
[`../TPI-LOCAL-TO-PRODUCTION-RUNBOOK.md`](../TPI-LOCAL-TO-PRODUCTION-RUNBOOK.md),
[`../TPI-STUDIOFLOW-SOURCE-TO-LIVE-WORKFLOW.md`](../TPI-STUDIOFLOW-SOURCE-TO-LIVE-WORKFLOW.md)
and the pending decisions in
[`TPI-ARCH-002-SNAPSHOT-OWNERSHIP-AND-GROUPS-DECISIONS.md`](TPI-ARCH-002-SNAPSHOT-OWNERSHIP-AND-GROUPS-DECISIONS.md).

This record replaces the "cannot be measured from this environment" gap in
ARCH-002 §2. It measures the legacy population, classifies it, and states what a
future backfill would require. It executes nothing: no R2 write, no D1 write, no
migration, no deletion, no quarantine.

## 0. What was performed and what was not

Performed (read-only):

- Listed every object under the production prefix with the R2 binding's
  `list({ prefix, include: ["customMetadata","httpMetadata"] })`.
- Called `head()` on **every** listed object to read its authoritative
  `customMetadata`, size, ETag and upload time.
- Ran three read-only `SELECT` statements against production D1
  (`studio_workspaces` for the 38 workspace ids found in the keys;
  `contributors` for the 2 account ids those workspaces reference).
- Reviewed the snapshot creation, listing, restore and `/api/media/` paths and
  extended the authorization suite.

Not performed:

- No object body was downloaded, no snapshot was parsed.
- No `put`, `copy`, `delete`, `lifecycle` or `lock` operation was issued.
- No R2 metadata was updated; no object was quarantined or re-keyed.
- No D1 write, schema change or migration was executed.
- No recording, Studio, Group, permission or Nova document was touched.
- No identifier, key, credential or object content is reproduced in this
  committed record. The per-object manifest stays outside the repository.

The one production-affecting action was a throwaway `wrangler dev` harness
(separate temporary directory, outside this repository) whose `fetch` handler
exposes only `list()` and `head()`; it has no write path and is not part of the
release artifact.

## 1. Measured inventory

Captured 2026-11-28 (UTC), bucket `tpi-contributor-media`, prefix
`studioflow-project-snapshots/`.

| Measurement | Value |
| --- | --- |
| Objects under the prefix | **282** |
| Pages returned by `list()` | 2 (266 + 16) |
| `head()` successes | 282 of 282 |
| Total stored size | 1,050,185 bytes (≈ 1.00 MB) |
| Object size range | 3,074 – 12,125 bytes |
| Oldest / newest upload | 2026-10-25T06:15:38Z / 2026-11-28T16:55:16Z |
| Uploads in 2026-10 / 2026-11 | 161 / 121 |
| Objects with `customMetadata.ownerId` | **0** |
| Objects with `customMetadata.workspaceId` | **0** |
| Observed metadata key set | `createdAt,title,version` on **282 of 282** |
| Distinct owning accounts | 2 |
| Distinct workspaces in keys | 38 |
| Key shape `prefix/<uuid>/<uuid>/<id>.json` | 282 of 282 (40 with a UUID account segment, 242 with the QA account's non-UUID id) |
| Snapshots per workspace | min 1, median 7, max 21 |

Breakdown by account (identified by role, not by id):

| Account | Objects | Workspaces | Snapshots of active workspaces | Snapshots of soft-deleted workspaces | Size |
| --- | --- | --- | --- | --- | --- |
| Owner account | 40 | 2 | 20 | 20 | 0.19 MB |
| Synthetic StudioFlow QA production account | 242 | 36 | 108 | 134 | 0.81 MB |

D1 cross-check (`studio_workspaces` for all 38 workspace ids):

| Check | Result |
| --- | --- |
| Workspace rows found | 38 of 38 |
| Rows soft-deleted (`deleted_at` set) / active | 21 / 17 |
| Objects whose key account segment differs from `studio_workspaces.owner_id` | **0** |
| Objects whose key workspace segment has no row | **0** |

## 2. Can ownership be proven without trusting the object key?

**No — for any of the 282 objects.** This is the central finding.

| Evidence source | Available on legacy objects | Proves ownership on its own? |
| --- | --- | --- |
| `customMetadata.ownerId` | No (absent on every object) | — |
| `customMetadata.workspaceId` | No | — |
| A snapshot table or row in D1 | Does not exist; snapshots are R2-only | — |
| Snapshot body (`workspace.id`) | Only by downloading the body, which this task forbids | Would still be object-asserted data, not server authority |
| `studio_workspaces.owner_id` | Yes, for all 38 workspaces | Proves who owns the **workspace**, not which workspace an object belongs to |
| Key segments | Yes | Never. The segments are locators. The object-to-workspace link exists only in the key |

So the strongest evidence available is **corroboration, not proof**: all 282
objects sit under a key whose workspace segment resolves to a real workspace
row, and in every case that row's `owner_id` equals the key's account segment.
That consistency is exactly what makes a backfill *reviewable*, and exactly why
it cannot be executed without the owner's approval: accepting it means accepting
the key-derived workspace association as the input to the decision.

## 3. Dry-run classification

| Class | Count | Detail |
| --- | --- | --- |
| A. Objects with server-written `ownerId` | 0 | None exist yet in production |
| B. Ownership matchable to a Studio workspace owner | 282 | Workspace row present and owner equal in all 282 cases; 128 under active workspaces, 154 under soft-deleted workspaces |
| C. Missing, conflicting or unverifiable ownership | 282 (unverifiable) / 0 (missing) / 0 (conflicting) | No row is missing and no owner disagrees, but no object is verifiable independently of its key |
| D. Require owner approval before any metadata update | 282 | Every object, because B is corroboration rather than proof |

Objects that must be reported separately and must not be guessed, reassigned,
deleted or rewritten: **the 242 objects belonging to the synthetic QA
production account**, and **the 154 objects under 21 soft-deleted workspaces**.
Both groups are recoverable only through a policy decision, because the product
has no screen that exposes them: the Studio list excludes deleted workspaces,
and the recovery route is scoped to a workspace the caller still owns.

### Live drift risk — resolved 2026-11-28

This section originally inferred from the unstamped population that production
still ran pre-ARCH-002 code. **That inference was wrong**; the correction and
its evidence are in
[TPI-ARCH-005](TPI-ARCH-005-DEPLOYED-SNAPSHOT-STAMPING-VERIFICATION.md).

The newest object in this capture was uploaded at `2026-11-28T16:55:16Z`. The
owner-stamping change was committed at `18:35:49Z` (`e8768ac8`) and first
reached production in Worker `97f4e375`, from release commit `9aa7d98c` at
`20:07Z`. Every object in this inventory therefore predates the stamping code
by at least 1h40m, and none of them is evidence of a stale deployment.

Production was subsequently verified directly: a snapshot created through the
live route carries server-generated `ownerId`, `workspaceId`, `title`,
`version` and `createdAt`, is readable only by its owner, and refuses anonymous
access. The legacy population can no longer grow, so a backfill is no longer
racing live drift; it remains blocked only on the approvals in §3 and §4.

### Retention observation

Two active workspaces hold 21 snapshots while the create handler prunes to
`STUDIO_RECOVERY_SNAPSHOT_LIMIT = 20`. This is a retention-boundary
observation, not an exposure: the extra object is unreachable through the
product's listing beyond the cap and is still owner-gated once stamped. It is
recorded for a later retention decision, not changed here.

## 4. Dry-run protection plan (non-executable)

The plan below is the approval package. Nothing in it has been run.

1. **Deploy first.** Release the owner-stamped snapshot change and verify with
   `head()` that a newly created snapshot carries `ownerId` and `workspaceId`.
   This stops the legacy population from growing.
2. **Re-measure.** Repeat the listing and `head()` pass; diff against this
   record. If the count or any owner/workspace association changed, stop and
   re-review.
3. **Build a per-object manifest** (outside the repository) with: key, size,
   ETag, uploaded, existing metadata, workspace row id, recorded owner id,
   active/deleted workspace, and the proposed `ownerId`/`workspaceId`.
4. **Split the manifest** into: active-workspace owner-account objects,
   active-workspace QA-account objects, soft-deleted-workspace objects. Each
   group needs its own approval line.
5. **Owner approval** of the manifest hash and the three groups. No group is
   implied by approving another.
6. **Execute metadata-only, byte-identical.** R2 has no metadata-only update
   through the Workers binding, so a backfill must re-put each object with its
   original body plus the original `title`/`version`/`createdAt` and the new
   `ownerId`/`workspaceId`. That requires reading each body, which is outside
   this directive. The future directive must state how bodies are read and
   prove the ETag is unchanged afterwards.
7. **Verify** per object with `head()` (metadata present, size and ETag equal
   to the recorded before-state) and spot-check owner retrieval through
   `/api/media/`.
8. **Roll back** by re-putting the recorded original metadata set (ownerId and
   workspaceId removed) per object. Bodies are never modified, so rollback is
   metadata-only, per object, and idempotent.
9. **Close the branch.** Only after every object is stamped may the legacy
   branch in `handleMediaRequest` and its `KNOWN RISK` assertion be removed.

Preconditions that must all hold for any object: workspace row exists; recorded
owner is unambiguous; body bytes unchanged; operation repeatable; rollback is
the recorded metadata set. Any object failing one precondition stays legacy and
is listed again.

**Dry-run result: 0 writes, 0 re-keys, 0 deletions.** The only output is this
classification.

## 5. Future snapshot protection (verified)

Code paths reviewed:

| Path | Authorization | Key used as identity? |
| --- | --- | --- |
| `POST /api/studio/workspaces/:workspaceId/snapshots` | `requireStudioAccess` → `getOwnedStudioWorkspace(workspace, user.id)` → server-written `ownerId`/`workspaceId` | No; the key is built from `user.id` and the resolved workspace |
| `GET /api/media/studioflow-project-snapshots/...` | `head()` `customMetadata.ownerId`; 401 anonymous, 404 unrelated, 200 owner with `private, no-store` | No; the prefix only selects the gate |
| `GET /api/studio/workspaces/:workspaceId/snapshots/:snapshotId` | `requireStudioAccess` → owned workspace → key derived from `user.id` → document identity validation | No |
| `GET /api/studio/workspaces/:workspaceId/snapshots` | owned workspace → list under the caller's own prefix | No |

`scripts/verify/tpi-arch-001-media-authorization.mjs` now also proves, by
driving the real router:

- anonymous retrieval of a stamped snapshot is refused (401) and the object
  body is **never read** (the stub records every `get`);
- an unrelated member is refused (404) and an unrelated Creator is refused
  (404) while a non-Creator is stopped by the entitlement gate (403);
- the recorded owner retrieves it (200, `private, no-store`);
- a request body carrying `ownerId`, `workspaceId` and `customMetadata` is
  ignored: the stored metadata is the server's owner and workspace, the key is
  built under the caller, and the snapshot document gains no ownership field;
- a key whose account segment names a different member does not change
  authorization (metadata wins);
- ownership is decided from `head()` before the body read, and the snapshot
  branch contains no key parsing;
- the owner's snapshot document still restores byte-for-byte, listing keeps its
  `snapshotId/title/version/createdAt/size` shape with no owner field, and the
  former behavior of unstamped objects is unchanged and still flagged as a
  known risk.

Result: **25/25 checks pass** (was 18 before this directive).

## 6. Recommended protection policy

1. **Keep server-side stamping as the only authorization source** for new
   snapshots; deploy it before any legacy action so the unstamped set stops
   growing.
2. **Leave the 282 legacy objects on URL-secret behavior** until an
   owner-approved, byte-identical metadata backfill is authorized. Do not
   quarantine them (that loses owner recovery), do not build a key→owner map in
   code (that converts a locator into a credential), and do not guess.
3. **Backfill in approved groups, never in one sweep**: active-workspace owner
   objects first, then QA-account objects, then soft-deleted-workspace objects.
4. **Treat the synthetic QA account's 242 objects as an owner decision**, not
   cleanup work: they are the majority of the legacy set and none of them is
   reachable from a product screen.
5. **Do not change Groups, team roles, member permissions, Studio ownership,
   recordings, or Nova access** to compensate for any legacy snapshot. Nothing
   in this inventory requires it.

## 7. Reproduction (read-only)

```sh
# Prefix listing and per-object metadata (binding-level, no body reads)
#   list({ prefix: "studioflow-project-snapshots/", include: ["customMetadata","httpMetadata"] })
#   head(key) for every listed key
npx wrangler r2 bucket info tpi-contributor-media        # bucket totals only

# Ownership cross-check, read-only
npx wrangler d1 execute tpi_contributor_portal --remote --json \
  --command "SELECT id, owner_id, title, deleted_at FROM studio_workspaces WHERE id IN (...);"

# Regression coverage for new snapshots
npm run verify:arch-001-media-authorization
```

`wrangler r2 object list` does not exist in the installed Wrangler (4.110.0);
the prefix must be enumerated through a binding (`list`/`head`), which is what
this record did.

## 8. Stop conditions encountered

- Production R2/D1 writes were **not** necessary for the inventory and were not
  performed.
- Ownership could not be proven independently of the key for any object; those
  objects are reported separately instead of being assigned.
- Owner recovery is preserved: nothing was denied, deleted or quarantined.
- No migration or backfill was executed.
- No StudioFlow, Nova, Groups or permission behavior changed; the only code
  change is additional regression coverage.
- No credential, private URL, object content or sensitive metadata is committed.
