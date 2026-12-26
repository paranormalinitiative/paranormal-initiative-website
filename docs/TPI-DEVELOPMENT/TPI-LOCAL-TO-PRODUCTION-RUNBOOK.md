# TPI Local Development to Production Runbook

Status: MANDATORY / MAINTAINED

## Latest verified public Help Center walkthrough release — 2026-12-26

Release `rel-7d7034718ea8-1106f87e5d7e` is live. The website source commit is
`7d7034718ea805dff699ca1d6be638927c0ccd1d` and the website Worker version is
`aee1c6b5-4fd3-4460-8431-f98fcf4e5e4b` at 100% traffic. The public Help
Center now includes a `Public TPI feature walkthroughs` guide covering Member
Home, Profile, Settings, Community Feed, Messenger, Friends, notifications,
media and files, Events, research and education, StudioFlow, and Nova. Groups
and Pages are explicitly marked as not having a live public creation workflow
yet. The detailed completion record is
`300-COMPLETED-WORK/2026-12-26-PUBLIC-HELP-CENTER-FEATURE-WALKTHROUGHS.md`.

Preflight passed 17 gates, Help Center separation passed 37/37, Nova Help
Firefox navigation passed 7/7, the responsive audit passed 1,340/1,340, the
six-theme visual family passed 204/204, and live anonymous production smoke
passed 10/10.

This is the exact release procedure for The Paranormal Initiative. Every agent
must follow it. Do not improvise a second deployment path, deploy a dirty tree,
manually copy an old bundle, or skip Firefox Developer Edition acceptance.

## Fixed identities

- Canonical repository:
  `/Users/toddknipple/Documents/GitHub/paranormal-initiative-website`
- Release branch: `codex/tpi-development`
- GitHub remote: `origin`
- Local site: `http://127.0.0.1:8787/`
- Local login: `http://127.0.0.1:8787/member-login.html`
- Production site: `https://paranormalinitiative.com/`
- Production StudioFlow: `https://paranormalinitiative.com/studio/`
- Production Worker: `theparanormalinitiative`
- Cloudflare account: `221ea5479876fd303ddc87002b9e892d`
- Production D1: `tpi_contributor_portal`
- Production R2: `tpi-contributor-media`
- Default acceptance browser: Firefox Developer Edition

## Latest verified Nova Help Center release — 2026-12-26

Release `rel-7e57a51ded62-981d5a733822` is live. The website source commit is
`7e57a51ded620e0e670d92f87e6133a405dec101` and the website Worker version is
`de2704df-9d8d-4309-9cbf-a2d3dba8d7b3` at 100% traffic. Nova TPI Help now
answers how to open the Nova editor with the exact `Member Home → Content
Tools → Nova Editorial Workspace` path and links to the editor, its Help guide,
and Apps & Studio Help. Full Tier 1 preflight passed 39 gates, anonymous
production smoke passed 10/10, and focused disposable Firefox production
acceptance passed 7/7. The detailed completion record is
`300-COMPLETED-WORK/2026-12-26-NOVA-HELP-EDITORIAL-WORKSPACE-NAVIGATION.md`.

For StudioFlow source ownership and the distinction between source commits,
website commits, GitHub pushes, development previews, and production deploys,
also follow `TPI-STUDIOFLOW-SOURCE-TO-LIVE-WORKFLOW.md`.

Use `127.0.0.1` consistently for authenticated local work. Do not alternate
between it and `localhost` while diagnosing cookies.

## Exact copy-and-paste release sequence

This is the single maintained local-development-to-production procedure. An
agent must run it from the canonical checkout in this order; do not substitute
an improvised Wrangler command or deploy a generated folder directly.

```sh
cd /Users/toddknipple/Documents/GitHub/paranormal-initiative-website

# 1. Prove the intended clean Git source is checked out and pushed.
git branch --show-current
git status --short --untracked-files=all
git rev-parse HEAD
git fetch origin codex/tpi-development
git rev-list --left-right --count HEAD...origin/codex/tpi-development

# 2. Run the impact-aware clean-tree, GitHub-parity, targeted verification,
#    protected-application, candidate, and dry-run gates. Shared-platform and
#    application changes automatically escalate to their broader profile.
npm run release:preflight

# 3. Only after preflight prints READY, deploy that exact certified candidate.
TPI_PRODUCTION_DEPLOY=approved npm run release:production

# 4. After DEPLOYED_AND_VERIFIED, prove the tree and GitHub remain identical.
git status --short --untracked-files=all
git rev-parse HEAD
git rev-parse origin/codex/tpi-development
```

Expected Git requirements are: branch `codex/tpi-development`, empty status,
divergence `0 0`, and matching local/remote hashes. `release:preflight` must
finish with `READY`. `release:production` must finish with
`DEPLOYED_AND_VERIFIED`; any other result is not a completed release.

