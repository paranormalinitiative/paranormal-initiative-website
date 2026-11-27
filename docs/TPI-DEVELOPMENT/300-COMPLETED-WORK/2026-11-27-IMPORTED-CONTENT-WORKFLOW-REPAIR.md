# Imported Content Wording and New-Document Workflow Repair

Date: 2026-11-27

Status: **DEPLOYED AND LIVE VERIFIED**

## Scope

This repair addresses the site-wide “legacy” wording audit and the recurring
member-access concern around new Nova Editorial Workspace content. The goal is
to give new members a current, predictable workflow without removing the
compatibility needed by older content and older account records.

## Root cause

The article-create endpoint still inserted every new normal article with the
internal `editorial_status='legacy'` value. That contradicted the current Nova
workflow documentation and allowed a new document to enter the grandfathered
direct-publish path. The same compatibility state was also exposed through
member-facing labels such as “Legacy editor” and “Legacy Conversion Queue.”

## Implementation

- New normal articles are stored with public status `draft` and editorial status
  `draft`.
- A new normal article request that asks for `status='published'` returns
  `409 editorial_workflow_publish_refused` with instructions to save the draft
  and submit it through Nova Editorial Workspace.
- Existing imported or historical records retain their internal compatibility
  state and direct-publish behavior until they are explicitly prepared in Nova.
- TPI Video keeps its separate leadership-only authoring and publication path.
- Visible compatibility wording now uses “Imported Content,” “Imported Site
  Page,” and “Compatibility Editor.”
- Staff, entitlement, account-role, import, and article-removal messages were
  updated without removing their access-preserving compatibility logic.

## Compatibility and access boundary

No mass production data update was performed. Existing article rows, password
upgrades, login aliases, account-role fallbacks, Creator Studio entitlements,
old routes, and other access safeguards remain in place. The internal database
state name `legacy` remains only where it is required to recognize older data;
it is no longer the default for new normal documents or the preferred member-
facing wording.

## Verification

The focused regression updates cover new draft creation, direct-publication
refusal, imported-content compatibility, and the member-facing wording
boundary. `git diff --check` passed. The Nova editorial content-control
contract passed **22/22**; the revision and compatibility regression passed
**30/30**; the maintained Nova workflow suites passed **47/23/47/67**; and
the release-impact audit passed **15/15**.

The guarded full-platform preflight passed **40/40** gates. The isolated
multi-user API/member-access E2E passed, the local authentication lifecycle
passed **38/38** at each checkpoint, and isolated Firefox Developer Edition
acceptance passed **65/65** without using the owner's browser profile or
production member data.

## Release and live acceptance

Release `rel-087eb77e96e9-9ab596803449` deployed source commit
`087eb77e96e9acc1dd2e8891a839c6a7500098b2` to Worker
`theparanormalinitiative`, version
`2a8c8bbd-7660-4f36-8a33-292757aa08cb`. Production schema readiness passed
with no pending migrations. Live anonymous production smoke passed **10/10**;
live isolated Firefox Developer Edition acceptance passed **65/65**; and the
new Worker was confirmed at **100% traffic**. Rollback target captured by the
guarded release was `561c6090-4eca-4de3-8ac4-5707fd64d3d5`.

## Files changed

- `functions/api/[[path]].js`
- `paper-editor.js`
- `paper-editor.html`
- `member-login.js`
- `admin-center.js`
- `lib/membership-entitlements.js`
- `scripts/verify/tpi-nova-004r6f-revision.mjs`
- `scripts/verify/tpi-nova-editorial-content-controls.mjs`
- `scripts/e2e/api-e2e.sh`
- `docs/TPI-DEVELOPMENT/TPI-CURRENT-DEVELOPMENT-STATUS.md`
- `docs/planning/TPI-DOCS-001_MASTER_STATUS.md`

## Data safety and rollback

The change did not rewrite existing production rows. Existing compatibility
records remain untouched, and no member settings, entitlements, account roles,
or route permissions were mass-converted. The guarded release retained the
captured rollback target above and completed live acceptance successfully.
