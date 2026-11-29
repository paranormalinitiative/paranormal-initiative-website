# TPI-ARCH-007 — Active QA Snapshot Metadata Backfill

Date: 2026-11-28  
Status: **COMPLETED — ACTIVE QA GROUP ONLY**

## Approved scope

The second approved backfill group contained snapshots attached to active
workspaces owned by the synthetic StudioFlow QA account. Objects attached to
workspaces marked deleted and the remaining owner group were excluded.

The pre-write inventory contained 282 objects. The approved group contained
108 objects across 16 active QA workspaces.

## Procedure and result

The disposable control harness revalidated the complete inventory before any
write. For each approved object it read the body, preserved the original key,
HTTP metadata, size, ETag, and existing metadata, then re-put the identical
body with server-derived `ownerId` and `workspaceId` added.

| Check | Result |
| --- | --- |
| Inventory before write | 282 objects |
| Approved objects | 108 |
| Objects stamped | 108 |
| Active QA workspaces | 16 |
| Final inventory | 282 objects |
| Size or ETag changes | 0 |
| Write verification failures | 0 |
| Anonymous live media check | 401, `private, no-store` |

The harness verified every approved object after the write. No object key or
body bytes changed. No D1 row was written. No owner browser credentials were
used.

## Explicitly unchanged

The following remain outside this completed group:

- snapshots attached to workspaces marked deleted;
- every object belonging to the real owner account;
- every object not present in the approved active-QA manifest.

Groups, member permissions, entitlements, Studios, recordings, Nova documents,
D1 rows, and application source were unchanged. The disposable harness and
temporary manifest were deleted after verification.

The remaining workspace group requires a separate owner approval and must not
be processed automatically because this group completed successfully.
