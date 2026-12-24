# TPI Development Documentation

This directory is the authoritative index for The Paranormal Initiative development workflow. It documents the current verified state separately from the approved future architecture. A planned branch, Worker, database, bucket, or safeguard is not operational until its creation and runtime behavior have been verified and recorded here.

## Read first

1. [Standing autonomous agent authority](100-DIRECTIVES/TPI-MASTER-AUTONOMOUS-AGENT-AUTHORITY.md)
2. [Developer onboarding — READ BEFORE MODIFYING TPI](010-DEVELOPER-ONBOARDING.md)
3. [Mandatory local-to-production runbook](TPI-LOCAL-TO-PRODUCTION-RUNBOOK.md)
4. [StudioFlow source-to-live workflow](TPI-STUDIOFLOW-SOURCE-TO-LIVE-WORKFLOW.md)
5. [Project overview](000-PROJECT-OVERVIEW.md)
6. [Local development](003-LOCAL-DEVELOPMENT.md)
7. [Cloudflare development](004-CLOUDFLARE-DEVELOPMENT.md)
8. [Production deployment and approval](005-PRODUCTION-DEPLOYMENT.md)
9. [Security and permissions](007-SECURITY-AND-PERMISSIONS.md)
10. [Administration Center](008-ADMINISTRATION-CENTER.md)
11. [Testing and verification](009-TESTING-AND-VERIFICATION.md)
12. [Directive index](100-DIRECTIVES/DIRECTIVE-INDEX.md)
13. [Problems, fixes, and featured products reference](TPI-PROBLEMS-FIXES-AND-FEATURED-PRODUCTS.md)

## Official locations

- Canonical application source: `/Users/toddknipple/Documents/GitHub/paranormal-initiative-website`
- Authoritative Creator Studio source: `/Users/toddknipple/Documents/GitHub/paranormal-initiative-website/creator-studio`
- Desktop archive/research workspace: `/Users/toddknipple/Desktop/paranormal-initiative-website`
- Official GitHub remote: `git@github.com:paranormalinitiative/paranormal-initiative-website.git`

The canonical checkout is the only approved website and Cloudflare deployment
source. StudioFlow application code is authored in the separate StudioFlow
source above and integrated into the website repository with the maintained
staging script. The Desktop workspace is preserved archive/research material
and must not be synchronized, overwritten, or used for Cloudflare deployment.

## Latest verified production application release — 2026-11-28

The StudioFlow microphone selection, program-meter, and theme-independent
green-meter repair is deployed and live verified from website source
`866d7dceb6aa59cb7e419bb33a64cfb483a2e5f8` and StudioFlow source
`2d48f07c64723031a056eea37ed6d611a957d076`. Release
`rel-866d7dceb6aa-baa4d7bef88a` deployed Worker
`0994ee34-a351-4736-b0c5-e4db53ec4803` at 100% traffic; rollback is
`1d3b2dd6-02f6-4732-8fc0-d9abdf534df7`. The release passed 31 certified
preflight gates, production smoke 10/10, and isolated production Firefox
65/65. Mic volume now controls the host-facing setup, live Studio, Settings,
and program-level meters consistently across the shared StudioFlow capture
controller; raw device diagnostics remain independent so a muted program mix
does not masquerade as a disconnected device. See the
[complete audit and repair record](300-COMPLETED-WORK/2026-11-28-STUDIOFLOW-COMPLETE-AUDIT-AND-MIC-VOLUME-REPAIR.md).

## Environment status

| Environment | Current status |
| --- | --- |
| Local development | Available in the canonical checkout; use documented commands and isolated fixtures |
| `theparanormalinitiative.paranormalsomerset.workers.dev` | Verified production Worker endpoint, not development-isolated |
| `theparanormalinitiative-dev` | Implemented isolated development Worker; authenticated acceptance is available |
| `paranormalinitiative.com` | Verified production environment; protected |

The current root `wrangler.toml` remains production-bound and must not be used for development. Development uses `wrangler.dev.toml` plus `scripts/deploy-development.mjs`, which stages a sanitized asset set and runs a target preflight.

Verified development resources:

- Worker: `theparanormalinitiative-dev`
- URL: [development website](https://theparanormalinitiative-dev.paranormalsomerset.workers.dev)
- D1: `tpi_contributor_portal_dev` / `4948ecc5-35de-4782-8f6b-b07fa1782b66`
- R2: `tpi-contributor-media-dev`
- Branch: `codex/tpi-development`
- Latest verified development deployment recorded for this environment:
  `5536bcc5-8c50-4851-b6e4-4a660eb1b0fb` (not the production Worker above)

## TPI-STUDIOFLOW-037 production recovery checkpoint — 2026-10-25

The Addendum E production recovery corrected a real visual acceptance defect:
React scene context menus were present in the DOM but positioned outside the
clipped Studio rail. Source commit `eff6b69` changes only the menu positioning;
website commit `877efb3` stages the generated bundle and strengthens the
Firefox regression to require visible menus after real pointer interaction.
Worker `871c0ae7-33c5-46ae-b635-19ec3100c989` is deployed and live-verified;
rollback is `d58d7e1e-5f86-4c87-93b3-110999d200a9`. Local and live Addendum E
runs passed 20/20, with the live disposable production workspace archived.
Owner acceptance remains pending.

## TPI-STUDIOFLOW-037 Addendum E repair checkpoint — historical 2026-10-25

The current local repair corrects Scenes-panel ownership and playback
boundaries: new Studios use Intro Video → Scene 1 → Scene 2 → Outro Video;
every production item has a working context menu and non-destructive removal;
new scenes use the next available `Scene N` name; and an individual Intro
preview stop no longer advances into After Intro music. Natural Intro
completion and sequence rehearsal retain the configured production handoff.

Local Firefox verification passed the focused Addendum E suite 20/20 plus
TPI-037 20/20, Addendum C 26/26, Addendum D 10/10, TPI-028 33/33, TPI-030
25/25, TPI-031 34/34, TPI-033 26/26, TPI-034 mutation regression, TPI-035
33/33, TPI-036 28/28, and TPI-021 31/31. The guarded release preflight,
production deployment, 10/10 anonymous smoke checks, and 64/64 isolated live
Firefox checks passed. The focused Addendum E suite also passed 20/20 against
the live site using the disposable synthetic production QA account.

- Source checkpoint: recorded in `scripts/studioflow-release-baseline.json` under `creator-studio/`
- Website application checkpoint: `b1c21a085be679eb156c1c83277119c861068921`
- Production status: deployed and live-verified in Worker
  `d58d7e1e-5f86-4c87-93b3-110999d200a9`
- Rollback: `4b44e41d-7fb1-43a8-b9d9-510a90672cb0`
- Record: `300-COMPLETED-WORK/2026-10-25-TPI-STUDIOFLOW-037-ADDENDUM-E.md`

Historical verified production release (TPI-STUDIOFLOW-037 Addendum D playback
and rehearsal repair):

- Application commit: `8d46a45`
- StudioFlow source commit: `5186e28`
- Worker version: `3a9b090f-78b5-43d6-bb11-17a1ba54d41b` at 100% traffic
- Rollback: `5536bcc5-8c50-4851-b6e4-4a660eb1b0fb` (TPI-037 Addendum C)
- Acceptance: Addendum D 10/10 locally; TPI-037 20/20; TPI-028 33/33;
  TPI-031 34/34; TPI-034 mutation regression PASS; local and live Firefox
  acceptance 64/64; production smoke 10/10; release safety 17/17;
  local auth lifecycle PASS; complete isolated API/QA gate PASS;
  reproducible StudioFlow staging PASS
- Owner acceptance: pending
- Owner acceptance: pending
- Record: `300-COMPLETED-WORK/2026-10-25-TPI-STUDIOFLOW-037-ADDENDUM-D.md`

## TPI-STUDIOFLOW-037 verified production release

The Scenes panel redesign, Addendum A uniform production-button correction,
Addendum B final uniformity correction and reactive drag repair, and the
Addendum C visual-consistency and drag interaction corrections are deployed
and live-verified from source commit `d6b8f03` and website application commit
`8a954ad`. The maintained TPI-037 suite passed 20/20 and the Addendum C
acceptance suite passed 26/26 locally and against production. Production smoke
passed 10/10 and isolated Firefox live acceptance passed 64/64. Labels render
on one line with full-name tooltips, Background Music buttons show their
assigned SmartPad track color, every movable item exposes the same drag
handle, and dragging visibly repositions surrounding rows around a live
`Move here` gap that follows the pointer, with Escape cancellation and edge
auto-scroll. Dragging does not preview media and the per-Studio order
autosaves.

- Active Worker: `5536bcc5-8c50-4851-b6e4-4a660eb1b0fb`
- Rollback: `1c752f3f-8af3-461f-8082-3dd8a447fd3d`
- Owner acceptance: pending
- Record: `300-COMPLETED-WORK/2026-10-24-TPI-STUDIOFLOW-037-SCENES-PANEL-REDESIGN.md`

Prior verified production release (TPI-STUDIOFLOW-035 right navigation
cleanup and Recording & Storage consolidation):

- Application commit: `d0b1f70da86e6c5490bb89a644f07c5f50a53a1e`
- StudioFlow source commit: `60af530db1d53536975ac910b9501526c54c7600`
- Worker version: `aa9bff15-6252-4ae5-9422-17d63b99ab5a` at 100% traffic
- Rollback: `5c8e78b5-f920-4335-940f-a5e4d6df0e49` (TPI-033)
- Acceptance: TPI-035 suite 33/33; 033 round-trip 26/26; 034 mutation
  regression twice; 021 browser 31/31; 028 browser 33/33; 030 browser
  25/25; 031 music pads 34/34; 021 static 86/86; 020 playback 14/14; 020
  clips 13/13; 027 contracts 12/12; 031 overlays 12/12; release safety
  17/17; local auth lifecycle PASS; local Firefox acceptance 63/63;
  production smoke PASS; guarded live Firefox acceptance 63/63; live
  artifact verification (shell, bundle, CSS all 200 with the new panels)
- Record: `300-COMPLETED-WORK/2026-10-24-TPI-STUDIOFLOW-035-RECORDING-STORAGE-CONSOLIDATION.md`

Prior verified production release (TPI-STUDIOFLOW-034 DOM mutation repair):

- Application commit: `8d7185b`
- StudioFlow source commit: `ce7c389` (website bridge-only release)
- Worker version: `0c0a8660-21cf-47e1-ac66-98c91b26972c`
- Rollback: `7029c6c5-3994-42a1-9570-d6119a5792f3`
- Acceptance: mutation regression twice; production smoke 10/10; isolated
  Firefox production acceptance 64/64; no owner profile or production data
  mutation
- Record: `300-COMPLETED-WORK/2026-10-24-TPI-STUDIOFLOW-034-DOM-MUTATION-REPAIR.md`

Prior verified production release (TPI-STUDIOFLOW-033 configuration persistence):

- `videoClipSlots`, validated slot positions, and scalar `programOrientation`
  are repaired in the API normalizer and StudioFlow workspace bridges.
- The real API/Firefox round-trip regression passes 26/26 locally.
- Worker `5c8e78b5-f920-4335-940f-a5e4d6df0e49` is deployed and live-verified;
  rollback is `0c0a8660-21cf-47e1-ac66-98c91b26972c`.
- Live release acceptance passed 64/64 and anonymous smoke passed 10/10.
- [Configuration contract and inventory](TPI-STUDIOFLOW-WORKSPACE-CONFIGURATION.md)
- [TPI-STUDIOFLOW-033 completion record](300-COMPLETED-WORK/2026-10-24-TPI-STUDIOFLOW-033-WORKSPACE-CONFIGURATION-PERSISTENCE.md)

Historical verified production release (TPI-STUDIOFLOW-032 Background Music
and Sound Effects icon replacement):

- Worker: `theparanormalinitiative`
- Source commit: `6a1f8ad77649f1ef175a5191396d55a45141764c`
  (feature commit `02056c1`)
- StudioFlow source commit: `ce7c389d23db65bd5ebb92597695d9854d21c7ab`
  (website-only release; source unchanged)
- Worker version: `7029c6c5-3994-42a1-9570-d6119a5792f3` at 100% traffic
- Deployed: 2026-10-24
- Rollback target: `48cdb81d-efcc-4f03-8717-eaa5a51e45d5`
- Acceptance: 021 browser interactions 31/31 (two consecutive runs), 028
  browser 33/33 (two consecutive runs), 030 sound effects browser 25/25
  (two consecutive runs), 031 music pad browser interactions 34/34 (two
  consecutive runs), 021 static contracts 86/86, 020 playback 14/14, 020
  video clips 13/13, 027 contracts 12/12, 031 overlays 12/12, release
  safety 17/17, local auth lifecycle (isolated Firefox Developer Edition
  64/64), guarded live acceptance against production 64/64, live asset
  verification (pad artwork byte-identical), complete preflight, and
  guarded dry-run passed
- Approved behavior: `TPI-STUDIOFLOW-PLAYBACK-CONTRACT.md`
- Data protection: no D1 migration, R2 mutation, Crossroads mutation, or owner-browser
  storage access was performed

## Standing release authority

The operational workflow is local development, isolated tests, Firefox
Developer Edition acceptance, focused commit and GitHub push, guarded Wrangler
preflight, production deployment, live verification, and rollback on critical
failure. The owner has granted standing authority for this lifecycle when an
active directive calls for production completion. Historical records that say
an older execution was not authorized remain accurate for that execution but
do not impose a permanent release prohibition.