## Latest verified release record

The latest verified release is website source commit
`f45bfe1b9959a449b0a87a5c62be1fa59b834106` with Creator Studio source commit
`bef20b199690915872b5bdb4e221f352dd3fa16c`. Release
`rel-f45bfe1b9959-0232f1aec562` deployed on 2026-12-25. The independent
`tpi-studioflow` service is version `f906ffc7-12e3-44e6-a05f-f9def01fa241`,
`tpi-nova` is `b76ccb35-4399-4b44-bec4-762e14b965ab`, and the website Worker
is version `a5402c17-4b65-4e9f-b8e6-b916695ba14f` at 100% traffic. The
rollback target for the website Worker is
`888e2493-1b80-4e71-ae66-19b8133682c3`.

This StudioFlow release passed 40 certified Tier 1 preflight gates, official
local Firefox acceptance 41/41, anonymous production smoke 10/10, and live
isolated Firefox Developer Edition acceptance 67/67. It made no production
schema migration, R2 deletion, Crossroads mutation, or owner browser-storage
change. The detailed record is
`300-COMPLETED-WORK/2026-12-25-STUDIOFLOW-CUSTOM-LAYOUT-QUICK-EDIT.md`.

The latest verified release is website source commit
`3bc34dd660fef4fd3503ea90ba738d2f588725a6` with Creator Studio source commit
`a843ae3b856da7e8f5a434322e4f6e0a2804e4c8`. Release
`rel-3bc34dd660fe-fb036b20a83a` deployed on 2026-12-25. The independent
`tpi-studioflow` service is version `24a74937-d1f5-462b-9c98-83a2584def47`,
`tpi-nova` is `6eb7cdfc-9a39-46b4-bc01-191277d1c66d`, and the website Worker
is version `888e2493-1b80-4e71-ae66-19b8133682c3` at 100% traffic. The
rollback target for the website Worker is
`237715be-5551-49ca-add2-289cb5b18219`.

This release passed 39 certified Tier 1 preflight gates, anonymous production
smoke 10/10, and live isolated Firefox Developer Edition community-media
acceptance 5/5. It made no production schema migration, R2 deletion, Crossroads
mutation, or owner browser-storage change. No StudioFlow source changed. The
detailed record is
`300-COMPLETED-WORK/2026-12-25-COMMUNITY-MEDIA-PICKER-REPAIR.md`.

The latest verified release is website source commit
`2c40694f36f34c3401b874c0cc9f66e65e4ef832` with Creator Studio source commit
`a843ae3b856da7e8f5a434322e4f6e0a2804e4c8`. Release
`rel-2c40694f36f3-cd5eebe980f8` deployed on 2026-12-25. The independent
`tpi-studioflow` service is version `1df87eee-8bdc-41b8-96cd-328115ef64bb`,
`tpi-nova` is version `f55de50c-5e19-4464-85c8-15e204818358`, and the website
Worker is version `237715be-5551-49ca-add2-289cb5b18219` at 100% traffic. The
rollback target for the website Worker is
`d0d06d97-54e2-4742-ba7c-4c8038e0b12d`.

This release passed 65 certified preflight gates, the focused Intro/Outro
persistence regression 9/9, anonymous production smoke 10/10, and isolated
live Firefox Developer Edition acceptance 67/67. It made no production schema
migration, R2 deletion, Crossroads mutation, or owner browser-storage change.
The detailed record is
`300-COMPLETED-WORK/2026-12-25-STUDIOFLOW-INTRO-OUTRO-MEDIA-PERSISTENCE.md`.

The latest verified release is website source commit
`026a5e7d64f3cf0804c1c3629293558513014dc3` with Creator Studio source commit
`e4b494da704870819d0b7551ffbddbb62ad885a1`. Release
`rel-026a5e7d64f3-a700dc50a93d` deployed on 2026-12-25. The independent
`tpi-studioflow` service is version `fd977cc8-f3ac-4f3f-80d4-72a6c3f2bcc8`,
`tpi-nova` is version `b0cc439c-c2df-4a60-849b-3131afb6686e`, and the website
Worker is version `9639222f-432b-492f-ad8f-76188054fefa` at 100% traffic. The
rollback target for the website Worker is
`3f215dc6-ff8b-49fe-9f8e-5f4aaae8a95e`.

This release passed 40 certified preflight gates, the Cinema/video setup
regression 39/39, anonymous production smoke 10/10, and isolated live Firefox
Developer Edition acceptance 67/67. It made no production schema migration,
R2 deletion, Crossroads mutation, or owner browser-storage change. The
detailed record is
`300-COMPLETED-WORK/2026-12-25-STUDIOFLOW-CINEMA-EDIT-SAVE-REPAIR.md`.

