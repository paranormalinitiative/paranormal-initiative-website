# Creator Studio source consolidation

Date: 2026-12-24  
Status: IMPLEMENTED / DEPLOYED / LIVE VERIFIED

## Result

Creator Studio is now maintained inside the single canonical TPI checkout:

`/Users/toddknipple/Documents/GitHub/paranormal-initiative-website/creator-studio`

The former separate Git repository at `/Users/toddknipple/Documents/StudioFlow`
is no longer used by the build, staging, verification, local Worker, or release
workflow. Existing `studioflow` route names, API identifiers, storage keys, and
bridge filenames remain intentionally preserved for browser-data and runtime
compatibility; owner-facing source labels now use Creator Studio where changed.

## Engineering changes

- Migrated the complete React/Vite/TypeScript source, public assets, worklets,
  room/RTMP companions, and package lock into `creator-studio/`.
- Updated authoritative staging to build the nested source from a detached
  worktree of this repository, twice, with tracked-input provenance and the
  maintained TPI bridge layer preserved.
- Updated release certification, release defaults, dry-run tooling, source-level
  verification defaults, active QA instructions, and current architecture docs.
- Replaced the old release asset baseline with the reproducible Creator Studio
  bundle produced by the migrated source.

## Evidence

- `npm ci --no-audit --no-fund` in `creator-studio`: PASS.
- `npm run build` in `creator-studio`: PASS.
- `node scripts/stage-studioflow-authoritative.mjs --apply`: PASS; two clean
  builds reproduced JavaScript `index-BRY3KEjQ.js` and CSS `index-DNUNZpYH.css`.
- `node scripts/stage-studioflow-authoritative.mjs --verify-only`: PASS;
  staged comparison matched all 38 integrated files.
- Notes continuity: 14/14 PASS.
- Build isolation: 7/7 PASS.
- Source provenance regression: 20/20 PASS.
- TPI launch/destination contract: 12/12 PASS.

The external folder was removed after the consolidated branch was pushed,
preflight completed, production smoke passed 10/10, and live Firefox passed
67/67. The final corrected release `rel-80643c4922eb-2f04fe79524a` is live at
100% traffic from website commit
`80643c4922eb54e7445fddfdaecf5bcbad31a12a`, with website Worker
`42230fb9-9e6c-45bc-b562-673314518152`, StudioFlow service
`65531e9d-bb3f-4f5b-bcbe-0813291be951`, and Nova service
`9b31e512-0573-44d5-b8cf-7360ce0b7743`. The final production package-boundary
gate also confirmed that `creator-studio/` source is retained in Git but is not
published as website assets. No production data, recordings, credentials, or
unrelated project folders were part of this cleanup.
