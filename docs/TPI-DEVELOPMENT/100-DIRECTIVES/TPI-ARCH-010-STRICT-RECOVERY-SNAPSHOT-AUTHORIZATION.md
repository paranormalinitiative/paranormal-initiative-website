# TPI-ARCH-010 — Strict Recovery Snapshot Authorization

Date: 2026-11-28  
Status: **DEPLOYED AND LIVE VERIFIED**

## Objective

Make the recovery-snapshot media boundary depend exclusively on server-written
ownership metadata now that the complete production snapshot population has
been stamped.

## Implementation

`GET /api/media/studioflow-project-snapshots/...` now:

1. Requires an authenticated session.
2. Reads the R2 object metadata before reading the object body.
3. Requires both `customMetadata.ownerId` and
   `customMetadata.workspaceId`.
4. Returns the object only when `ownerId` matches the authenticated account.
5. Returns `404` for missing or incomplete ownership metadata and for another
   account.
6. Returns `401` to anonymous callers and never falls through to public
   delivery.

The object key remains a locator only. It is never used as proof of ownership.
If R2 metadata inspection is unavailable, the route returns a private `501`
response instead of exposing the object.

Snapshot creation remains server-owned: the Worker writes `ownerId` from the
authenticated session and `workspaceId` from the owned Studio workspace. The
snapshot body, listing fields, restore route, retention limit, and purge
behavior are unchanged.

## Regression coverage

`verify:arch-001-media-authorization` now covers:

- owner, anonymous, and unrelated-account access;
- a key whose identity segment disagrees with metadata;
- missing ownership metadata for anonymous and authenticated callers;
- refusal before the object body is read;
- server-derived creation metadata and forged request fields;
- unchanged Studio media, Notes, Messenger, private-library, and public-media
  behavior;
- unchanged snapshot listing and owner restore behavior.

The focused suite passes 25/25. The architecture, permission, Groups,
route, theme, Nova-boundary, release-impact, and release-safety suites also
pass before production certification.

## Safety boundary

No Groups or member-permission behavior changed. No Studio, recording, Nova
document, D1 row, or R2 object was deleted. The storage metadata backfill that
preceded this repair preserved all 282 snapshot bodies, keys, sizes, and ETags.

Production completion required the normal clean-tree preflight, guarded
deployment, and isolated Firefox live acceptance.

## Production completion

| Field | Result |
| --- | --- |
| Source commit | `7d8e2abf3cd7694a94d8ba5d4e0088fdb75c6b66` |
| Release | `rel-7d8e2abf3cd7-054c68ae233a` |
| Worker version | `04f201cd-855f-46a2-b4ca-a82611d2c9c7` |
| Rollback version | `9586294b-d626-44e4-b6b8-1129a4b8494c` |
| Preflight | Tier 1 shared-API profile, 30 gates passed |
| Anonymous production smoke | 10/10 |
| Isolated Firefox production acceptance | 65/65 |
| Traffic confirmation | 100% on the new Worker |

The deployable candidate preserved the approved StudioFlow and Nova bytes.
No D1 migration ran, and no production Studio, recording, Group, member
permission, or Nova document was changed.