The latest verified release is website source commit
`6c897fa10c8c9a48652cb68bf62fe2ea5c54acc1` with Creator Studio source commit
`4688e8bdb1f6953b2ea22c58319402aae5fda05c`. Release
`rel-6c897fa10c8c-84f8f531c2cc` deployed on 2026-12-24. The independent
`tpi-studioflow` service is version `0b82f143-134f-4efa-8af3-48f39245aba0`,
`tpi-nova` is version `cbc3c33f-9241-4d91-9480-5ee0fb400b51`, and the website
Worker is version `f44fe32e-617b-415d-9be8-c0425e521a88` at 100% traffic. The
rollback target for the website Worker is
`a4e46ccd-ac21-4ef9-9877-f65ec44a8582`.

This release passed 40 certified preflight gates, anonymous production smoke
10/10, and isolated live Firefox Developer Edition acceptance 67/67. The
custom-layout source contract passed 9/9 and the official local Firefox
interaction regression passed 36/36. It made no production schema migration,
R2 deletion, Crossroads mutation, or owner browser-storage change. The
detailed record is
`300-COMPLETED-WORK/2026-12-24-STUDIOFLOW-CINEMA-LAYOUT-AND-CUSTOM-TRAY-REPAIR.md`.

The latest verified release is website source commit
`7343559ea5e71d94c220f030c0003d82c1172339` with Creator Studio source commit
`a8a32463589af9ebde9f073edc7b1ffc637d956f`. Release
`rel-7343559ea5e7-e68e3cd4918c` deployed on 2026-12-24. The independent
`tpi-studioflow` service is version `7f9196e8-4ec0-408e-96a1-4bed6eabf1b3`,
`tpi-nova` is version `cc0e717f-66a0-4512-b836-a3eb378912dd`, and the website
Worker is version `a4e46ccd-ac21-4ef9-9877-f65ec44a8582` at 100% traffic. The
rollback target for the website Worker is
`48d72f8a-2088-4780-9a91-a427ffe0ce4f`.

This release passed 40 certified preflight gates, anonymous production smoke
10/10, and isolated live Firefox Developer Edition acceptance 67/67. The
focused custom-layout interaction regression passed 34/34. It made no
production schema migration, R2 deletion, Crossroads mutation, or owner
browser-storage change. The detailed record is
`300-COMPLETED-WORK/2026-12-24-STUDIOFLOW-SAVED-CUSTOM-LAYOUT-CATALOG.md`.

The previous verified release was website source commit
`1aa756ae88d41cb942af31bc6859a47e24bcd59b` with Creator Studio source commit
`214b24a69e473eba8cc07856a2d2277049ed6e1f`. Release
`rel-1aa756ae88d4-412b23b000e1` deployed on 2026-12-24. The independent
`tpi-studioflow` service is version `b70ab5ab-e2bd-4c56-a954-98a10c6b961f`,
`tpi-nova` is version `7a49fca4-6372-442c-9076-1913d4f9545d`, and the website
Worker is version `48d72f8a-2088-4780-9a91-a427ffe0ce4f` at 100% traffic. The
rollback target for the website Worker is `05113e4f-5ff8-4d76-9185-53dbf230f15c`.

This release passed 40 certified preflight gates, anonymous production smoke
10/10, and isolated live Firefox Developer Edition acceptance 67/67. The
custom layout source contract passed 5/5, the focused StudioFlow interaction
regression passed 33/33, and the custom-host live audit passed 19/19. It made
no production schema migration, R2 deletion, Crossroads mutation, or owner
browser-storage change. The detailed record is
`300-COMPLETED-WORK/2026-12-24-STUDIOFLOW-EDITOR-STAGE-VISIBILITY.md`.

The production command opens a new isolated Firefox Developer Edition profile
and authenticates with the dedicated synthetic `qa-studioflow-*` member account
stored in `.local-dev/qa-studioflow-prod.json` (mode `0600`). The password is
never printed, committed, or placed in this document. The release runner must
set `TPI_FIREFOX_PRODUCTION_QA=approved`, use account key `production_qa`, and
pass the credential-file path explicitly. Production acceptance must reject
`local_admin`, local fixture accounts, and owner accounts. The temporary profile
is disposable; the owner's existing Firefox tabs and browser storage are never
opened, reused, or cleared. If the synthetic credential file is missing or the
username does not begin with `qa-studioflow-`, acceptance stops before launch.

The account was provisioned through the double-gated
`scripts/qa/tpi-ops-033-qa-accounts.mjs` tool as a regular member with the
`creator_studio_lifetime` entitlement. It is used only for authenticated
production smoke/acceptance. It does not grant administration and must not be
elevated. If the account must be recreated or revoked, use that tool's explicit
production-D1 safety gates; never edit production rows ad hoc.

