# TPI-ARCH-005 — Deployed Snapshot-Ownership Verification

Date: 2026-11-28
Status: **VERIFIED IN PRODUCTION — NO CODE CHANGE REQUIRED**

Superseded for current storage state by `TPI-ARCH-009` and for current media
authorization by `TPI-ARCH-010`. This record remains the historical proof that
the server-side stamping release was present before the metadata backfill.

Scope: deployed Worker `theparanormalinitiative`, `functions/api/[[path]].js`,
the synthetic production QA account, and one disposable QA Studio.

This directive resolves the apparent contradiction between the source tree,
which stamps new recovery snapshots with a server-generated owner, and
`TPI-ARCH-004`, whose inventory found 282 unstamped production objects
including the newest one. No backfill, metadata rewrite, deletion, quarantine,
migration, or owner-data operation was performed.

## 1. Deployed release

| Field | Verified value |
| --- | --- |
| Worker version at 100% traffic | `9586294b-d626-44e4-b6b8-1129a4b8494c` |
| Deployment created | 2026-11-28T20:14:51.053Z |
| Release id | `rel-3b6ce51da386-4166c147cbca` |
| Deployed website source commit | `3b6ce51da3866a23d26ab05408cf6f7c186c3b07` |
| Rollback version | `97f4e375-b5ec-4da0-bded-037e2319b74c` |
| Release profile | website |

Evidence used, all read-only:

- `wrangler deployments status` reports a single version at 100% traffic,
  created 2026-11-28T20:14:51.053Z.
- `.local-dev/release-deployment.json` records that same version as
  `deployedVersion` for release `rel-3b6ce51da386-4166c147cbca` with
  `sourceCommit` `3b6ce51d…`.
- `.local-dev/release-candidate/release-certification.json` binds that release
  to a `manifestDigest` equal to the deployment record's `manifestDigest`
  (`91bc0ed5…`), and lists `functions/api/[[path]].js` at 807,996 bytes with
  SHA-256 `3e5b2822…`.
- The file at commit `3b6ce51d` hashes to the identical
  `3e5b28229afe4e0cefa1ff8f17419302c9d7a6ce2e79843bf52934a217cee207`.
  The certified deployable bytes are therefore the committed bytes, and they are
  also byte-identical to `functions/api/[[path]].js` at the current
  `codex/tpi-development` head.
- The public homepage served `data-tpi-application="website"`, the canary that
  release `rel-3b6ce51da386` introduced, confirming the live deployment is that
  release and not a later unrecorded one.

### Owner-stamping code is present and reachable

- `POST /studio/workspaces/:id/snapshots` is routed at
  `functions/api/[[path]].js:288` through `requireStudioAccess` to
  `handleCreateStudioWorkspaceSnapshot`.
- That handler writes
  `customMetadata: { title, version, createdAt, ownerId: user.id, workspaceId }`
  where `ownerId` and `workspaceId` are resolved server-side from the
  authenticated session and the owned workspace row. No request field can set
  them.
- `GET /api/media/studioflow-project-snapshots/…` heads the object and, when
  `customMetadata.ownerId` is present, returns `401` anonymously, `404` to any
  other authenticated identity, and `private, no-store` to the owner. Unstamped
  legacy objects keep their previous behavior by design.

## 2. Why the inventory showed unstamped objects

The ARCH-004 capture was accurate; the inference drawn from it was not. The
stamping code simply had not reached production when those objects were
written.

| Event | Time (UTC) |
| --- | --- |
| Newest legacy snapshot upload in the ARCH-004 inventory | 2026-11-28T16:55:16Z |
| Owner-stamping commit `e8768ac8` authored | 2026-11-28T18:35:49Z |
| First release commit containing it (`9aa7d98c`) | 2026-11-28T20:07:00Z |
| Boundary release deploys Worker `97f4e375` | after 2026-11-28T20:07Z |
| Website-only canary release `3b6ce51d` deploys `9586294b` | 2026-11-28T20:14:51Z |

