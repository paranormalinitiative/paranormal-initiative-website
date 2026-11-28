# TPI-ARCH-001 — Application Boundary Separation for the Website, Groups, StudioFlow and Nova

Date: 2026-11-28
Status: **AUDIT COMPLETE — IMPLEMENTATION NOT STARTED**
Scope: `paranormal-initiative-website` (`codex/tpi-development`), Worker
`theparanormalinitiative`
Authority: read-only audit under
[`TPI-MASTER-AUTONOMOUS-AGENT-AUTHORITY.md`](TPI-MASTER-AUTONOMOUS-AGENT-AUTHORITY.md),
[`../TPI-LOCAL-TO-PRODUCTION-RUNBOOK.md`](../TPI-LOCAL-TO-PRODUCTION-RUNBOOK.md)
and [`../TPI-STUDIOFLOW-SOURCE-TO-LIVE-WORKFLOW.md`](../TPI-STUDIOFLOW-SOURCE-TO-LIVE-WORKFLOW.md)

## 0. What this audit did and did not do

Performed:

- Read the current Worker, API router, authorization libraries, migrations,
  release tooling, staging scripts and theme bridges.
- Inspected live repository state (`git log`, `git status`, asset hashes).
- Produced this directive only.

Not performed, and not authorized by this directive:

- No deployment, no `release:preflight`, no `release:production`.
- No D1 writes, migrations, seeds or destructive tests; no R2 writes or deletes.
- No change to member permissions, Groups behaviour, StudioFlow recordings,
  Nova documents, D1 data or R2 objects.
- No source, bundle, script or asset modification. This document is the only
  worktree change.

Evidence commands used are listed in Appendix A. Every claim below names a file
and, where useful, a line.

**Highest-priority rule for the whole migration:** authorization must not be
weakened, duplicated incorrectly, or moved into frontend-only logic. Section 5
records where it is enforced today. Section 6 records where permission is only
represented in the browser. Nothing in the target design may reduce Section 5.

## 1. Executive finding

TPI currently runs four products on **one deployable artifact**, **one asset
namespace**, **one database**, **one bucket**, **one session cookie** and **one
release pipeline**:

| Concern | Current state | Evidence |
| --- | --- | --- |
| Worker | One Worker entry for all products | `worker.js:1` imports `functions/api/[[path]].js`; `wrangler.toml` `main = "worker.js"` |
| Assets | One asset root `.` for website, StudioFlow, Nova, Nova Content Editor, Admin Center | `wrangler.toml` `[assets] directory = "."`, `run_worker_first = true` |
| API | One 14,076-line router, 319 route clauses | `functions/api/[[path]].js`, clauses at lines 84–470 |
| Database | One D1 binding `TPI_DB` for member, groups, StudioFlow and Nova tables | `wrangler.toml` `[[d1_databases]]`; migrations `0001`–`0075` |
| Storage | One R2 binding `TPI_MEDIA` for all media purposes | `wrangler.toml` `[[r2_buckets]]`; `functions/api/[[path]].js:5225` |
| Session | One host-scoped cookie `tpi_session` for all products | `lib/auth.js:5`, `lib/auth.js:13` |
| Identity | One capability resolver reused by StudioFlow, Nova and editorial | `lib/auth.js:56`, `lib/membership-entitlements.js` |
| Theme | Worker rewrites **every** HTML asset, including StudioFlow and Nova entry documents | `worker.js:13`, `worker.js:173`–`225` |
| Release | One certification and deploy for all four products | `scripts/tpi-release.mjs`, `scripts/deploy-production-guarded.mjs` |

The separation is therefore **not primarily a routing problem**. Routing can be
split in an afternoon. The load-bearing coupling is:

1. **Authorization coupling** — StudioFlow and Nova entry and their entire APIs
   are gated by the same `hasCreatorStudioAccess()` that the member platform
   owns, and Nova shares StudioFlow's gate even though Nova's own capability
   model says otherwise (§6, §10 C6–C7).
2. **Presentation coupling** — the website Worker injects theme CSS/JS into the
   StudioFlow and Nova HTML documents on every request, and the website palette
   is mapped onto StudioFlow's control-accent tokens 88 times over (§9, §10 C3,
   C8).
3. **Artifact coupling** — one asset manifest, one certification, one rollback
   version for four products; a website release certifies and can accidentally
   publish application bytes (§8, §10 C2, C11).
4. **Data coupling** — one D1 database where membership, group ownership,
   StudioFlow scenes and Nova documents share foreign keys onto `contributors`,
   and one R2 bucket where every product's prefixes coexist (§7).

Any migration that starts at routing (phase 5) will move the coupled
authorization and presentation along with it and *appear* to work while
silently duplicating permission logic. Hence the mandated order in Section 15.

## 2. Current-state inventory

### 2.1 Worker document routes

`worker.js` `fetch()` dispatches in this order (exact lines):

| Line | Route | Gate |
| --- | --- | --- |
| 327 | `/register`, `/signup`, `/sign-up`, `/members/register` (GET) | none — 302 to login |
| 330 | `/moderation`, `/moderation/`, `/moderation.html` | staff appointment `executive`/`full_administrator`/`administrator`/`moderator`, else legacy `owner`/`admin`; 403 gate page |
| 346 | `/app-assets/itc-visual-studio/ffmpeg-core.wasm` | none (public R2 object) |
| 367 | `/community-forum*` | none — 302 to `/member-home?member=1` |
| 375 | `/member-profile`, `/member-profile/` | none — serves `member-home.html` |
| 385 | `/`, `/index.html` | session-aware: signed in → 307 `/member-home`; else public page with `no-store` |
| 407 | `/api/*` | delegates to API router |
| 420 | `/itc-visual-studio*` | session required; entry document gets `MEMBER_GATE_HTML` 403 |
| 440 | `/studio`, `/studio/*` | `hasCreatorStudioAccess()`; 403 with `STUDIO_COMING_SOON_HTML` (anonymous) or `STUDIO_ACCESS_HTML` (signed in, no entitlement) |
| 456 | `/nova`, `/nova/*` | `hasCreatorStudioAccess()` — same check; 403 `NOVA_ACCESS_HTML` |
| 471 | `/internal-help-center*`, `/internal-help-center-*`, `/internal-help-center.*` | appointment `executive`/`full_administrator`/`administrator`/`moderator` or legacy `owner`/`admin`; 403 |
| 484 | `/admin-center-preview*` | `hasAdministrationCenterAccess()` (staff role, `EDITORIAL_REVIEW`, or `EDITORIAL_PUBLISH`) |
| 503–524 | `/admin-panel`, `/admin-panel/`, `/admin-panel/index.html`, `/admin-panel.html`, `/admin-panel/assets/*` | `hasAdministrationCenterAccess()`; `.html` → 307 |
| 527–553 | `/admin-advanced-settings*`, `/admin-events*`, `/teams/admin*` | `hasAdministrationCenterAccess()`; 403 |
| 556–571 | `/paper-editor`, `/paper-editor/`, `/paper-editor.html` | `hasNovaEditorialWorkspaceAccess()` (staff admin role or `CAPABILITY.CONTRIBUTOR`); 403 `CONTRIBUTOR_GATE_HTML` |
| 574–588 | `/creator-videos*` | legacy `user.role` in `owner`/`admin`/`contributor`; 403 |
| default | every other asset | none — `servePageAsset()` |

Findings in this table:

- **`/content-editor-nova/` has no Worker gate at all.** `grep -n "content-editor" worker.js` returns nothing, so `content-editor-nova/content-editor.html` and its bundle publish as ordinary public assets. `docs/TPI-DEVELOPMENT/200-AUDITS/TPI-OPS-017-BROWSER-ROUTE-ACCEPTANCE.md:347` already records the observed result as `Public → anonymous → 200`, justified because the bundle "intentionally renders only when mounted by the authenticated Paper Editor". That is an asset-exposure boundary, not an authorization boundary: Nova has two entry points with two different exposure models (`/nova/` gated, `/content-editor-nova/` unlisted-public).
- Gate HTML is generated from a **single template** (`MEMBER_GATE_HTML`, `worker.js:22`) with string replacement into `STUDIO_COMING_SOON_HTML`, `STUDIO_ACCESS_HTML`, `NOVA_ACCESS_HTML`, `ADMIN_GATE_HTML`, `INTERNAL_HELP_GATE_HTML`, `CONTRIBUTOR_GATE_HTML` (`worker.js:75`–`135`). A website copy/style change to that template changes all six products' access screens.
- `cleanUrlAssetPath()` (`worker.js:229`) special-cases `/studio` and `/nova` before the generic `.html` fallback, so the website Worker owns the clean-URL contract for both applications.

### 2.2 API routes

One handler: `functions/api/[[path]].js` (14,076 lines, 319 route clauses). Route
families and their authoritative gate helpers:

| Family | Representative routes | Gate |
| --- | --- | --- |
| Public site read | `/articles`, `/feed`, `/events`, `/news`, `/videos`, `/tpi-videos`, `/tpi-broadcasts`, `/community/posts`, `/community/categories`, `/contributors`, `/leadership/profiles`, `/teams`, `/teams/:id`, `/teams/counts`, `/teams/:id/links`, `/teams/:id/verification`, `/link-preview` | none |
| Auth | `/auth/me`, `/auth/login`, `/auth/logout`, `/auth/password-reset/*`, `/auth/verify-email/*`, `/members/register`, `/owner/bootstrap`, `/contributors/register`, `/invites/check` | none (token/route-internal checks) |
| Member self | `/me/personalization`, `/me/blocked-users`, `/me/library*`, `/me/pulse`, `/notifications*`, `/friends*`, `/uploads/*`, `/bug-reports`, `/moderation-appeals`, `/video-saves`, `/video-history` | `requireMember` |
| Member read | `/members/directory`, `/members/profile`, `/members/discover`, `/community/shared-files`, `/conversations*`, `/messenger/*`, `/live-broadcasts/:id/*` | `requireMember` |
| Contributor / editorial authoring | `/uploads/article-media`, `/articles` (POST), `/articles/:id/nova*`, `/articles/:id/metadata`, `/articles/:id/submission*`, `/articles/:id/revision/start`, `DELETE /articles/:id` | `requireEditorialWorkspaceAccess` / `requireContributorArticleAccess` |
| Editorial review | `/editorial/queue`, `/editorial/submissions/:id/*` | `requireEditorial` (`EDITORIAL_REVIEW`) |
| Editorial publish | `/editorial/publications`, `/editorial/articles/:id/publication`, `/editorial/articles/:id/publish` | `requirePublisher` (`EDITORIAL_PUBLISH`) |
| StudioFlow | `/studio/rooms*`, `/studio/production/*`, `/studio/workspaces*` (snapshots, media, duplicate, delete, restore, archive, purge, deletion-inventory), `/studio/live-broadcasts*`, `/notes*` (incl. collections, revisions, attachments, permanent-delete), `/nova*` | `requireStudioAccess` (`hasCreatorStudioAccess`) |
| StudioFlow guest relay | `/room-codes/*`, `/rooms/:roomId/guests*`, `/rooms/:roomId/status`, `/rooms/:roomId/signals` | `requireAdmin` — **not** Studio entitlement |
| Nova editorial workspace (website-side) | `/paper-editor.html` document gate plus the article/editorial APIs above | document gate separate from API gates |
| Groups (Paranormal Teams) | `POST /teams`, `PUT /teams/:id`, `POST /teams/:id/links`, `POST /teams/:id/claim`, `POST /teams/:id/verification`, `/admin/teams*` | public submit; `requireMember` + `team_members` owner/admin; `requireAdmin` |
| Administration | `/admin/*` (≈90 routes), `/invites*`, `/room-codes/*`, `/social/*` | `requireAdmin` with `mayUseAdminRoute()` allowlist, `requireExecutive`, `requireOwner`, `requireOwnerOnly`, `requireDestinationAdmin`, `requireDestinationAccess` |
| Conversation internals | `/conversations/:id/*` | `requireMember` then `requireConversationAccess()` |
| Cron-only work | event/news/video scrapers | `worker.js` `scheduled()`; manual refresh routes require `requireAdmin` |