The Cloudflare Workers Paid plan is active as of 2026-10-22. That removes the
Free-plan daily request cutoff, but it does not authorize wasteful polling.
The request-budget regression remains mandatory, and StudioFlow room polling
must remain non-overlapping and visibility-aware.

The maintained preflight stages `.local-dev/assets` before restarting the local
Worker. Do not reverse this order: replacing the watched asset directory after
Wrangler starts can leave HTML and the local asset manifest out of sync, which
renders a blank StudioFlow shell. If an isolated Firefox run still receives a
completely empty document during a transient local reload, the maintained
runner retries that one navigation once. It does not retry a rendered
application error and does not weaken any functional assertion. If the second
navigation fails, the release stops before deployment. Confirm
`npm run dev:local:status`, repair the local runtime, and rerun the complete
preflight rather than bypassing Firefox.

## 1. Enter and inspect the repository

```sh
cd /Users/toddknipple/Documents/GitHub/paranormal-initiative-website
git branch --show-current
git status --short
git rev-parse HEAD
git fetch origin codex/tpi-development
git rev-list --left-right --count HEAD...origin/codex/tpi-development
```

The branch must be `codex/tpi-development`. Before new work, the status should
be empty and the divergence should be `0 0`. If the local branch is only
behind and the tree is clean, update with:

```sh
git pull --ff-only origin codex/tpi-development
```

Never run `git reset --hard`, `git clean -fd`, force-push, or delete unknown
files to manufacture a clean status.

## 2. Resolve every existing working-tree file

If `git status --short` is not empty, inspect every path before development:

```sh
git diff --check
git diff
git diff --cached
git status --short --untracked-files=all
```

Every path receives one outcome:

1. Required application work: verify it and include it in a focused commit.
2. Required test, tooling, or documentation: verify it and commit it separately
   when practical.
3. Known generated cache/build output: remove only the exact regenerable path.
4. Unknown or unique material: preserve it outside the repository, verify the
   copy, then remove the repository copy only when its disposition is proven.

Do not stage everything blindly. Do not leave old modifications, untracked
files, `.DS_Store`, obsolete bundles, temporary reports, or generated caches in
the active tree. Do not begin release preflight until `git status --short` is
empty after the approved commits.

## 3. Verify the permanent local administrator

```sh
npm run dev:local:status
node scripts/qa/tpi-ops-009-authentication.mjs
```

The authentication suite must pass 38 checks. It proves that the persistent
`local_admin` D1 row matches the protected credential store and that login,
sessions, Admin Panel, StudioFlow, wrong-password rejection, and logout work.

The owner can privately view the established local-only credentials in an
interactive Terminal:

```sh
npm run local:credentials
# Equivalent direct command:
zsh scripts/show-local-admin-credentials.sh
```

Never paste that password into chat, logs, screenshots, commits, or the
production website.

If the protected credential and D1 row drift, restore the row without changing
the password:

```sh
TPI_LOCAL_OWNER_CONTROL=1 node scripts/reset-local-master-admin.mjs --restore-protected-local-admin
```

If the owner wants a new private local password, run this only in the owner's
interactive Terminal:

```sh
TPI_LOCAL_OWNER_CONTROL=1 node scripts/reset-local-master-admin.mjs --target-username local_admin
```

Then rerun the 38-check authentication suite. Automated E2E must never use
`.local-dev/state`; it uses disposable port-8789 D1/R2 state.

## 4. Develop and verify locally

Make only the changes required by the current directive. Preserve unrelated
systems and use disposable Studios and synthetic media.

If maintained local assets changed, the running local launcher re-stages the
changed served files automatically. Calling the maintained local start command
again is also a safe freshness boundary: if the Worker is already running, it
refreshes the general website files in place before any browser can reuse the
Worker. Stable application directories (`studio/`, `nova/`, and
`content-editor-nova/`) are not touched by that reuse refresh. No owner restart
is required for ordinary website work. The explicit refresh command is:

```sh
npm run dev:local:refresh
```

The refresh command updates the running Worker’s staged website assets in place
or creates the full stage when the Worker is stopped. It refuses to touch an
unverified process on port 8787. A full re-stage is still available when needed
before a Worker restart:

```sh
node scripts/stage-local-assets.mjs
```

Staging excludes any path containing a `node_modules` segment at any depth and
never copies `.local-dev` state. The normal tree is about 760 files; staging
fails with `TPI_ASSET_LIMIT_EXCEEDED` above 4000 files so an accidental
dependency copy cannot inflate the served tree and break Workerd startup.

If authoritative StudioFlow React source changed, build and integrate it with:

```sh
node scripts/stage-studioflow-authoritative.mjs --apply
```

This command preserves the maintained TPI bridge layer. Never edit a generated
StudioFlow JavaScript or CSS bundle manually and never put different bytes
under an unchanged hashed filename.

### Protected application maintenance lock

