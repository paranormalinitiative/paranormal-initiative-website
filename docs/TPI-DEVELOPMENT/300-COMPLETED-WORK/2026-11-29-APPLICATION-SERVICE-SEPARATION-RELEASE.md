# Application Service Separation Release — 2026-11-29

Status: **DEPLOYED AND LIVE VERIFIED.**

This release completed the production application-package split for The
Paranormal Initiative. Website/member/Groups remains the host front door;
StudioFlow and Nova run as independent Workers with separate staged packages
and production service bindings. The website package no longer carries the
StudioFlow or Nova application files. The deployment preserved the existing
session cookie, D1 database, R2 bucket, Studio ownership, recordings, Groups,
member permissions, and Nova documents. No migration or production data repair
was part of the cutover.

## Exact release identities

| Component | Worker | Deployed version | Source/release identity |
| --- | --- | --- | --- |
| StudioFlow | `tpi-studioflow` | `6aaa813d-2dac-4c4e-b749-bba0260f9bf7` | StudioFlow source `2d48f07c64723031a056eea37ed6d611a957d076` |
| Nova | `tpi-nova` | `e6778b77-e1fd-4fb0-a966-c36e46972ece` | Website source `a114921716ba20626db9248223f810e1bd9389f8` |
| Website/member/Groups front door | `theparanormalinitiative` | `228680df-e3cf-48d1-8350-a30980056c5a` | Release `rel-a114921716ba-5b703392959a`, source `a114921716ba20626db9248223f810e1bd9389f8` |

Certification digest: `d638aa564deb6c529e84073622986828d8f57d26a80fa4b91aa54cba4f9ae6a3`.

Main Worker rollback target: `f5fa09a6-eceb-47e2-91a3-0dd766b444ea`.
StudioFlow rollback target: `24e26b76-849e-4565-99cc-137b1625b356`.
Nova rollback target: `cfc4bdb0-c618-44e9-81ec-23a408992f57`.

## What is now separated

- `lib/application-boundaries.js` is the single executable route ownership map.
- `worker-studioflow.js` owns `/studio/`, Studio APIs, Studio media/snapshots,
  Notes, and room relay paths.
- `worker-nova.js` owns `/nova/`, `/content-editor-nova/`, Paper Editor, and
  editorial/article APIs.
- Production `wrangler.toml` requires the explicit `STUDIOFLOW_SERVICE` and
  `NOVA_SERVICE` bindings; the front door fails closed with `503` if either is
  missing.
- The production website candidate excludes the StudioFlow and Nova entry
  documents, assets, and service Worker files. Local and development packages
  remain integrated for the official port-8787 workflow.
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

The guarded full preflight certified the exact candidate with 61 passing gates,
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

## Post-cutover hardening

The final coordinated follow-up release repaired the trailing-slash behavior
for the website's legacy `/nova/` alias and refreshed the Firefox acceptance
harness. The canonical-host and alias acceptance then passed **21/21** with
the authorized synthetic `qa-nova-prod` identity. The identity remains a plain
member with Contributor and Creator Studio capabilities only; it has no staff,
editorial-review, or editorial-publish authority. Its credential is stored
owner-only in `.local-dev/qa-nova-prod.json` and is never printed by the
verification tools.

The repeatable anonymous boundary monitor is
`npm run verify:application-hosts`. It checks canonical and legacy protected
routes, cross-application 404 isolation, anonymous session behavior, and the
main authentication, Messenger, notifications, and Administration boundaries.
It passed **14/14** after deployment. Legacy `/studio/` and `/nova/` aliases
remain enabled during member transition.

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
   website front door, followed by anonymous smoke and isolated Firefox. A
   live failure rolls back the website and both services as one release.
7. Record the three Worker versions and all rollback targets in a new
   completion record and update `TPI-CURRENT-DEVELOPMENT-STATUS.md`.

The website candidate does not contain duplicate StudioFlow or Nova application
bytes. The local integrated runtime is supplied by the local configuration and
the complete repository checkout; production service packages are staged and
deployed independently. This is now the maintained separation model.

## Owner-controlled policy state

Creator Incentive financial policy is **ON HOLD**. No payout amount,
percentage, schedule, approval rule, accounting behavior, or payout method is
implemented or exposed. Existing eligibility and capability foundations remain
available, while payouts remain disabled until the owner approves the policy.