The single-router design means route-ordering is a security surface: a
permissive pattern placed above a specific one silently shadows it. Current
ordering survives because specific paths are declared before the broader
`DELETE /articles/` and `/teams/:id` patterns, but that invariant is untested
(no route-collision regression exists — see §16).

### 2.3 Public (unauthenticated) API surface

Enumerated from the dispatch block (clauses with no `require*` wrapper):

`OPTIONS *`, `GET /auth/me`, `GET /social/oauth/:provider/callback`,
`GET /profile-style`, `POST /auth/login`, `POST /auth/logout`,
`POST /auth/password-reset/request`, `POST /auth/password-reset/confirm`,
`POST /members/register`, `POST /owner/bootstrap`, `POST /invites/check`,
`POST /contributors/register`, `GET /contributors`,
`GET /contributors/profile`, `GET /leadership/profiles`,
`GET /leadership/profiles/:slug`, `GET /media/*`, `GET /articles/reactions`,
`GET /articles`, `GET /link-preview`, `GET /feed`, `GET /feed/user`,
`GET /community/categories`, `GET /community/posts`,
`GET /community/posts/:id/comments`, `GET /comments`, `POST /comments`,
`GET /video-comments`, `GET /tpi-broadcasts`, `GET /tpi-broadcasts/:id`,
`GET /tpi-videos`, `GET /tpi-videos/:id`, `GET /tpi-channels/:slug`,
`GET /video-reactions`, `GET /events`, `GET /news`, `GET /videos`,
`GET /events/:id`, `POST /events/submit`, `POST /events/:id/rsvp`,
`GET /teams/counts`, `GET /teams`, `GET /teams/:id`, `POST /teams`,
`GET /teams/:id/links`, `GET /teams/:id/verification`,
`POST /mystic/ask`, `POST /nova/ask`.

Two schisms worth recording:

- `POST /comments` and `POST /events/submit`, `POST /events/:id/rsvp`,
  `POST /teams` are anonymous writes. That is an intentional legacy surface
  (moderated, pending-state rows) but it means "anonymous" is not read-only.
- `POST /nova/ask` is anonymous AI generation while the rest of `/api/nova/*`
  requires Studio access. The route is a distinct handler (`handleNovaAsk`), not
  the Nova document API, but the shared prefix is a naming collision that the
  split must resolve.

### 2.4 StudioFlow asset and build integration

| Item | Evidence |
| --- | --- |
| Authoritative source | `/Users/toddknipple/Documents/StudioFlow/web` (separate repository) — `AGENTS.md`, `docs/TPI-DEVELOPMENT/002-PROJECT-ARCHITECTURE.md` |
| Entry document | `studio/index.html` |
| Generated bundle | `studio/assets/index-m1zxhdyf.js`, `studio/assets/index-CrQNatsz.css` |
| Bundle hashes | JS `02f30ce4…b3a30d`, CSS `5e6aa749…3b3ca6` — both match `scripts/studioflow-release-baseline.json` `expectedAssets` |
| Approved source commit | `2d48f07c64723031a056eea37ed6d611a957d076` (baseline `source.approvedCommit`; previous `8bb4090…`) |
| Maintained TPI bridge layer (11 files) | `workspace-asset-state-bridge.js` (325), `production-lock-bridge.js` (209), `workspace-bridge.js` (815), `brand-heading-bridge.js` (42), `video-playback-reset-bridge.js` (280), `video-clip-management-bridge.js` (264), `audio-soundboard-bridge.js` (912), `backup-bridge.js` (188), `backup-core.mjs`, `navigation-bridge.js` (29), `studioflow-012-overrides.css` |
| Audio worklets | `studio/openvoicechanger-bridge-worklet.js`, `studio/voice-fx-worklet.js` |
| Inline theme adapter | `studio/index.html:8`–`40` (site palette → `--blue`, `--blue-deep`, `--bg`, `--panel`, `--panel-2`, `--line`, `--line-soft`, `--text`, `--muted`) |
| Staging tool | `scripts/stage-studioflow-authoritative.mjs` (671 lines): verifies the recorded source commit, builds twice in isolated worktrees, compares hashes, `--verify-only` by default, `--apply` writes into `./studio` only |
| Bridge tag contract | `scripts/stage-studioflow-authoritative.mjs:61`–`69` hard-codes the eight `<script>` tags and their query-string versions |
| Cache policy | `worker.js` `serveAssets()` sets `no-store` for `/studio`, `/studio/`, `/studio/index.html` |
| Release gate set | 20+ StudioFlow regressions in `scripts/tpi-release.mjs` (lines 463–584) plus `scripts/verify/tpi-studioflow-firefox-acceptance.mjs` |

Observations:

- The bridge layer is **journal quotation-front code inside the website
  repository**: `workspace-bridge.js` calls `/api/studio/workspaces*`, and
  `production-lock-bridge.js` reads the server-side `studio_production_sessions`
  row. StudioFlow therefore depends on website-owned files at runtime.
- `studio/` publishes wholesale: `.assetsignore` does not exclude it, so every
  bridge, worklet and override is a public asset.
- The staging script's maintained-file list and the `<script>` tag list are two
  parallel declarations of the same contract; they can drift (nothing asserts
  they match).

### 2.5 Nova asset and build integration

Nova has **three** surfaces and **two** build outputs:

| Surface | Path | Gate | Evidence |
| --- | --- | --- | --- |
| Nova Edit application | `/nova/` | `hasCreatorStudioAccess` | `worker.js:456`; `nova/index.html`; assets `nova/assets/index-DlfONvaX.js`, `index-DvJlMLMD.css`, `nova-vendor-react`, `nova-vendor-slides`, `AccessNotice`, `DocumentsSurface`, `SlidesSurface` |
| Nova Content Editor mode | `/content-editor-nova/` | **none** | no `worker.js` reference; `nova-app/vite.content-editor.config.ts` outputs `../content-editor-nova`; loaded by `paper-editor.js:897` |
| Nova Editorial Workspace (website page) | `/paper-editor.html` + `/paper-editor.js` | `hasNovaEditorialWorkspaceAccess` (Contributor capability or admin role) | `worker.js:556`–`571`; `paper-editor.html:506` loads `content-editor-nova-convert.js` |

Build tooling:

- `nova-app/` is the single source for both bundles: `vite.config.ts`
  (`base: "/nova/"`, `outDir: "../nova"`, manual chunks for TipTap/React/Konva)
  and `vite.content-editor.config.ts` (`base: "/content-editor-nova/"`,
  `outDir: "../content-editor-nova"`).
- Root scripts: `build:nova` and `build:content-editor-nova`
  (`package.json`), both `npm --prefix nova-app run build*`.
- `.assetsignore` excludes `nova-app/` (source never publishes) and does **not**
  exclude `nova/` or `content-editor-nova/` (outputs always publish).
- `nova/index.html` hard-codes `data-theme="cryptid"` and has **no** theme
  adapter of its own; it nevertheless receives the Worker's
  `EARLY_THEME_BOOTSTRAP` injection, so its `html[data-theme]` is driven by the
  website's `localStorage["tpiSiteTheme"]` anyway.

Nova storage: `migrations/0059_nova_core.sql` (`nova_collections`,
`nova_items`, `nova_revisions`) — every table has `owner_id TEXT NOT NULL
REFERENCES contributors(id) ON DELETE CASCADE`, and every statement in
`lib/nova.js` is owner-scoped (`WHERE id = ? AND owner_id = ?`, lines 221, 227,
255, 285, 448, 496, 508, 514, 548–549, 563, 598, 614, 646, 659, 698, 705,
713–719). Editorial linkage: `0060_article_nova_link.sql` adds
`articles.nova_item_id`; `0082`-era workflow tables are `0061`–`0064`.

### 2.6 Groups (Paranormal Teams)

The user-facing "Groups" domain is implemented as **Paranormal Teams**.

Routes (API):

| Method + path | Gate | Evidence |
| --- | --- | --- |
| `GET /api/teams` | public, approved/paginated listing | `functions/api/[[path]].js:13306` |
| `GET /api/teams/counts` | public | `:13301` |
| `GET /api/teams/:id` | public, `status = 'approved'` only | `:13280`–`13292` |
| `POST /api/teams` | **public** submission → `pending` row | `:13356` |
| `PUT /api/teams/:id` | `team_members.role IN ('owner','admin')` **or** legacy `user.role IN ('owner','admin')` | `:13431`–`13441` |
| `GET /api/teams/:id/links` | public, approved team only | `:13522` |
| `POST /api/teams/:id/links` | same owner/admin rule as `PUT` | `:13538`–`13551` |
| `GET /api/teams/:id/verification` | public | `:13579` |
| `POST /api/teams/:id/verification` | `requireAdmin` | `:436` |
| `POST /api/teams/:id/claim` | `requireMember`; rejects already-claimed teams and duplicate pending claims | `:13628` |
| `GET /api/admin/teams`, `/admin/teams/claims`, `/admin/teams/:id/history` | `requireAdmin` | `:442`–`:444` |
| `POST /api/admin/teams/claims/:id/(approve\|reject)` | `requireAdmin`; approval inserts `team_members` owner row | `:445`; `:13758` |
| `POST /api/admin/teams/:id/(approve\|reject\|status)`, `DELETE /api/admin/teams/:id` | `requireAdmin`; delete removes `team_members` rows | `:446`–`:449`; `:13794` |