StudioFlow and Nova Editorial Workspace are stable applications in maintenance
mode. Every candidate still hashes their published bytes and the protected
integrity guard refuses unexpected changes, but ordinary website,
documentation, test, and release-record changes do not rebuild them or run
their full browser acceptance suites. The release candidate carries their
existing bytes forward unchanged. The complete isolated QA harness also skips
its optional StudioFlow build in this case; it continues to run all shared
Worker, authentication, API, and public-surface checks.

The lock reopens only when one of these conditions is present:

- StudioFlow or Nova application files changed (`studio/`, `nova/`,
  `nova-app/`, or `content-editor-nova/`); or
- a shared Worker/runtime boundary changed (`functions/`, `lib/`, `worker.js`,
  or Wrangler configuration), because that can affect an otherwise unchanged
  application at runtime.

This is why a shared authentication or API repair may still test the protected
applications, while a feed-only, profile-only, documentation-only, or
verification-only release leaves them frozen. A full risk tier may still be
selected for release tooling, but risk classification no longer means that
StudioFlow or Nova is rebuilt automatically.

### Durable schema and application boundaries

The production migration ledger is a release invariant. Full-platform
certification runs the read-only check below and refuses to certify when the
repository migration names and production `d1_migrations` disagree:

```sh
npm run verify:production-d1-ledger
```

This check never applies SQL. A new schema change must be reviewed as an
explicit migration operation with a protected pre-change export, applied with
the maintained Wrangler migration command, and then re-certified. Do not
repair the ledger by hand or execute migration SQL through an unrelated API
request.

Website-only releases keep StudioFlow, Nova Editorial Workspace, and the
Administration Center application bytes under the maintenance lock. The
candidate hash guard still runs for every release; a protected application
byte change is allowed only when the corresponding application source is part
of the same reviewed change. The complete authenticated Administration Center
Firefox surface sweep and the site-wide responsive audit run in full-platform
certification.

Open local development in Firefox Developer Edition and verify the actual
workflow. Do not use or modify Crossroads for destructive testing.

Run focused tests for the changed feature, followed by:

```sh
npm run verify:release-safety
npm run verify:local-auth-lifecycle
```

The lifecycle check verifies `local_admin` before and after a managed Worker
restart, after a StudioFlow build, and in an isolated Firefox Developer Edition
profile.

## 5. Review, stage, commit, and push

```sh
git diff --check
git status --short --untracked-files=all
git diff
```

Stage exact files, not the entire repository without review:

```sh
git add path/to/approved-file another/approved-file
git diff --cached --check
git diff --cached
git commit -m "type(scope): describe the verified change"
git push origin codex/tpi-development
```

Then prove local/GitHub parity and cleanliness:

```sh
git status --short
git rev-parse HEAD
git rev-parse origin/codex/tpi-development
```

Status must be empty and both commit hashes must match exactly.

## 6. Run the impact-aware release preflight

```sh
npm run release:preflight
```

Do not reproduce its steps with ad hoc commands. The maintained preflight
selects a release profile from the actual changed paths and enforces:

- correct branch, clean tree, and exact GitHub parity;
- the release-impact classifier regression;
- a lightweight shared authentication and website-surface smoke for website-only changes;
- a shared-API profile for server-backed member fixes, with authentication,
  member API-boundary, notification-contract, and affected member-page checks;
- protected-application byte integrity for every release profile, allowing only
  the application explicitly represented in the changed source paths to vary;
- persistent `local_admin` lifecycle verification only for StudioFlow or full-platform changes;
- isolated disposable D1/R2 E2E and complete QA only for full-platform changes;
- Administration Center source and local-browser acceptance only for
  Administration Center changes;
- StudioFlow build and browser acceptance only for StudioFlow or full-platform changes;
- Cloudflare account, Worker, binding, and rollback checks;
- current production version capture;
- guarded Wrangler dry-run;
- a final Git cleanliness/parity check after staging and verification.

### Impact-aware release profiles

- **Website-only** — ordinary HTML, CSS, images, member pages, Help Center, and
  targeted website verification. Stable StudioFlow, Nova, and Creator Studio
  assets must match the previous certified release byte-for-byte.
- **Shared API** — server-backed member and community fixes in `functions/` or
  non-security shared libraries. It verifies authentication and the affected
  member/API boundaries, while preserving the certified StudioFlow, Nova, and
  Creator Studio bytes without rebuilding or live-acceptance testing them. The
  protected-application byte guard remains mandatory.
- **Administration Center** — changes confined to the Administration Center
  application, its generated preview, legacy admin entry documents, or its
  dedicated local verification. It runs the local authentication smoke, admin
  source/route contract, and authenticated local admin browser acceptance. It
  preserves StudioFlow, Nova, Creator Studio, private media, and the legacy
  production route unless those paths are explicitly changed. It does not run
  StudioFlow build or live-room acceptance. A shared `worker.js`,
  authentication, migration, dependency, or release-tool change still
  escalates to the full platform profile.
