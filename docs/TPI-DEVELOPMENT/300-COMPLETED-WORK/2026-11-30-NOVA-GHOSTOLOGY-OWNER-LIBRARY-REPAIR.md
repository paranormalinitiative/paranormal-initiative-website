# Nova Owner Library — Ghostology 101 Import

Date: 2026-11-30  
Status: deployed and verified

## Outcome

The Ghostology 101 course had been stored only as static website HTML, so Nova
could not list or edit it. The existing Ghostology set is now represented by 22
owner-scoped article records under Todd Wayne's contributor account:

- Ghostology 101 overview
- Ghostology 101 Lessons 01–20
- Ghostology 101 Academy introduction

The original static HTML files remain preserved as source references. The
import is additive and uses stable IDs with `ON CONFLICT DO NOTHING`, so replay
cannot overwrite later Nova edits. Steve's and Bill's article ownership rows
were not changed.

Production verification after import:

- Todd-owned article records: 53
- Todd-owned Ghostology records: 22
- Steve-owned article records: 2
- Bill-owned article records: 2

The import source is `scripts/sql/tpi-todd-ghostology-nova-import.sql`, rebuilt
by `scripts/build-todd-ghostology-migration.js`.

## Release evidence

- Release: `rel-595f910247ff-2f697554c840`
- Source commit: `595f910247ff4cf982d0a18765e7c165e4f6c198`
- Preflight: Tier 1 full profile, 38 gates passed
- Production smoke: 10/10 passed
- Website Worker: `79f9c610-8002-435c-98fa-5d069a386af3`
- Website rollback: `6c038941-e8d4-47e3-b821-e59352ff043e`
- StudioFlow Worker: `c3880bb3-0a0f-403b-aabc-4b5cfdb0bb52`
- StudioFlow rollback: `9bc5e019-701a-4a5b-bd73-d606572e877c`
- Nova Worker: `44797033-9348-4749-8d75-e62757169f62`
- Nova rollback: `bb65963a-692b-4fd9-b09a-b1e888b2b864`

The protected StudioFlow/Nova browser suites remained under the documented
maintenance lock because their application bytes were unchanged. The release
still passed the Nova ownership, boundary, publication, and protected-byte
checks, plus the full shared-platform certification profile.