Tables and migrations:

| Table | Migration | Ownership columns |
| --- | --- | --- |
| `paranormal_teams` | `0025_paranormal_teams.sql`, extended by `0036_paranormal_teams_extensions.sql` (adds `record_type`, `external_id/source`, `imported_at`, `import_batch`, `claimed_at`, `claimed_by`, `verification_status`, `verified_at`, `last_verified_at`) | `reviewed_by`, `claimed_by` → contributor ids |
| `organization_links` | `0036` | `team_id` FK |
| `team_verification_events` | `0036` | `team_id` FK, `verifier` text |
| `team_claims` | `0036` | `team_id`, `claimant_id` → `contributors(id)` |
| `team_members` | `0036` | `team_id`, `contributor_id` → `contributors(id)`, `role` default `'member'`, `UNIQUE(team_id, contributor_id)` |
| `team_imports` | `0036` | `team_id` FK, `UNIQUE(external_id, external_source)` |
| `team_edit_events` | created by `0040_paranormal_teams_management_audit.sql` (referenced at `:13508`) | `team_id`, `editor_id`, `editor_role`, `changes_json` |

Front-end surfaces: `teams/index.html`, `teams/browse.html`, `teams/find.html`,
`teams/search.html`, `teams/team.html`, `teams/add.html`, `teams/admin.html`,
`teams/teams.js`, `teams/teams.css`. Each loads its own copy of the site-theme
bootstrap (`teams/index.html:25` etc.). `teams/teams.js` contains **no** role
gating (grep for `role`/`owner`/`admin` returns nothing) — the pages rely on the
server's 403s.

Ownership findings (these are the ones that constrain the migration):

1. **`team_members` is written in exactly one place** — claim approval
   (`functions/api/[[path]].js:13758`, `INSERT OR IGNORE … role 'owner'`). There
   is no API that adds a member, changes a role, or removes a member. Therefore
   `role = 'admin'` and `role = 'member'` rows cannot be created through the
   product, and "Group administrator" / "Group member" are **schema-only**
   roles today.
2. Because of (1), every practical group edit is authorised by the **legacy
   account role bypass** `["owner", "admin"].includes(user.role)` (`:13441`,
   `:13550`), not by group ownership.
3. `POST /api/teams/:id/claim` lets any signed-in member claim any unclaimed
   team (`:13628`); approval by an administrator is the only gate. There is no
   evidence requirement enforcement in the handler.
4. Group media does not exist as a concept: no team-scoped table and no
   team-prefixed R2 keys. Groups are therefore already storage-isolated by
   omission — but also cannot host media, which the "Group boundary" must
   preserve as *currently absent*, not silently add.

### 2.7 Authentication, sessions, roles, entitlements, membership, admin checks