- **StudioFlow application** — StudioFlow lifecycle, ownership, deletion,
  Notes, responsive, build, and browser acceptance. Website-only suites remain
  conditional.
- **Full platform** — migrations, authentication/security libraries, shared
  Worker entry/configuration, release tooling, Nova changes, multiple
  applications, or any ambiguous change. This retains the complete platform
  certification.

The profile is selected automatically. Administration Center work is only
classified as its own profile when every changed path is confined to the admin
surface and dedicated admin verification. A shared `worker.js` change remains
full because the Worker owns routes and bindings used by the protected
applications. To intentionally run the complete suite for a low-risk website
change, use:

```sh
TPI_RELEASE_PROFILE=full npm run release:preflight
```

The profile cannot reduce the checks required by the changed paths. Every
profile compares the candidate's protected application bytes with the previous
certified release. Only the application whose source paths are explicitly in
the candidate may differ; an unexpected StudioFlow, Nova, Creator Studio, or
Administration Center asset change stops the release instead of silently
publishing it.

The final output must be `READY`. If any gate fails, repair the cause, commit
and push the repair, and rerun preflight. Do not weaken or skip the gate.

## 7. Deploy every completed application directive

After preflight reports `READY`, deploy the exact verified commit:

```sh
TPI_PRODUCTION_DEPLOY=approved npm run release:production
```

The production version check defaults to a 45-second Cloudflare propagation
window. When Cloudflare is reporting deployment state slowly, the same guarded
check may be given a longer window with `TPI_PRODUCTION_VERSION_TIMEOUT_MS` at
or above 45000; it still requires the candidate to be reported at 100% traffic
and still rolls back automatically on failure.

The command repeats preflight, records the current Worker as rollback target,
deploys through the guarded Wrangler package, runs live public smoke, opens an
isolated Firefox Developer Edition profile for authenticated production
acceptance, verifies the new Worker at 100% traffic, and automatically rolls
back on a critical acceptance failure.

The production acceptance runner authenticates automatically inside the isolated
disposable profile with the approved synthetic QA account. Manual sign-in is
not part of the maintained production release path. The synthetic account is
loaded only from the protected credential file; local fixture and owner
accounts are rejected. The disposable profile does not share cookies or
storage with any existing Firefox window, and the owner's tabs are never
closed or repurposed.

The production acceptance runner performs authenticated checks after login. It
must never poll a production API while waiting for manual input. StudioFlow
production-room polling must remain non-overlapping and visibility-aware so an
inactive browser tab cannot consume the Worker request allowance.
Website-only releases retain live anonymous production smoke and automatic
rollback, but do not reopen the StudioFlow schema or authenticated browser
acceptance gates. Those remain mandatory for StudioFlow and full-platform
profiles.

Application directives are not complete until this guarded deployment and live
acceptance pass. Documentation-only or local-tooling-only commits are pushed to
GitHub but do not require a no-op Worker deployment because those files are
excluded from the production package.

Never run production D1 migrations, delete D1 rows, delete R2 objects, clear
browser storage, or modify Crossroads as an incidental part of deployment.

## 8. Record the release and leave no leftovers

Record the exact source commit, previous Worker version, new Worker version,
deployment time, live Firefox results, rollback status, and any genuinely
unverified behavior in the applicable directive/status records.

Commit and push those records, then finish with:

```sh
git status --short
git rev-parse HEAD
git rev-parse origin/codex/tpi-development
```

The final tree must be empty and local/remote hashes must match. A directive is
not complete while unexplained files, unpushed commits, failed gates, or an
unverified production deployment remain.

## 9. Release timing and staging cost (TPI-OPS-004)

Both commands print a live timestamp for every phase and end with a timing
table, for example:

```
== Release timing summary (preflight: completed) ==
phase                                          duration         at
Guarded Wrangler dry-run                          0:02.974   6:36.739
TOTAL                                             6:39.714
machine-readable: .local-dev/release-timings-preflight.json
```

The machine-readable file (`release-timings-preflight.json` /
`release-timings-deploy.json`) records `elapsedMs` for every phase plus the
`browserGateMs` and `cloudflareMs` aggregates. Use it when a release feels slow
instead of guessing. Timing is best-effort and can never fail a release.

Measured on 2026-11-02: the whole preflight is about 6m40s, of which the Firefox
regression suites are about 74%, the isolated API E2E about 18%, and Cloudflare's
own upload and activation about 8 seconds. Cloudflare is not the slow part.
That is the expected full-platform baseline; website-only releases no longer
invoke those application suites unless their changed paths require them.

