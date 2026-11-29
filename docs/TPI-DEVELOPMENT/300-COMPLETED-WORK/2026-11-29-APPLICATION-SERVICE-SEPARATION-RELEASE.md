# Application Service Separation Release — 2026-11-29

Status: **DEPLOYED AND LIVE VERIFIED.**

This release established the first production application-service boundary for
The Paranormal Initiative. Website/member/Groups remains the host front door;
StudioFlow and Nova now have independent Worker entrypoints and production
service bindings. The deployment preserved the existing session cookie, D1
database, R2 bucket, Studio ownership, recordings, Groups, member permissions,
and Nova documents. No migration or production data repair was part of the
cutover.

## Exact release identities

| Component | Worker | Deployed version | Source/release identity |
| --- | --- | --- | --- |
| StudioFlow | `tpi-studioflow` | `4f93b561-ea39-4f24-a95c-3eabbf80994c` | StudioFlow source `2d48f07c64723031a056eea37ed6d611a957d076` |
| Nova | `tpi-nova` | `43010245-dafb-4177-a1f3-214249ef888a` | Website source `729761e220cfbdf99dc0e033b9bcb63b4d537215` |
| Website/member/Groups front door | `theparanormalinitiative` | `7e4c5e05-196c-48d7-8b3f-288c9db009a1` | Release `rel-729761e220cf-ebb86048962e`, source `729761e220cfbdf99dc0e033b9bcb63b4d537215` |

Certification digest: `dcedb985ea670e11019179e4e7bdd2256e75ec5bdbd32d42e53f2b77af43f7b1`.

Main Worker rollback target: `02c7bc27-d244-42c1-8583-e4ae694a5e33`.

## What is now separated

- `lib/application-boundaries.js` is the single executable route ownership map.
- `worker-studioflow.js` owns `/studio/`, Studio APIs, Studio media/snapshots,
  Notes, and room relay paths.
- `worker-nova.js` owns `/nova/`, `/content-editor-nova/`, Paper Editor, and
  editorial/article APIs.
- Production `wrangler.toml` delegates only when the explicit
  `STUDIOFLOW_SERVICE` or `NOVA_SERVICE` binding exists.
- The service Workers use the existing D1/R2/session contract; no data move was
  performed.
- `/api/authz/context` is a versioned, server-derived, private/no-store
  authorization context for future independently deployed clients.
- StudioFlow theme tokens and microphone signal colors are application-owned;
  the active signal remains green regardless of the selected website accent.

## Permission and data audit

The release preserved the existing authorization model:

- member identity and capabilities remain server-derived by the member platform;
- Creator access still controls StudioFlow;
- Contributor/editorial capabilities still control Nova;
- Administration Center roles remain separate from editorial authority;
- Groups remains owner-only and does not grant StudioFlow, Nova, or member
  capabilities;
- Studio and Nova row ownership remains checked by the owning API;
- anonymous, authenticated-but-unauthorized, and not-found responses retain
  their existing 401/403/404 contracts;
- protected Studio/Nova media uses server-written ownership evidence and does
  not authorize from object-key names or browser state.

No D1 migration, D1 row, R2 object, recording, Studio, Group, permission,
membership, or Nova document was created, modified, or deleted by the
separation release.

## Verification evidence

The guarded full preflight certified the exact candidate with 59 passing gates,
including:

- permission matrix, Groups isolation, route inventory, theme invariants,
  Nova entry boundary, media authorization, build isolation, and service
  separation;
- complete Administration Center Firefox acceptance: 32/32;
- isolated local Firefox acceptance: 65/65;
- StudioFlow microphone and quiet-meter suites, lifecycle, ownership,
  deletion, deletion safety, Notes, Home layout, mobile, and visual suites;
- six-theme visual family: 204/204 with zero overflow, blank, broken-image,
  wrong-theme, or page-error findings;
- production D1 readiness: all required tables/columns present, no pending
  migrations;
- authoritative StudioFlow source staging: approved source commit, reproducible
  build, baseline asset hashes, and preserved integration bridges.

Live production verification then passed:

- anonymous production smoke: 10/10;
- isolated Firefox Developer Edition acceptance through the production host:
  65/65;
- new main Worker confirmed at 100% traffic.

## Future-agent operating map

1. Read `AGENTS.md`, the master authority, this release record, the runbook,
   and the StudioFlow source-to-live workflow.
2. Classify the changed surface before editing:
   - public/member/Groups: website Worker and shared authorization checks;
   - StudioFlow: authoritative StudioFlow source plus integration bridges and
     `worker-studioflow.js`;
   - Nova: Nova source, editorial entry assets, and `worker-nova.js`;
   - shared Worker/auth/D1/R2/Wrangler/release tooling: full certification.
3. Keep `wrangler.local.toml` and `wrangler.dev.toml` without service bindings;
   owner acceptance remains on `http://127.0.0.1:8787/studio/`.
4. Run the boundary suites before surface-specific checks. Do not weaken a
   permission assertion to make a release pass.
5. Commit and push before preflight. Run the maintained commands exactly:

   ```sh
   npm run release:preflight
   TPI_PRODUCTION_DEPLOY=approved npm run release:production
   ```

6. Production deployment order is StudioFlow service, Nova service, then the
   website front door, followed by anonymous smoke and isolated Firefox.
7. Record the three Worker versions and the main rollback target in a new
   completion record and update `TPI-CURRENT-DEVELOPMENT-STATUS.md`.

The website candidate currently retains protected application bytes as an
immutable fallback for local development and front-door rollback. A future
removal of those duplicate bytes requires its own certification, explicit
rollback design, and live verification; it is not a routine cleanup.