| Layer | Implementation | Evidence |
| --- | --- | --- |
| Session cookie | `tpi_session`, `Path=/`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Max-Age`; no `Domain` | `lib/auth.js:5`–`31` |
| Local HTTP exception | cookie is non-`Secure` only when `TPI_ENV=local && TPI_LOCAL_ONLY=1 && http && host ∈ {127.0.0.1, localhost} && port 8787` | `lib/auth.js:13`–`25` |
| Session validation | `sessions JOIN contributors`, `expires_at > CURRENT_TIMESTAMP`, `c.active = 1` | `lib/auth.js:35`–`44` |
| Staff role resolution | `staff_role_appointments` active row → `roleCode`; else `owner` stays owner, legacy `admin` → `administrator`, everything else `member` | `lib/staff-roles.js:33`–`50` |
| Admin Center roles | `owner`, `executive`, `full_administrator`, `administrator` | `lib/staff-roles.js:14` |
| Admin route allowlist | `mayUseAdminRoute(role, path, method)` — Full Administrator and Administrator have explicit deny-regexes; Executive/Owner bypass | `lib/staff-roles.js:69`–`83` |
| Capabilities | `creator`, `contributor`, `editorial_review`, `editorial_publish` | `lib/membership-entitlements.js:16`–`21` |
| Capability sources | legacy role, active `founding_memberships` class, active `member_entitlements` rows, active `creator_studio_entitlements`, explicit editorial ledger rows | `lib/membership-entitlements.js:271`–`400` |
| StudioFlow gate | `owner`/`admin` → true; `effectiveStaffRole === 'executive'` → true; else `CAPABILITY.CREATOR` | `lib/auth.js:56`–`73` |
| Nova Edit gate | same function | `worker.js:456` |
| Nova editorial workspace gate | admin role **or** `CAPABILITY.CONTRIBUTOR` | `worker.js:284`–`296` |
| Editorial review / publish | explicit ledger-only capabilities; never implied by membership or admin | `functions/api/[[path]].js:6165`, `:6485`; `lib/editorial-workflow.js` |
| `/api/auth/me` flags | returns `adminAccess`, `creatorStudioAccess`, `novaEditorialWorkspaceAccess`, `editorialReviewAccess`, `educationLeadershipAccess`, `staffIdentity`, `foundingMembership`, `leadershipDistinctions`, `boardMembership` | `functions/api/[[path]].js:1136`–`1185` |
| Owner-only mutations | Creator Studio access grant/revoke require `role === 'owner'` | `functions/api/[[path]].js:146`–`147`, `:12590` |
| Same-origin mutation guard | `sameOriginMutationAllowed` used in 25 places (e.g. `:9070`) — not a global middleware | `grep -c` = 25 |

`FEATURE_AVAILABILITY` in `lib/membership-entitlements.js:109`–`116` is **all
`false`** while `/nova`, `/nova/` documents and StudioFlow Notes are live. The
`describeCapabilities().available` flags therefore cannot be used as gates and
must not be treated as the current access model.

## 3. Protected permission matrix

This matrix is the **protected baseline**. Every "Denied" cell is a regression
test obligation. "Conditional" states the exact rule that must survive.

Notation: ✅ allowed · ⛔ denied · ◐ conditional (rule given). "Legacy role"
means `contributors.role`; "capability" means the server-resolved set.

### 3.1 Website, member platform and Groups

| Actor | Public website pages | Community feed read / write | Messenger | Member library (private) | Groups directory (approved) | Group submission | Group edit / links | Group claim | Group approve / verify |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Anonymous | ✅ | ✅ read / ⛔ write (except `POST /comments`, `POST /events/submit`, `POST /events/:id/rsvp` which are anonymous moderated writes) | ⛔ | ⛔ | ✅ | ✅ creates `pending` row | ⛔ | ⛔ (401) | ⛔ |
| Member | ✅ | ✅ | ✅ own conversations only | ✅ own objects only | ✅ | ✅ | ⛔ unless `team_members` owner/admin | ✅ own claim, unclaimed team only | ⛔ |
| Contributor | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ⛔ unless `team_members` owner/admin | ✅ | ⛔ |
| Creator | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ⛔ unless `team_members` owner/admin | ✅ | ⛔ |
| Group member | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ⛔ (no edit path exists today) | ✅ | ⛔ |
| Group administrator | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ◐ `team_members.role='admin'` — **no API creates this state** | ✅ | ⛔ |
| Group owner | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ when a `team_members.role='owner'` row exists (only created by claim approval) | ✅ | ⛔ |
| Staff (Moderator) | ✅ | ✅ + moderation status on posts/comments | ✅ | ✅ | ✅ | ✅ | ⛔ *except* legacy role bypass if the account also has `role='owner'/'admin'` | ✅ | ⛔ |
| Administrator (Administrator / Full Administrator / Executive / Owner) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ (legacy role bypass + `/admin/teams/*`) | ✅ | ✅ (`requireAdmin`) |

Notes that the migration must not silently "fix":

- The legacy role bypass at `:13440` is *not* a Group permission; it is an
  account-level override. Removing it is a behaviour change that requires owner
  approval and a replacement grant path.
- `PUT /api/teams/:id` mutates team profile fields and writes
  `team_edit_events`; it cannot change `status`, `claimed_by`,
  `verification_status` or ownership. Preserve that field boundary.

### 3.2 StudioFlow, Nova and administration

| Actor | StudioFlow document + `/api/studio/*` | StudioFlow guest relay `/api/rooms/*` | Nova Edit `/nova/` | Nova documents `/api/nova/*` | Nova editorial `/paper-editor` | Article authoring `/api/articles/*` | Editorial review | Editorial publish | Admin Center / `/api/admin/*` | Internal Help Center | Moderation surface | Release / deploy |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Anonymous | ⛔ 403 gate | ⛔ | ⛔ 403 gate | ⛔ 401 | ⛔ 403 | ⛔ 401 | ⛔ | ⛔ | ⛔ 403 | ⛔ 403 | ⛔ 403 | ⛔ |
| Member | ⛔ 403 (`STUDIO_ACCESS_HTML`) | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Contributor | ⛔ (no Creator capability) | ⛔ | ⛔ **(current behaviour; see R4)** | ⛔ | ✅ | ✅ own articles | ◐ only with ledger `editorial_review` | ⛔ | ◐ only with `EDITORIAL_REVIEW` / `EDITORIAL_PUBLISH` for the shell | ⛔ | ⛔ | ⛔ |
| Creator | ✅ | ⛔ (relay is admin-only) | ✅ | ✅ own items only | ⛔ (no Contributor capability) | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Group member | same as their account actor | ⛔ | same | same | same | same | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Group administrator | same as their account actor | ⛔ | same | same | same | same | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Group owner | same as their account actor | ⛔ | same | same | same | same | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Staff (Moderator) | ⛔ (moderator is not an Admin Center role) | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ (Admin Center denies moderators; `/moderation` allowed) | ✅ | ✅ `/moderation` + `/api/moderation/*` | ⛔ |
| Administrator | ✅ (owner/admin/executive) | ✅ (`requireAdmin`) | ✅ | ✅ | ✅ (admin-role path) | ✅ any article (manager path) | ◐ ledger capability, never implied by role | ◐ ledger capability | ✅ subject to `mayUseAdminRoute` | ✅ | ✅ (Admin Center roles) | ✅ Owner/Executive by workflow authority |

Locked cells that must be proven by a test *before* any route moves:

- Contributor ⇏ StudioFlow, Creator ⇏ Nova editorial, Creator ⇏ editorial
  review, Administrator ⇏ editorial review/publish (capability is
  ledger-only), Moderator ⇏ Admin Center, Member ⇏ anything privileged.
- Cross-account: a Creator must not read/write another Creator's
  `studio_workspaces`, `studio_media_assets`, `studio_notes`, `studio_note_*`,
  or `nova_items`. A Contributor must not read/write another Contributor's
  `nova_items` or `articles`.

## 4. Protected Groups boundary

The following must remain **owned by the regular member platform** and must not
move into StudioFlow, Nova, or a new application:

Routes — `/api/teams*`, `/api/admin/teams*`, `/teams/*` documents, and the
`/teams/admin*` document gate.

APIs — listing, counts, single-team read, submission, update, links read/write,
verification read/write, claim submit, claim review, team approval/rejection,
status change, delete, team history, and the `team_edit_events` audit write.

Tables — `paranormal_teams`, `organization_links`, `team_verification_events`,
`team_claims`, `team_members`, `team_imports`, `team_edit_events`. These tables
are member-platform data. No StudioFlow or Nova migration may add columns, FKs
or triggers to them, and no application-owned D1 database may contain a copy.

Migrations — `0025`, `0036`, `0040` (management audit) and every
`scripts/build_paranormal_teams_*` / `scripts/generate_paranormal_teams_rehearsal_sql.py`
artifact. Group schema changes go through the member-platform owner only.

Media — Groups have **no** R2 namespace today (verified: no `team`/`group`
prefix in `functions/api/[[path]].js` R2 key construction). That absence is
part of the boundary: a future Group media feature must be designed as a
member-platform feature with its own prefix, not bolted onto StudioFlow's
`studio-media/` or a Nova bucket.

Behavioural invariants — public reads only ever return `status = 'approved'`
(`:13280`, `:13286`, `:13546`); anonymous submission always lands `pending`;
claim review and verification are `requireAdmin`; a group's edit path never
changes `status`, ownership, or verification; `team_members` remains writable
only by claim approval and team deletion until an explicit, audited membership
API is authorised.

## 5. Where permissions are enforced server-side (authoritative)

Single choke point: `getSessionUser()` (`lib/auth.js:35`) → cookie → D1 session
row → active contributor. Every privileged handler goes through one of:

| Helper | File:line | Enforces |
| --- | --- | --- |
| `requireMember` | `functions/api/[[path]].js:12540` | any active session |
| `requireContributor` | `:12520` | `CAPABILITY.CONTRIBUTOR` |
| `requireContributorOrStudio` | `:12533` | Contributor **or** `hasCreatorStudioAccess` |
| `requireAdmin` | `:12546` | `effectiveStaffRole` + `mayUseAdminRoute` |
| `requireExecutive` | `:12555` | role ∈ {owner, executive} |
| `requireOwner` | `:12582` | role ∈ {owner, executive} |
| `requireOwnerOnly` | `:12590` | role === owner |
| `requireModeration` | `:12563` | role ∈ {owner, executive, full_administrator, administrator, moderator} |
| `requireStudioAccess` | `:12573` | `hasCreatorStudioAccess` |
| `requireEditorialWorkspaceAccess` | `:5774` | admin manager role **or** `CAPABILITY.CONTRIBUTOR` |
| `requireContributorArticleAccess` | `:5784` | capability/manager **and** per-article destination/leadership check |
| `requireEducationLeadership` | `:5802` | `hasEducationLeadershipAccess` |
| `requireEditorial` | `:6165` | `EDITORIAL_REVIEW` |
| `requirePublisher` | `:6485` | `EDITORIAL_PUBLISH` |
| `requireDestinationAdmin` / `requireDestinationAccess` | `:1120`, `:1128` | admin / destination management |
| `requireConversationAccess` | `:11691` | conversation membership |
| Document gates | `worker.js:440`, `:456`, `:471`, `:484`, `:503`, `:527`, `:556`, `:574` | entry-document + direct-asset protection for each surface |
| Ownership scoping (not a helper) | `functions/api/[[path]].js` `owner_id = ?` clauses (StudioFlow `:9059`, `:9108`, `:9129`, `:9181`, `:9196`, `:9413`, `:9420`; Notes `:8350`–`:8724`; Nova `lib/nova.js:221`–`:719`) | per-row tenancy |
| Media authorization | `:5225`–`:5240` (`messenger/` and `private-library/` require session and per-object ownership/participant proof) | object-level |
| Studio media authorization | `:9119`–`:9151` (workspace ownership + `studio_media_assets.owner_id`) | object-level |

This is the property that must survive separation: **every** privileged read and
write resolves identity from the session cookie and re-derives authority on the
server, per request, with per-row ownership in the query.

## 6. Where permission is only represented in frontend code

These are navigation/affordance representations. They are not authorization,
but they are risk surfaces for the split because they encode the permission
model a second time.

| Location | What it encodes | Risk |
| --- | --- | --- |
| `member-shell.js:588`–`640` `setupRoleGatedNav()` | hides `[data-admin-only]`, `[data-moderator-only]`, `[data-contributor-only]`, `[data-nova-editor-only]`, `[data-studio-only]`, `[data-coming-soon]`; derives `canUseAdminPanel`, `canUseContentEditor`, `canUseCreatorStudio` | Re-implements the role/capability matrix in the website shell. Uses server flags (`adminAccess`, `novaEditorialWorkspaceAccess`, `creatorStudioAccess`) with legacy-role fallbacks (`role === "owner"`, `"admin"`, `"contributor"`). A split must keep the *hints* and drop the *fallbacks*, or StudioFlow nav breaks for capability-only accounts. |
| `admin-center.js:57`–`58` | `executiveToolsAllowed` = role is `owner` or `executive` | UI-only; server re-checks `requireExecutive`/`requireOwner`. Belongs to the member platform, not to a new app. |
| `member-login.js:632`, `:682`, `:699` | `canChangeLeadershipAccess = currentUserRole === 'owner'`; disables role `<option>`s | UI-only; server enforces `requireOwnerOnly`. |
| `admin-center-preview/assets/*.js` | section visibility, `PARTIALLY IMPLEMENTED` markers, "not connected" stubs | Presence of a stub must never be read as a permission. |
| `paratube.html:25`, `news.html:25`, `teams/*.html:24–25`, `help-center.js:29`, `member-shell.js:15`, `includes.js:6` | theme bootstrap from `localStorage["tpiSiteTheme"]` | Not permission — but it is six independent copies of a presentation contract (§9). |
| `studio/production-lock-bridge.js` | gates the local MediaRecorder on an active server-side `studio_production_sessions` row | **Correct** pattern: client gate backed by authoritative server state. Keep it. |
| `studio/*-bridge.js`, `studio/navigation-bridge.js` | UI augmentation, no authorization | These files will move with StudioFlow. |

Notably absent: `teams/teams.js` has **no** role logic (grep returned nothing),
so Groups relies entirely on server 403s — the cleanest existing example of the
desired model.

## 7. D1 / R2 ownership and media boundaries

### D1 (binding `TPI_DB` → `tpi_contributor_portal`)

78 files under `migrations/` (`0001`–`0075`, plus `0002_article_type.sql`,
`004_events.sql`, and the `0010_legacy_conversion_chunks/` directory). Domain
ownership as currently *implemented*:

| Domain | Tables | Migrations |
| --- | --- | --- |
| Identity / mrmbership | `contributors`, `sessions`, `email_verifications`, `password_reset*`, `member_personalization`, `contributor_profiles`, `member_access_controls`, `member_notifications`, `member_contact_fields`, `founding_memberships`, `founding_membership_history`, `member_entitlements`, `creator_studio_entitlements`, `creator_partnership_memberships`, `staff_role_appointments`, `member_restrictions`/moderation tables | `0001`, `0002`, `0006`, `0016`–`0018`, `0026`–`0028`, `0047`–`0050`, `0058`, `0071`, `0072`, `0075` |
| Community | `community_*`, `comments`, `article_reactions`, `video_*` | `0003`–`0005`, `0008`, `0011`, `0013`–`0015`, `0032`–`0034`, `0041`–`0046`, `0065`, `0069` |
| Groups | `paranormal_teams`, `organization_links`, `team_verification_events`, `team_claims`, `team_members`, `team_imports`, `team_edit_events` | `0025`, `0036`, `0039`, `0040` |
| StudioFlow | `studio_rooms`, `studio_room_codes`, `studio_room_guests`, `studio_room_signals`, `studio_workspaces`, `studio_number_allocations`, `studio_production_sessions`, `studio_media_assets`, `studio_note_collections`, `studio_notes`, `studio_note_revisions`, `studio_note_attachments`, `live_broadcasts` (shared), `tpi_broadcast*` (shared) | `0023`, `0024`, `0049`, `0051`–`0057` |
| Nova | `nova_items`, `nova_collections`, `nova_revisions`, `articles` (shared with editorial) | `0059`–`0064` |
| Operations | `site_settings`, `admin_audit_logs`, `scraper_runs`, `events`, `news_articles`, `videos`, `social_destination_connections`, `personal_*` | `0004`, `0029`–`0031`, `0035`, `0047`, `0073`, `0074` |

Cross-domain couplings inside D1 (each is a migration hazard):

- Every StudioFlow and Nova table declares
  `owner_id … REFERENCES contributors(id) ON DELETE CASCADE`. A member-platform
  delete cascades into scenes and documents.
- `live_broadcasts` is written by StudioFlow (`0053` adds
  `studio_workspace_id`, `production_session_id`) **and** read by website
  surfaces (`tpi-broadcasts` routes), so it is a genuinely shared table, not a
  StudioFlow table.
- `articles` is written by the website editorial surface and linked to Nova via
  `nova_item_id`; Nova ownership is then checked against `articles.created_by`
  (`functions/api/[[path]].js:5923`, `:6036`, `:6103`, `:6138`).
- One `site_settings` table holds behaviour flags consumed across domains
  (`getSiteSettings`, `:12598`).

### R2 (binding `TPI_MEDIA` → `tpi-contributor-media`)

Key prefixes observed in code: `private-library/`, `messenger/`,
`community-media`/`community-content`/`community`, `articles`, `profiles`,
`studio-media/`, `studio-notes/`, `studioflow-*` (broadcast/room/snapshots/
browser), `nova-document`, `apps/itc-visual-studio/ffmpeg-core.wasm`.

The generic reader `handleMediaRequest` (`:5225`) is **public except** two
prefixes:

- `messenger/…` — session + `hasMessengerMediaAccess` participant proof.
- `private-library/…` — session + `customMetadata.contributorId === user.id`.

`studio-media/{userId}/{workspaceId}/{assetId}` and
`studio-notes/{userId}/{noteId}/{attachmentId}` are written with
`ownerId` custom metadata (`:9088`, `:8685`) but are **not rejected** by the
generic reader, so a known key is served without a session. Keys embed two UUIDs,
so this is unguessable-URL security rather than authorization. The legitimate
read path is ownership-checked (`:9119`); the generic path is a parallel door that
the split must close or explicitly re-document.

## 8. Release manifests, protected-byte guards, staging scripts, rollback

| Control | Implementation | Behaviour |
| --- | --- | --- |
| Impact profiles | `scripts/release-impact.mjs` | `website` \| `shared-api` \| `studioflow` \| `admin-center` \| `full`; cannot be *lowered*, only raised |
| Full-platform escalation | `FULL_PATTERNS` (`:40`–`:62`) | `migrations/`, `lib/auth*`, `lib/staff-roles*`, `worker.js`, `wrangler.*`, `package*.json`, `.assetsignore`, `nova/`, `nova-app/`, release tooling, Nova/Admin verifiers |
| StudioFlow profile | `STUDIOFLOW_PATTERNS` | `studio/`, `scripts/verify/tpi-studioflow-*`, `scripts/studioflow-*` |
| Protected application bytes | `PROTECTED_APPLICATION_PREFIXES` (`:19`) = `studio/`, `nova/`, `content-editor-nova/`, `admin-center-preview/`; `protectedApplicationDifferences()` | A release compares previous vs current asset manifests (`bytes:sha256`) and refuses/forces verification when protected bytes changed without a source change |
| Maintenance lock | `scripts/tpi-release.mjs` "Protected application maintenance lock" | StudioFlow/Nova browser acceptance is not reopened merely because a website document changed |
| StudioFlow provenance | `scripts/stage-studioflow-authoritative.mjs` | Builds the exact `approvedCommit` twice in isolated worktrees, requires identical trees, compares to baseline hashes, `--verify-only` default |
| Certify-once deploy | `scripts/tpi-release.mjs` | `preflight`/`certify` stage one immutable candidate + `release-certification.json`; `deploy` re-verifies commit, branch, GitHub parity, dependency locks, tooling, manifest digest and every file hash, then deploys **those** bytes |
| Deploy guard | `scripts/deploy-production-guarded.mjs` | Requires branch `codex/tpi-development`, clean tree, exact GitHub parity, production config strings, forbidden dev values; `--candidate` deploys certified bytes only |
| Deploy authorization | `TPI_PRODUCTION_DEPLOY=approved` | Absent → no upload |
| Rollback | `scripts/tpi-release.mjs:591`, `:684`, `ensureCloudflareAccess()` | Captures the active production version **before** deploy; on critical post-deploy failure runs `wrangler rollback --version-id … --name theparanormalinitiative`; records `rollbackVersion` in `.local-dev/release-deployment.json` and `.local-dev/release-preflight.json` |
| Production schema readiness | `scripts/verify/tpi-studioflow-137-production-schema.mjs` | Read-only live check for required tables before deploy |
| Live acceptance | `scripts/verify/tpi-studioflow-firefox-acceptance.mjs` + website smoke | Isolated disposable Firefox Developer Edition profile |

Current limitation for this migration: **rollback is whole-Worker.** There is
one deployed Worker version, so rolling back StudioFlow also rolls back
website, Groups and Nova, and vice versa. Independent rollback does not exist
today and cannot exist until the deploy units are independent (phase 6).

## 9. Shared theme bridges and CSS variables

### Website token layer

`style.css:6` defines the design system on `:root` with the *legacy* accent
names still in use: `--purple-50…900`, `--accent`, `--accent-hover`,
`--accent-muted`, `--accent-border`, `--accent-glow`, `--text-primary`,
`--bg-*`, `--border-*`, `--gradient-*`, `--shadow-*`. Theme overrides:
`html[data-theme="seance"]` (`style.css:91`), `"cosmic"` (`:133`), `"asylum"`
(`:175`), `"fieldops"` (`:217`), `"gothicnight"` (`:259`); `cryptid` is the base
`:root`.

Theme selection is written in **seven** independent places:
`worker.js:13` (server bootstrap), `includes.js:6`, `member-shell.js:15`,
`help-center.js:29`, `paratube.html:25`, `news.html:25`, and one inline copy in
each of the eight `teams/*.html` documents.

### Server-injected bootstrap (applies to every HTML asset)

`worker.js:13`–`21` injects `<style data-tpi-theme-bootstrap>` plus a script
that reads `localStorage["tpiSiteTheme"]` and sets `html[data-theme]`. In
`serveAssets()` (`:173`–`:225`) this is inserted into **any** HTML response that
lacks the marker — including `/studio/index.html` and `/nova/index.html`. In
local/dev it additionally injects `LOCAL_REQUEST_GUARD` (`:142`, `:194`) and
`DEVELOPMENT_BANNER` (`:203`).

### StudioFlow token layer

`studio/index.html:8`–`40` maps the six site palettes onto StudioFlow's own
tokens. There is **no** semantic separation: the site accent becomes
StudioFlow's `--blue`.

| Site palette | `--blue` | `--deep` | `--bg` |
| --- | --- | --- | --- |
| cryptid | `#4bb263` | `#257e37` | `#1a221e` |
| seance | `#d46a7e` | `#5e0d1c` | `#120c1f` |
| cosmic | `#3fcfe6` | `#0e93aa` | `#0d0c28` |
| asylum | `#f39c1a` | `#b06e05` | `#1e1e1e` |
| fieldops | `#6db8e8` | `#3576a3` | `#0a0c10` |
| gothicnight | `#d0a4fd` | `#8b46cc` | `#0e0a1a` |

Consumption: **88** `var(--blue)` uses and 2 `var(--blue-deep)` in
`studio/assets/index-CrQNatsz.css`; 9 more in
`studio/studioflow-012-overrides.css` (lines 139, 724–725, 873, 1051, 1087,
1172, 1195, 1209). Fixed semantic colors already exist inside the bundle:
`#22c55e` ×3, `#ef4444` ×2, `#eab308` ×2, `#f59e0b` ×1, `#dc2626` ×1,
`#10b98126` ×1.

Consequence: the *meter/status* semantics were repaired per element
("theme-independent green signal fill", recorded in
`scripts/studioflow-release-baseline.json` `description`), but the *control
accent* is still fully theme-derived. A new site theme, or a change to the
seance rose, retints 88 StudioFlow controls with no gate to catch it.

### Nova token layer

`nova/index.html:2` hard-codes `data-theme="cryptid"`. No Nova theme adapter
exists. Its HTML still receives the Worker bootstrap, so the theme attribute is
nevertheless overwritten from website `localStorage`; the built CSS
(`nova/assets/index-DvJlMLMD.css`) does not consume the website's `--accent`
family. Nova is therefore *accidentally* decoupled from the palette but
*still* coupled to the injection.

## 10. Exact coupling points where a website change can affect StudioFlow or Nova

Each entry names the mechanism and the concrete failure mode.

- **C1 — Single Worker entry.** `worker.js:1` → `functions/api/[[path]].js`.
  Any router edit can change StudioFlow/Nova API behaviour; any Worker crash
  takes down all four products.
- **C2 — Single asset root.** `wrangler.toml` `[assets] directory = "."` with
  `run_worker_first = true`. Adding a top-level file can publish it; `.assetsignore`
  is the only filter, and it excludes `nova-app/` and `admin-center-app/` but
  not `studio/` sources.
- **C3 — Worker rewrites application HTML.** `worker.js:173`–`:225` injects
  `EARLY_THEME_BOOTSTRAP` into `/studio/index.html` and `/nova/index.html`; a
  bug in the injected CSS/JS (or in the `body === html` branch at `:203`)
  breaks both applications while the website still renders.
- **C4 — Application gate pages are website templates.**
  `worker.js:75`–`:135` derives Studio/Nova/Admin/Help/Contributor 403 pages
  from `MEMBER_GATE_HTML` by string replacement. Changing gate copy, or the
  `coming-soon-pill` markup, alters StudioFlow and Nova access screens.
- **C5 — One session cookie.** `lib/auth.js:5`, `:13`. `Path=/`, no `Domain`.
  Any cookie attribute change, `SameSite` change, or local HTTP exception edit
  affects all four products simultaneously; moving an app to a subdomain
  silently signs users out.
- **C6 — StudioFlow and Nova share one gate.** `worker.js:440` and `:456` both
  call `hasCreatorStudioAccess` (`lib/auth.js:56`). A change to the Creator
  capability — or to the legacy `owner`/`admin` short-circuit — changes Nova
  Edit access too.
- **C7 — Entitlement tables drive StudioFlow and Nova.** Editing
  `CAPABILITY_SETS`, `MEMBERSHIP_CLASSES`, `legacyRoleCapabilities`, or
  `resolveMemberEntitlements` (`lib/membership-entitlements.js`) changes
  StudioFlow entry, Nova entry, and editorial authoring in one commit.
- **C8 — Website palette is StudioFlow's accent.** `studio/index.html:8`–`40` +
  88 `var(--blue)` uses. A palette change in `style.css` / the theme map
  restyles StudioFlow controls and can push contrast below readable on dark
  panels.
- **C9 — Nova receives website theme injection.** `worker.js:173` into
  `nova/index.html`, which declares `data-theme="cryptid"` (`nova/index.html:2`).
  Website `localStorage` mutates a Nova document attribute.
- **C10 — One certification and deploy.** `scripts/tpi-release.mjs`. A website
  change and a StudioFlow change cannot ship independently; a failed StudioFlow
  gate blocks website fixes and vice versa.
- **C11 — Protected-byte guard spans all apps.** `release-impact.mjs:19`
  compares `studio/`, `nova/`, `content-editor-nova/`, `admin-center-preview/`
  in every release manifest; a website release therefore hashes (and can fail
  on) application bytes.
- **C12 — StudioFlow staging writes into the website repo.**
  `scripts/stage-studioflow-authoritative.mjs` writes `studio/` and hard-codes
  bridge `<script>` tags (`:61`–`69`). A website-side bridge rename breaks the
  next StudioFlow stage.
- **C13 — One R2 bucket, prefix-only separation.** `functions/api/[[path]].js:5225`.
  A change to the generic media reader changes who can fetch `studio-media/`,
  `nova-document`, `community-media`, etc.
- **C14 — One D1 database with cross-domain FKs.** `contributors` is the parent
  of `studio_*` and `nova_*`; `live_broadcasts` and `articles` are shared.
- **C15 — Website shell knows about applications.**
  `member-shell.js:588`–`640` computes Studio/Nova/Admin nav visibility, with
  `role === "contributor"` and `role === "owner"` fallbacks.
- **C16 — One gate template for six products.** `worker.js:22`–`135`.
- **C17 — One router for four API domains.** 319 clauses; route order is a
  security surface and there is no collision test.
- **C18 — Website cron/scrapers share the runtime.**
  `worker.js:597` `scheduled()` scrapes events, news and videos every 6 hours in the
  same isolate that serves StudioFlow and Nova.
- **C19 — StudioFlow guest relay is admin-gated.**
  `functions/api/[[path]].js:266`–`274` uses `requireAdmin`, while all other
  StudioFlow routes use `requireStudioAccess`. A Creator holding a Studio
  cannot mint guest tokens; an Administrator without a Studio can.
- **C20 — Declarative availability contradicts enforcement.**
  `lib/membership-entitlements.js:109` sets every `nova_*`/`studioflow_*`
  availability to `false` while `/nova` is live.

## 11. Target boundaries

### 11.1 Regular website

Owns: public documents, marketing/education/field-research content, article
*reading* and published-article rendering, events/news/video public surfaces,
public contributor and leadership profiles, login/registration UI, password
recovery, site theme selection UI, and the public parts of the Groups directory.

Does **not** own: any capability decision, any Group mutation, any StudioFlow or
Nova asset, any application entry document, or any theme injection into an
application document.

### 11.2 Groups and member platform (the authorization authority)

Owns: identity, sessions, password/email verification, `contributors`,
roles/appointments, entitlements and capabilities, community feed, messenger,
member library, notifications, moderation and appeals, Administration Center,
Internal Help Center, and **all** of Groups (routes, APIs, tables, migrations,
audits, and any future Group media namespace).

Publishes one **authorization contract** (§12) consumed by every other domain.

### 11.3 StudioFlow

Owns: `/studio/` entry document, its bundle, its bridges/worklets/overrides, its
release baseline and staging pipeline, `studio_*` tables, `studio-media/` and
`studio-notes/` object prefixes (or its own bucket), the production-session
lock, and its own theme adapter.

Consumes: the authorization contract only. It must never read
`contributors.role` directly, never mint guest tokens through the website's
admin concept, and never be restyled by the website.

### 11.4 Nova Editorial Workspace

Owns: `/nova/` (Edit application), `/content-editor-nova/` (editor mode, gated
like `/nova/`), `/paper-editor.html` + `paper-editor.js` (editorial workspace)
once the workspace page moves out of the website root, `nova_*` tables, article
ownership *for editorial purposes*, editorial review/publish workflow, and the
published-article snapshot boundary.

Boundary decision required from the owner (see §20 Q2): whether the *published*
Education Center output stays a website concern (recommended) while Nova owns
only draft/editorial state.

## 12. Proposed shared authentication and authorization contract

One issuer, many consumers. Nothing here weakens §5; it centralises the same
checks behind a versioned interface.

**Identity.** The member platform remains the only session issuer. Cookie
`tpi_session` stays host-scoped (`Path=/`, `HttpOnly`, `Secure`, `SameSite=Lax`)
and gains no `Domain` until a deliberate, separately tested subdomain decision
(see §20 Q4).

**Context endpoint.** `GET /api/authz/context` (member platform):

```
{ contractVersion: 1,
  userId, username, accountActive, emailVerified,
  capabilities: ["creator","contributor", …],       // resolved, never client-supplied
  staffRole: "member"|"moderator"|"administrator"|"full_administrator"|"executive"|"owner",
  editorial: { review: bool, publish: bool },
  groupRoles: [{ teamId, role: "owner"|"admin"|"member" }],
  entitlementRevision, issuedAt, expiresAt }
```

Rules:

1. Derived server-side from the session + D1 on every call (short TTL cache
   allowed, keyed by session token, invalidated by `entitlementRevision`).
2. The browser may display this context; it may **never** be accepted as input
   for an authorization decision.
3. Consumers check a named capability, never a role string and never a
   membership label. `staffRole` is exposed for navigation only; admin
   authorization continues to go through `mayUseAdminRoute`.
4. `401` = no valid session; `403` = authenticated but not authorized. Preserve
   the existing distinction (`requireStudioAccess` already returns
   `{code:"auth_required"}` / `{code:"access_denied"}`).
5. Per-row tenancy is a **data** rule, not a contract rule: every consumer keeps
   its own `owner_id = ?` predicates. The contract never returns other users'
   rows.
6. For a future separate deploy unit, the same context is minted as a short-lived
   HMAC assertion (`X-TPI-Context`) verifiable by the application Worker with a
   shared secret held only in Worker secrets. No shared D1 credential crosses
   the boundary.
7. Contract changes are versioned; a consumer that does not understand
   `contractVersion` must fail closed (deny), never fall back to a role guess.
8. Forbidden in every consumer: `contributors.role` reads, `localStorage` role
   flags, client-supplied `userId`, client-supplied `ownerId`, and
   "if the UI hid it, it must be allowed".

**Groups in the contract.** `groupRoles` is the only sanctioned way an
application learns a member's group standing. It must be populated from
`team_members` exactly as today (claim approval + team deletion) until an
audited membership API exists. No consumer may write `team_members`.

**Migration safety.** During the transition, `require*` helpers stay in place and
call the contract internally; the contract is proven equal to them by the
matrix tests before any route moves (phase 1 → 4 gate).

## 13. Proposed shared theme contract

Three layers, strictly ordered. Applications may consume layer 1 and layer 2;
they may **not** consume website component tokens.

**Layer 1 — brand palette (themeable, per theme).**
`--tpi-brand-accent`, `--tpi-brand-accent-strong`, `--tpi-brand-bg`,
`--tpi-brand-surface`, `--tpi-brand-surface-raised`, `--tpi-brand-border`,
`--tpi-brand-border-soft`, `--tpi-brand-text`, `--tpi-brand-text-muted`,
`--tpi-brand-on-accent`. Six themes supply values; `cryptid` is the base.

**Layer 2 — semantic states (invariant across themes).**

| Token | Meaning | Invariant |
| --- | --- | --- |
| `--tpi-signal-active` | microphone/input live | fixed green family; never derived from accent |
| `--tpi-signal-idle` | input present, no signal | muted neutral, distinguishable from active in grayscale |
| `--tpi-state-success` | success / approved / verified | fixed green family |
| `--tpi-state-warning` | caution / pending / degraded | fixed amber family |
| `--tpi-state-error` | failure / destructive | fixed red family |
| `--tpi-state-recording` | recording / on-air | fixed red family, distinct from error by shape/label too |
| `--tpi-state-disabled` | unavailable / disabled | neutral, ≥ 3:1 against surface for text |
| `--tpi-focus-ring` | keyboard focus | ≥ 3:1 against adjacent colors |

Rules:

1. Semantic tokens are **not** themes. They may be tuned for contrast per
   surface, but not hue-shifted by a brand theme.
2. Any themed surface must keep semantic tokens readable: minimum 3:1 for
   non-text UI and 4.5:1 for text (WCAG 2.2 AA).
3. Applications own their **adapter**: `studio/theme-adapter.css` (or its own
   bundle) maps layer 1 + layer 2 onto StudioFlow's `--blue`, `--bg`, `--panel`,
   `--line`, `--text`, `--muted`. The website stops writing those tokens.
4. The Worker stops injecting style/script into application HTML. The website
   bootstrap remains for website documents only.
5. Nova declares its own adapter (or explicitly opts out with
   `data-theme="nova-fixed"`); its `data-theme` attribute is no longer written by
   website code.
6. The meter fill stays a semantic signal (`--tpi-signal-active`), preserving the
   approved "theme-independent green" repair, and gains a regression that asserts
   the computed color across all six themes.
7. New themes must declare every layer-1 token; a missing token fails the theme
   test rather than silently inheriting.

## 14. Independent build and deployment boundaries

| | Website | Groups / member platform | StudioFlow | Nova |
| --- | --- | --- | --- | --- |
| Source of record | this repo, root HTML/CSS/JS | this repo, `functions/`, `lib/`, `migrations/`, `teams/`, member pages | `/Users/toddknipple/Documents/StudioFlow/web` → `studio/` | `nova-app/` → `nova/`, `content-editor-nova/` |
| Build | static assets + Worker (shared with Groups today) | `node` Worker/API | `stage-studioflow-authoritative.mjs` | `npm run build:nova`, `build:content-editor-nova` |
| Artifact | website assets + API Worker | **must become the API/authorization Worker** | `studio/` tree + hashes | `nova/` + `content-editor-nova/` trees |
| Deploy unit | today: one Worker | today: same Worker | target: own Worker or own Worker version | target: own Worker or own Worker version |
| Release manifest | `release-certification.json` | same | StudioFlow-specific manifest (asset hashes + source commit) | Nova-specific manifest |
| Rollback | one Worker version | one Worker version | independent version | independent version |
| Schema | `site_settings`, ops tables | member/groups tables + migration ledger | `studio_*` ledger | `nova_*` ledger |
| Storage | public site media | `private-library/`, `messenger/`, `community-*`, `profiles` | `studio-media/`, `studio-notes/` | `nova-document` (published snapshots stay with the website) |

Minimum viable independence (recommended target for this directive's phase 6):

1. **Separate asset roots** compiled into per-app directories, with the website
   asset manifest no longer containing `studio/`, `nova/`, or
   `content-editor-nova/`.
2. **Separate Workers** (or at minimum separate *deploy commands and versions*)
   per application, each publishing only its own assets, each with its own
   rollback target.
3. **Separate D1 schemas**: a per-domain database (preferred) or per-domain
   migration ledger with a documented table-ownership map enforced by a test that
   fails if a migration touches a table outside its domain.
4. **Storage prefixes or buckets per domain**, and a media reader that authorizes
   every non-public prefix.

## 15. Staged migration plan

Gate rule: **no route migration (phase 5) begins until phases 1–4 pass** —
permission matrix, Groups isolation, member access, and direct API authorization
tests all green, plus the theme and artifact gates.

### Phase 0 — Inventory and regression tests (no behaviour change)

Work: write the inventories as executable tests rather than prose —
route inventory snapshot, gate-map snapshot, domain table map, R2 prefix map,
release-manifest assertions. Capture the current matrix as failing-if-changed
assertions.

Exit criteria: full inventory test suite passes against current `main` state;
every §3 cell has a named test. Rollback point: none needed (tests only).

### Phase 1 — Permission and Groups contract protection

Work: land matrix tests for anonymous/member/contributor/creator/group×3/staff/
administrator against a disposable local D1 fixture; add Groups isolation tests
(cross-team edit denied, `team_members` not writable via API, `status`/`claimed_by`
immutability through `PUT`, claim escalation denied, `pending` never public);
add member-access tests (401 vs 403) and direct-API authorization tests for every
`require*` family.

Exit criteria: all pass; `git diff` contains only tests + fixtures.
Rollback point: revert the test commit (no production effect).

### Phase 2 — Theme-token separation

Work: introduce layer 1 + layer 2 tokens in `style.css`; create the StudioFlow
adapter; make Nova declare its own theme; remove application-HTML injection from
`serveAssets()`; add semantic invariants tests across six themes.

Exit criteria: computed meter/status colors identical across themes; StudioFlow
and Nova render correctly with the injection removed; website themes still apply
to website documents; no `html[data-theme]` write reaching `/studio/` or
`/nova/`.

Rollback point: revert injection removal independently of the token addition
(two commits, injection removal last).

### Phase 3 — Independent artifacts

Work: build website, StudioFlow, Nova and Content Editor into separate output
roots; give each its own manifest; stop publishing `studio/` sources into the
website manifest; make `PROTECTED_APPLICATION_PREFIXES` cover the new roots.

Exit criteria: website build output contains zero application bytes; each
manifest verifies its own hashes; `protectedApplicationDifferences` still detects
an injected change.

Rollback point: keep the old asset root deployable by config flag until phase 6
verification passes.

### Phase 4 — Dedicated routing

Work: split the API router by domain; mount `/api/studio/*`, `/api/nova/*`,
`/api/editorial/*`, `/api/teams/*` on explicit, ordered, tested tables;
eliminate route-shadowing risk with a collision test; unify
`/content-editor-nova/` under the Nova gate; resolve `/api/rooms/*` ownership.

Exit criteria: matrix tests still green; route inventory diff is exactly the
intended change; no route returns a different status code for any §3 cell.

Rollback point: keep the monolithic router mounted behind a flag (`TPI_ROUTER=legacy`)
for one release.

### Phase 5 — Removal of StudioFlow/Nova from the regular website build

Work: delete `studio/`, `nova/`, `content-editor-nova/` from the website asset
manifest; point each application at its own origin/path; remove the gate
documents from `worker.js`; move `paper-editor.*` into Nova's artifact if the
owner confirms (§20 Q2).

Exit criteria: website deploy cannot publish or break an application; application
deploys cannot publish website files; StudioFlow and Nova still pass their
existing acceptance suites from their own artifacts.

Rollback point: restore the previous combined manifest and Worker version.

### Phase 6 — Independent production rollback and monitoring

Work: per-application versions and rollback targets; per-application monitoring
(`observability` already enabled) with distinct log filters; runbooks for
"roll back website only" and "roll back StudioFlow only"; alerting on
authorization 403 spikes per application.

Exit criteria: a rehearsed rollback of one application leaves the other three
serving; documented `rollbackVersion` per app; monitoring shows separable error
rates.

Rollback point: the previous single-Worker deployment remains the last-known-good
target until phase 6 acceptance is recorded.

## 16. Required regression tests and release gates

**Authorization (must exist before phase 5):**

1. Matrix test per denied cell (§3) via direct API calls — no UI.
2. Anonymous 401/403 semantics preserved (`auth_required` vs `access_denied`).
3. Cross-account tenancy: two Creator accounts, two Contributor accounts; every
   StudioFlow and Nova read/write/delete returns 404 (not 403) for foreign rows.
4. Studio media: `/api/media/studio-media/…` must not serve without a session
   (new assertion; currently public) and the ownership-checked path must still
   serve the owner.
5. Guest relay: Creator without admin must not mint tokens; document the
   intended owner (Studio entitlement vs admin) before changing.
6. Groups: `PUT`/`POST links` denied for member, allowed for
   `team_members.role='owner'`; `PUT` cannot change `status`, `claimed_by`,
   `verification_status`, `record_type`; `POST /teams` always creates `pending`;
   `GET /teams/:id` never returns a non-approved team; claim duplicate/already-
   claimed rejection; `team_members` mutation endpoints absent.
7. Admin route allowlist: for each role, assert allowed/denied sets of §3.2 and
   `mayUseAdminRoute` deny-regexes (Full Administrator and Administrator).
8. Editorial separation: Administrator without ledger capability is denied
   review/publish; Contributor is denied publish; Creator is denied both.

**Presentation:**

9. Semantic color invariants across all six themes (meter active/idle, success,
   warning, error, recording, disabled, focus ring).
10. No `<style data-tpi-theme-bootstrap>` or `data-theme` write in
    `/studio/` and `/nova/` responses after phase 2.
11. Application HTML byte-compare before/after a website-only change.

**Artifact / release:**

12. Website manifest contains no application paths after phase 3.
13. StudioFlow baseline hash match (already enforced by
    `stage-studioflow-authoritative.mjs` and `studioflow-release-baseline.json`).
14. Protected-byte guard detects an injected application change.
15. Route inventory snapshot and route-collision test (unknown path → JSON 404,
    never a document).
16. Rollback rehearsal per application (phase 6).

**Release gates:** the existing impact profiles stay authoritative; add
`TPI_RELEASE_PROFILE=full` as mandatory for any phase that changes `worker.js`,
`lib/auth.js`, `lib/staff-roles.js`, `lib/membership-entitlements.js`,
`migrations/`, or the asset roots.

## 17. No-go conditions

Stop the migration (do not proceed to the next phase) if any of these is true:

1. Any §3 cell changes without an explicit, recorded owner decision.
2. `team_members`, `paranormal_teams`, `team_claims` or the claim/approval flow
   is modified, or a Group membership API is introduced, without owner approval.
3. Any application (website, StudioFlow, Nova) begins reading
   `contributors.role` or `localStorage` role flags as authority.
4. A capability is added to the frontend before the server enforces it.
5. The session cookie's `Domain`, `SameSite`, `Secure` or local exception changes
   in the same phase as a routing change.
6. StudioFlow or Nova bytes change during a website-only change (or vice versa).
7. A release cannot produce and verify a rollback target, or a rollback rehearsal
   fails.
8. A migration is not reversible, or touches a table outside its domain map, or
   would run destructively against production.
9. `sameOriginMutationAllowed` coverage is reduced, or CSRF posture changes
   silently during the split (25 call sites today; a split changes origin
   relationships).
10. The `/api/media/*` generic reader is widened (new public prefixes) rather
    than narrowed.
11. Semantic colors (microphone-active, success, warning, error, recording,
    disabled) become theme-derived.
12. Route migration starts before phases 1–4 gates are green.
13. Any test is weakened, skipped, or converted to a source-string assertion to
    make a phase pass.
14. Production data is used for verification, or a D1/R2 destructive test is
    proposed.

## 18. Exact files and scripts likely to require changes

**Worker / routing**

- `worker.js` (gates at `:420`, `:440`, `:456`, `:471`, `:484`, `:503`, `:527`,
  `:556`, `:574`; `serveAssets` `:173`; `cleanUrlAssetPath` `:229`; gate
  templates `:23`–`:140`; `scheduled` scraper)
- `functions/api/[[path]].js` (split by domain; helpers `:1120`–`:12590`)
- `wrangler.toml` (`[assets] directory`, bindings, cron)
- `wrangler.dev.toml`, `wrangler.local.toml`
- `.assetsignore`
- `package.json` (scripts, `build:nova`, `build:content-editor-nova`)

**Authorization**

- `lib/auth.js`, `lib/staff-roles.js`, `lib/membership-entitlements.js`,
  `lib/editorial-workflow.js`, `lib/founding-memberships.js`
- new: `lib/authz-contract.js` (context builder + assertion signer/verifier)

**Groups**

- `migrations/0025_paranormal_teams.sql`, `0036_paranormal_teams_extensions.sql`,
  `0040_paranormal_teams_management_audit.sql` (ownership map only; no changes
  expected)
- `teams/*.html`, `teams/teams.js`, `teams/teams.css` (theme bootstrap removal
  only)
- `scripts/test_paranormal_teams_d1_fixture.mjs` (extend to isolation tests)
- `scripts/build_paranormal_teams_*.py`, `scripts/generate_paranormal_teams_rehearsal_sql.py`

**StudioFlow integration**

- `studio/index.html` (remove inline theme adapter; declare adapter stylesheet)
- `studio/studioflow-012-overrides.css`, all `studio/*-bridge.js`,
  `studio/*-worklet.js`
- new: `studio/theme-adapter.css`
- `scripts/stage-studioflow-authoritative.mjs` (bridge list ↔ tag list
  assertion; target directory)
- `scripts/studioflow-release-baseline.json`, `scripts/studioflow-asset-version.mjs`,
  `scripts/studioflow-release-dry-run.mjs`, `scripts/stage-local-studio-assets.mjs`

**Nova**

- `nova/index.html`, `content-editor-nova/content-editor.html`
- `nova-app/vite.config.ts`, `nova-app/vite.content-editor.config.ts`
- `paper-editor.html`, `paper-editor.js`, `content-editor-nova-convert.js`
- `lib/nova.js`, `lib/nova-limits.js`, `lib/nova-document-html.js`,
  `migrations/0059_nova_core.sql`–`0064`

**Release**

- `scripts/tpi-release.mjs`, `scripts/release-impact.mjs`,
  `scripts/release-certification.mjs`, `scripts/release-tier.mjs`,
  `scripts/deploy-production-guarded.mjs`
- new: per-application manifests and deploy entry points

**Theme**

- `style.css` (`:6`–`:90`, theme blocks `:91`, `:133`, `:175`, `:217`, `:259`)
- `member-shell.css`, `member-settings.css`, `community-rules.css`,
  `shared-files.css`, `workspace-shell.css`, `member-library.css`
- `includes.js`, `member-shell.js`, `help-center.js`, `paratube.html`,
  `news.html`, `teams/*.html`

**Tests**

- new `scripts/verify/tpi-arch-001-*` suite (matrix, groups isolation, member
  access, direct API authz, theme invariants, route inventory, artifact
  boundary)
- existing suites that must keep passing: `tpi-release-impact.mjs`,
  `tpi-release-safety.mjs`, `tpi-ops-004-release-staging-guard.mjs`,
  `tpi-ops-005-certification.mjs`, `tpi-staff-roles.mjs`,
  `tpi-member-*`, `tpi-nova-*`, `tpi-studioflow-*`,
  `tpi-website-surface-smoke.mjs`

## 19. Report: already protected vs still coupled

**Already protected today (do not regress):**

| Property | Evidence |
| --- | --- |
| Every privileged API resolves identity server-side from the cookie | `lib/auth.js:35`; all `require*` helpers |
| Admin authority is appointment-based with a route allowlist | `lib/staff-roles.js:33`, `:71` |
| StudioFlow entry **and** every direct asset are gated | `worker.js:440`; `hasCreatorStudioAccess` |
| Nova Edit entry and assets are gated | `worker.js:456` |
| Nova editorial workspace has a distinct gate from Nova Edit | `worker.js:556` vs `:456` |
| Editorial review/publish are ledger-only capabilities, never implied | `lib/membership-entitlements.js:16`–`30`; `:6165`, `:6485` |
| Contributions/entitlements resolve from multiple sources, fail closed on missing schema | `lib/membership-entitlements.js:271`–`420` |
| StudioFlow and Nova rows are strictly owner-scoped | `owner_id = ?` across `:8350`–`:9420`, `lib/nova.js:221`–`:719` |
| Member library and messenger media are object-authorized | `:5225`–`:5240` |
| Studio media serves through an ownership-checked route | `:9119`–`:9151` |
| Browser Storage gating is backed by a server row | `studio/production-lock-bridge.js` + `studio_production_sessions` |
| StudioFlow bytes are provenance-locked to an approved commit and hash | `scripts/studioflow-release-baseline.json`, `stage-studioflow-authoritative.mjs` |
| Release cannot lower its own impact profile | `release-impact.mjs:140`–`:150` |
| Deploy requires clean tree, branch, GitHub parity, certification | `deploy-production-guarded.mjs:53`–`:58` |
| Rollback target captured before deploy; automatic rollback on critical failure | `tpi-release.mjs:591`, `:684`, `:719`–`:734` |
| Cron-only scrapers are not reachable anonymously (manual refresh needs admin) | routes `:407`, `:411`, `:413` |
| Groups public reads are limited to `approved` | `:13280`, `:13286`, `:13546` |
| Anonymous StudioFlow/Nova requests get a branded 403, not a bundle | `worker.js:440`–`:469` |

**Still coupled (the migration's actual work):**

| Coupling | Severity | Why it blocks separation |
| --- | --- | --- |
| Shared session cookie across four products | High | Moving any app to a new origin/domain changes auth behaviour for all |
| `hasCreatorStudioAccess` gates both StudioFlow and Nova | High | Nova cannot get its own policy without changing StudioFlow access |
| One D1 database with cross-domain FKs | High | Independent schema/deploy impossible without a domain table map |
| One asset root and one deploy unit | High | No independent rollback; website releases certify app bytes |
| Worker rewrites application HTML (theme + guard + banner) | Medium-High | Applications cannot own their documents |
| 88 `var(--blue)` controls driven by the site palette | Medium | A theme change is an application change with no gate |
| Website gate templates generate app 403 pages | Medium | App access UX is website code |
| Groups ownership exists only via claim approval + legacy role bypass | Medium | "Group administrator/member" cannot be tested as real actors |
| `/content-editor-nova/` publicly served while `/nova/` is gated | Medium | Two Nova entries, two exposure models |
| `/api/media/*` public for `studio-media/`, `studio-notes/` | Medium | Object confidentiality rests on unguessable keys |
| Guest relay admin-gated while other Studio routes are entitlement-gated | Medium | Ownership of the guest contract is undefined |
| `FEATURE_AVAILABILITY` all false vs live Nova | Low-Medium | Declarative model cannot be trusted as a gate |
| One router with 319 clauses and no collision test | Low-Medium | Route order is an untested security surface |
| Cron/scrapers share the runtime | Low | Deploy coupling only |
| Seven copies of the theme bootstrap | Low | Drift risk; no security impact |

## 20. Unresolved risks and owner decisions

**R1 — Group roles are schema-only.** `team_members` is written only by claim
approval (`:13758`) and deleted with the team (`:13794`). No API creates
`role='admin'` or `role='member'`. Consequence: the "Group administrator" and
"Group member" rows of the permission matrix cannot be exercised as real actors
today, and every group edit depends on the legacy `role IN ('owner','admin')`
bypass. **Decision needed (Q1):** keep Groups as a directory with a single
claim-based owner (status quo), or authorise a real Groups membership API.

**R2 — `/api/media/*` is not a sufficient boundary.** Only `messenger/` and
`private-library/` are authorised. `studio-media/` and `studio-notes/` object
keys embed two UUIDs and are served to anyone holding the URL. **Decision
needed (Q3):** confirm whether StudioFlow media is URL-secret by design; if not,
this is a permission defect independent of the migration.

**R3 — `getSessionUser` selects `c.*`.** The full contributor row (including
email, contact fields and the password hash column) is loaded into every
authenticated request. It is only safe because handlers do not spread it —
`privateMemberUser(...)` (used at `:1169`) is the only serialiser. A split that
introduces new handlers must preserve that discipline; consider selecting
explicit columns as a hardening step.

**R4 — Contributor is denied Nova Edit.** `/nova/` requires Creator capability
(`worker.js:456`), yet a Contributor is the editorial author persona and
`describeCapabilities()` reports `novaEditorialWorkspace` for Contributors.
Today a Contributor writes articles in `/paper-editor` and cannot open the Nova
Documents application. **Decision needed (Q5):** whether Nova Edit should accept
Contributor, Creator, or both.

**R5 — `FEATURE_AVAILABILITY` is stale.** All seven flags are `false` while
`/nova`, Nova documents and StudioFlow Notes are live. Treating them as gates
would disable working features; treating them as documentation is misleading.
Recommend retiring them in favour of the contract's capabilities.

**R6 — legacy role fallbacks are load-bearing.** `member-shell.js:599`–`614`,
`requireContributor`'s union, and the Groups bypass at `:13440`/`:13550` all
honour `contributors.role`. Removing them is a behaviour change, not a refactor.

**R7 — one migration ledger.** 78 migration files with no domain ownership
declaration. A split with a shared database keeps this risk; only a domain table
map plus a migration-ownership test makes it safe.

**R8 — `assets.directory = "."` publishes the repo root.** Any new top-level
artifact is deployable by default. `.assetsignore` is a deny-list, and it does
not list `studio/` sources. Phase 3 should invert this to an allow-list per app.

**R9 — asymmetric release profiles.** `^nova/` forces the `full` profile
(`release-impact.mjs:47`) while `^studio/` stays `studioflow` (`:65`). A Nova
change therefore re-certifies StudioFlow but not the reverse. Decide whether
that asymmetry is intended before adding per-app deploy units.

**R10 — CSRF posture during a split.** `sameOriginMutationAllowed` covers 25
call sites, not every mutation. A routing/origin change alters which requests
count as same-origin. Audit coverage before phase 4 and do not change the cookie
`Domain` in the same phase.

**R11 — local HTTP cookie exception is port-locked.**
`lib/auth.js:13`–`25` requires port `8787`. Any change to the authoritative local
port (currently fixed by `AGENTS.md`) silently breaks local sign-in.

**R12 — Nova has two entry points and one of them is public.**
`/paper-editor.html` (website, gated) vs `/content-editor-nova/` (asset,
ungated). Phase 4 must gate or retire the second.

**Owner decisions requested:**

- **Q1.** Authorise a Groups membership API (owner/admin/member management), or
  freeze Groups at claim-owner only?
- **Q2.** Does the Nova *published* Education Center output remain a website
  concern (recommended) while Nova owns draft/editorial state?
- **Q3.** Is StudioFlow media intended to be URL-secret, or must every
  `studio-media/` fetch require a session?
- **Q4.** Are the four products staying on one host (`paranormalinitiative.com`
  paths), or moving to subdomains? (Subdomains force a cookie re-scope and a
  coordinated auth change.)
- **Q5.** Should Nova Edit accept Contributors, Creators, or both?
- **Q6.** Should the StudioFlow guest relay be entitlement-gated (Creator with a
  Studio) or remain admin-gated?

## 21. Recommended next implementation task

**TPI-ARCH-002 — Phase 0/1: executable permission and boundary inventory.**

Scope (tests and fixtures only, no behaviour change, no deploy):

1. `scripts/verify/tpi-arch-001-permission-matrix.mjs` — drive every §3 cell
   against a disposable local Worker/D1 fixture; assert `200/401/403/404` per
   actor, plus the tenancy cases (two Creators, two Contributors).
2. `scripts/verify/tpi-arch-001-groups-isolation.mjs` — extend
   `scripts/test_paranormal_teams_d1_fixture.mjs`: cross-team edit denial,
   `PUT` field immutability (`status`, `claimed_by`, `verification_status`,
   `record_type`), `POST /teams` → `pending`, non-approved never public, claim
   duplicate rejection, and a negative test proving no API mutates
   `team_members`.
3. `scripts/verify/tpi-arch-001-route-inventory.mjs` — snapshot the 319 route
   clauses with their gate helper, fail on any unordered-pattern collision, and
   assert unknown `/api/*` returns JSON 404.
4. `scripts/verify/tpi-arch-001-theme-invariants.mjs` — assert the semantic
   color set across all six themes and prove the meter signal is theme-independent.
5. Wire the new suite into `scripts/tpi-release.mjs` as `full`-profile gates
   only; do not add them to lower profiles until they are stable.

Deliverables: one commit containing tests/fixtures plus a completion record
under `docs/TPI-DEVELOPMENT/300-COMPLETED-WORK/`. No application, Worker, schema
or release change. Phase 2 may not begin until this suite is green and the
matrix is recorded as the protected baseline.

Verification for that task (local only):

```sh
npm run dev:local                      # authoritative local Worker, port 8787
node scripts/verify/tpi-arch-001-permission-matrix.mjs
node scripts/verify/tpi-arch-001-groups-isolation.mjs
node scripts/verify/tpi-arch-001-route-inventory.mjs
node scripts/verify/tpi-arch-001-theme-invariants.mjs
```

Nothing in this directive authorizes `npm run release:preflight` or
`release:production`; those remain the owner's release decision under the
runbook.

## Appendix A — Evidence commands

```sh
git log --oneline -5
git status --porcelain
wc -l worker.js functions/api/[[path]].js lib/*.js
grep -n 'url.pathname === "/studio"\|url.pathname === "/nova"\|isAdminPage\|isNovaEditorialPage' worker.js
grep -n "^async function require" functions/api/[[path]].js
awk 'NR>=84 && NR<=470 && /path/ && /^    if \(/ {c++} END {print c}' 'functions/api/[[path]].js'
grep -rn "team_members" --include=*.js --include=*.sql . --exclude-dir=node_modules
grep -n "owner_id = ?" 'functions/api/[[path]].js'
grep -n "path ===\|startsWith\|owner_id" lib/nova.js
cat scripts/studioflow-release-baseline.json
cat .assetsignore
shasum -a 256 studio/assets/index-CrQNatsz.css studio/assets/index-m1zxhdyf.js
grep -o "var(--blue[^)]*)" studio/assets/index-CrQNatsz.css | wc -l
grep -n "data-tpi-theme-bootstrap\|LOCAL_REQUEST_GUARD\|DEVELOPMENT_BANNER" worker.js
grep -rn "tpiSiteTheme" --include=*.js --include=*.html . --exclude-dir=node_modules
grep -n "PROTECTED_APPLICATION_PREFIXES\|FULL_PATTERNS\|STUDIOFLOW_PATTERNS" scripts/release-impact.mjs
grep -n "rollback\|version-id" scripts/tpi-release.mjs
grep -n "content-editor" worker.js    # returns nothing: /content-editor-nova/ is ungated
```