**The production staging copy must stay within the published asset set.**
`scripts/deploy-production-guarded.mjs` copies the repository into a disposable
directory and publishes it through `.assetsignore`. It must exclude
`.local-dev`, because that directory holds the owner's disposable local runtime
state (local D1/R2, staged assets, worktrees, logs) and `.assetsignore` already
refuses to publish it. Copying it made every dry-run and deployment walk about
32,000 extra files (~2.1 GB) that were then discarded. `npm run
verify:release-staging` enforces the pair and runs inside `release:preflight`.

Do not add intermediate or superseded hashed StudioFlow bundles to
`studio/assets/`. That directory is published. `--apply` adds a new hashed pair
every time the bundle changes and does not prune the old one, which is why dirty
trees and manually removed iteration assets kept appearing before a release.

Full measurements, duplicate-work analysis and the proposed certified-artifact
and release-tier designs are in
`300-COMPLETED-WORK/TPI-OPS-004-PRODUCTION-DEPLOYMENT-PERFORMANCE-INVESTIGATION.md`.

## 10. Certified immutable release candidates (TPI-OPS-005)

A release is proven **once**. `release:preflight` no longer leaves production to
repeat the whole certification suite: it stages one immutable candidate, runs
every gate against it, and seals a certification that binds those exact bytes.
`release:production` verifies that certification and deploys those exact bytes.

**Do not run the full certification twice.** If a certification is valid, the
production command reuses it. If it is not, the production command refuses and
tells you why; run `npm run release:certify` again instead of hand-editing
anything.

### The lifecycle

```
BUILD  ->  CERTIFY  ->  FREEZE  ->  VERIFY  ->  DEPLOY  ->  ACCEPT
```

- **BUILD/CERTIFY** `npm run release:certify` (alias: `npm run release:preflight`).
  Stages `.local-dev/release-candidate/`, proves it bundles with a Wrangler
  dry-run, hashes every deployable file, and writes
  `.local-dev/release-candidate/release-certification.json`.
- **FREEZE** the candidate is immutable. Nothing rebuilds it afterwards.
- **VERIFY/DEPLOY** `TPI_PRODUCTION_DEPLOY=approved npm run release:production`.
  Re-proves the certification, runs the live production-time checks, uploads the
  certified candidate, and runs production acceptance.
- **ACCEPT** live smoke and isolated Firefox acceptance still prove the
  *deployment*, which certification cannot prove.

### What a certification binds

- website commit, branch and exact GitHub parity;
- StudioFlow source commit and both dependency lockfiles;
- the release tooling and release configuration bytes;
- SHA-256 of every published asset, every Worker source file (`worker.js`,
  `lib/`, `functions/`) and `wrangler.toml`;
- the name and result of every gate that passed, and the expected production
  schema contract.

### When a certification is invalid

Any of these refuses the deployment and requires a fresh certification: source
commit drift, wrong branch, dirty tracked tree, GitHub parity loss, StudioFlow
source drift, a dependency lock change, a release tooling or configuration
change, a mutated/missing/extra deployable file, a manifest digest mismatch, or
a changed production schema contract. Local `.local-dev` state is ignored and
does not invalidate a release.

### Release tiers

The tier is computed from the real diff and cannot be lowered: requesting a
weaker tier than the change allows refuses outright. Release-tooling changes are
always Tier 1, and ambiguity always escalates. Every tier currently requires the
full gate set, so the tier is recorded evidence, not a way to skip a gate.

### Candidate directory and history

`.local-dev/release-candidate/` is ignored local state. It holds `assets/`, the
`worker/` source tree and `source/wrangler.toml`. Experimental builds must never
be promoted by writing into the published `studio/assets/` directory; promotion
is explicit and happens only through a certification. Historical hashed bundles
stay until they are proven free of production and rollback references.

Full design, measurements and the safety matrix are in
`300-COMPLETED-WORK/TPI-OPS-005-CERTIFIED-IMMUTABLE-RELEASE-CANDIDATE.md`.

## 11. Application service separation

The website Worker remains the public front door. Production service bindings
delegate StudioFlow and Nova paths to `tpi-studioflow` and `tpi-nova`, while the
official local and development configurations remain single-Worker so owner
acceptance continues to use port 8787.

The certified candidate includes the website package plus the independently
hashed `application-services/studioflow` and `application-services/nova`
packages. The website package excludes the StudioFlow and Nova application
directories, entry files, and service Worker files. `release:production`
deploys the two application Workers first, then the website Worker, using the
same certified source commit and the same D1/R2/session contract. No migration
or data copy is part of this process.

The complete live split is recorded in
`300-COMPLETED-WORK/2026-11-29-APPLICATION-SERVICE-SEPARATION-RELEASE.md`.
It deployed `tpi-studioflow` version
`b82eaccc-5bdd-4c60-bf63-3682bb255a05`, `tpi-nova` version
`5cb81ae9-6c67-4d6c-b5c7-c3ba3166b38d`, and the website Worker version
`e8c839ec-89a1-4fdb-82dd-00257a148482`. The production bindings are declared
only in `wrangler.toml`; the official local and development configurations
remain single-Worker and continue to use port 8787. A missing required binding
fails closed with a no-store `503` rather than serving a partial application.

