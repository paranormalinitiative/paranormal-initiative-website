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
67/67. Release `rel-8a75687a3beb-55ae53b149d4` is live at 100% traffic with
website Worker `13202489-b1a0-4063-99a9-ce4cf6ddf0e2`, StudioFlow service
`741a07d4-d7f9-4d05-9f3b-b68e20771973`, and Nova service
`ff0f36d1-f89f-4d1a-badf-f8134ecf59d5`. No production data, recordings,
credentials, or unrelated project folders were part of this cleanup.
