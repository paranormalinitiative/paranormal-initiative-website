# TPI-ARCH-006 — Active Owner Snapshot Metadata Backfill

Date: 2026-11-28  
Status: **COMPLETED — ACTIVE OWNER GROUP ONLY**

## Approved scope

The owner approved the first backfill group only:

- snapshots attached to active workspaces;
- owned by the real owner account;
- excluding the synthetic QA account;
- excluding workspaces marked deleted;
- excluding every object outside the verified manifest.

The pre-write inventory contained 282 objects. The approved group contained
20 objects across one active owner workspace. The remaining objects were not
selected.

## Procedure

The disposable control harness revalidated the complete inventory before any
write. For each approved object it:

1. read the existing R2 body;
2. recorded the original size, ETag, HTTP metadata, and custom metadata;
3. calculated a SHA-256 digest before writing;
4. re-put the identical body and original metadata;
5. added only server-derived `ownerId` and `workspaceId` metadata;
6. verified the resulting size, ETag, and ownership metadata;
7. rolled back written objects automatically if any verification failed.

No object key changed. No body bytes changed. No D1 row was written.

## Result

| Check | Result |
| --- | --- |
| Inventory before write | 282 objects |
| Approved objects | 20 |
| Objects stamped | 20 |
| Objects outside scope | unchanged |
| Final inventory | 282 objects |
| Size changes | 0 |
| ETag changes | 0 |
| Owner/workspace metadata failures | 0 |
| Anonymous live media check | 401, `private, no-store` |

The owner-read path was not exercised with the owner's personal credentials.
Ownership routing remains covered by the authorization suite, and no owner
browser session or private credential was used.

## Explicitly unchanged

The following groups remain untouched and require separate approval:

- synthetic QA-account snapshots;
- snapshots attached to workspaces marked deleted;
- every object not present in the approved active-owner manifest.

Groups, member permissions, entitlements, Studios, recordings, Nova documents,
D1 rows, and application source were unchanged.

The disposable harness, production manifest, and temporary verification files
were deleted after verification. The remaining groups must not be processed
automatically as a consequence of this completion.