For application changes, run the full preflight. Do not deploy a service with a
direct Wrangler command. If application deployment or live acceptance fails,
stop and use the recorded service and website versions to restore the last
known-good release. The detailed ownership map and authorization contract are
in `100-DIRECTIVES/TPI-ARCH-006-APPLICATION-SERVICE-SEPARATION.md`.

## Never substitute these shortcuts

- Never deploy directly with an improvised `wrangler deploy` command.
- Never deploy the dirty working tree.
- Never use an older branch because it looks cleaner.
- Never edit generated hashed bundles manually.
- Never use production data as test fixtures.
- Never suppress a failing test, save error, or deployment guard.
- Never report a local pass as a production pass.
- Never leave an unexplained modified or untracked file for the next agent.
# Current StudioFlow layout-editor release evidence

The current verified StudioFlow layout-save and room-relay release is
`rel-2a4dec4dde3f-df43922b7765`. It passed 40/40 certification gates,
including the 62/62 layout-save race, 7/7 backstage status, 12/12 custom
layout editor, 1,340/1,340 responsive, and 204/204 theme checks. Live
anonymous smoke passed 10/10 and isolated production Firefox acceptance passed
67/67. The website Worker is
`d0d06d97-54e2-4742-ba7c-4c8038e0b12d`, StudioFlow is
`ce874ccc-fcac-446e-a368-37776cf4bce8`, Nova is
`f4ffa30f-603d-4811-b45d-9e2b4478cec6`, and rollback remains
`9639222f-432b-492f-ad8f-76188054fefa`. See
`300-COMPLETED-WORK/2026-12-25-STUDIOFLOW-LAYOUT-SAVE-RACE-AND-ROOM-RELAY-REPAIR.md`.

The 2026-12-25 StudioFlow layout-editor release was certified and deployed as
`rel-73246b51ca6a-32a5d09db46b`. Certification passed 40/40 gates, including
the full-frame editor geometry and Layouts-manager contracts. Production
verification passed anonymous smoke 10/10 and isolated Firefox acceptance
67/67. The active website Worker version is
`3f215dc6-ff8b-49fe-9f8e-5f4aaae8a95e`; rollback is
`f44fe32e-617b-415d-9be8-c0425e521a88`. StudioFlow is
`0cfa62e5-6531-4f25-a1a3-1cb0e0e4018a` and Nova is
`90b3a4c1-af78-47d0-8e8a-687a9ee35833`.

The 2026-12-26 Nova Help Center visual walkthrough update was certified and
deployed as `rel-c7bc12f7edd5-c369331a09f8`. It passed the targeted Help Center
separation and Nova Help Firefox checks, live anonymous smoke 10/10, and live
production Firefox verification of all three walkthrough images. The active
website Worker version is `4f0bf1fa-e34e-4d1a-abec-68b5d9c31d53`, StudioFlow is
`31ec4f25-d4e0-44ca-a81a-9fe468fc2066`, Nova is
`53e0caa8-6877-4d4d-ac5d-12205252d071`, and rollback remains
`de2704df-9d8d-4309-9cbf-a2d3dba8d7b3`. See
`300-COMPLETED-WORK/2026-12-26-NOVA-HELP-VISUAL-WALKTHROUGH.md`.

The 2026-12-26 Nova standalone-host link correction was certified and deployed
as `rel-b74dae23fa6e-12784145922e`. Help Center and Ask Nova now link to
`https://nova.paranormalinitiative.com/`; the old `/paper-editor.html` route is
retained only as a protected compatibility alias for existing bookmarks. Full
preflight passed 39 gates, live anonymous smoke passed 10/10, and live Firefox
confirmed the new link with no legacy link present. The active website Worker
version is `ecea15ca-863a-4fdc-9312-4cb78beb3ba2`, StudioFlow is
`a32f89ce-45c7-4eac-bf32-0ba7d8cf03e7`, Nova is
`31b158d4-e2cf-4ac6-afda-536a81283a95`, and rollback remains
`4f0bf1fa-e34e-4d1a-abec-68b5d9c31d53`. See
`300-COMPLETED-WORK/2026-12-26-NOVA-STANDALONE-HOST-LINK-CORRECTION.md`.

The clickable Nova Help guide follow-up was deployed as
`rel-f811574396da-4e0f6ee6f9e4`. The guide now exposes direct links to Nova,
Nova Help, and Apps & Studio Help. Live Firefox verified all three links and
confirmed that `/paper-editor.html` is absent from the guide.