Every object in the inventory predates the commit that introduced stamping by
more than 1h40m, so none of them is evidence of a stale deployment. ARCH-004's
"Live drift risk" section is corrected accordingly.

## 3. Controlled synthetic production QA verification

Executed once, with the approved synthetic `qa-studioflow-*` production QA
account only. The credential file was read by the script and never printed,
logged, or committed. One Studio, one snapshot, head()-only metadata
inspection, then removal through the product's certified purge path.

Fixture: `QA-ARCH-005-SNAPSHOT-VERIFY-2026-11-28T21-04-12-562Z`,
workspace `5b3c862e-9c1d-4ff8-86e0-0b2887124934`, snapshot
`1795899854208-27f064b4-ec3a-49c9-b554-093d680a26e3`.

| Check | Result |
| --- | --- |
| Baseline snapshot prefix enumerated read-only | 282 objects |
| QA account authenticated | 200, role `member` |
| Disposable Studio created through the authenticated route | 201, version 1 |
| Recovery snapshot created through the real production route | 201 |
| Object exists (`head()`) | 2,341 bytes, `application/json`, uploaded 2026-11-28T21:04:14.311Z |
| Server-generated `ownerId` | present, equal to the server session owner |
| Server-generated `workspaceId` | present, equal to the created Studio |
| `title`, `version`, `createdAt` | present; title matches, version `1`, timestamp within the run |
| Owner media read | 200, `private, no-store`, body is the stored document |
| Owner recovery route | 200, same `snapshotId` |
| Anonymous media read | 401, `private, no-store`, "Member login required." |
| Anonymous recovery route | 401 |
| Unrelated authenticated account | **not executed — see §4** |
| Purge through the certified path | 200, `deleted.snapshots: 1` |
| Object after cleanup | no longer exists |
| Objects under the disposable Studio prefix | 0 |
| Snapshot prefix after cleanup | 282 — identical to the pre-run count |

Cleanup left exactly one product-standard tombstone: the Studio row is
`archived` with an empty title, `deleted_at` 2026-11-28T21:04:15.301Z and
version 2, which is the same soft-deleted representation every Studio deletion
produces. No object remains. The QA account's Studio row count rose by one
tombstone and returned to its prior object count.

## 4. Scope limitation

The unrelated-account refusal was **not** exercised in production. Production
holds exactly one approved synthetic identity (the QA account); the other
account is the owner's, which this directive forbids using, and every remaining
`contributors` row is a real member account whose credentials are neither
available nor authorized for testing. Creating a second production account is a
D1 write outside "using only the approved synthetic production QA account".

The unrelated-member branch is covered by the authoritative regression
`npm run verify:arch-001-media-authorization`, where an unrelated member
receives `404 workspace_not_found` and a member without entitlement receives
`403`. Closing the production gap requires the owner to approve provisioning a
second `qa-studioflow-*` member through
`scripts/qa/tpi-ops-033-qa-accounts.mjs` with its remote gates; it was not
created here.

## 5. What did not happen

- No backfill, metadata rewrite, quarantine, or R2 metadata update.
- No D1 migration, and no deletion of production D1 rows or R2 objects beyond
  the two artifacts this run created.
- No owner Studio, recording, Group, member record, entitlement, permission, or
  Nova document was read, modified, or deleted.
- No snapshot storage redesign and no key-derived authorization map.
- No application or release file changed, so no deployment was performed.
- At the time of this verification, the 282 previously unstamped objects had
  not yet been backfilled. `TPI-ARCH-009` records the later completion of that
  work, and `TPI-ARCH-010` records the strict metadata-only media boundary now
  used for every snapshot.

## 6. Reproduction notes

The verification harness was a disposable local Worker exposing only `head()`
and `list()` against the production bucket, plus a script that authenticated as
the QA account and exercised the live routes. Both were removed after the run
and are deliberately not committed, because they reference the protected
credential file. The assertions above are the reproducible part; re-running
them requires a new disposable Studio and the same read-only metadata probe.
