# Imported Content Wording and Contributor Publishing Correction

Date: 2026-11-27

Status: **DEPLOYED AND LIVE VERIFIED**

## Scope

This repair addresses the site-wide “legacy” wording audit and the recurring
member-access concern around Nova Editorial Workspace content. The governing
policy is direct contributor publishing: a contributor with access may create,
edit, and publish their own permitted work without a pre-publication review
queue. Draft is an authoring state, not an approval state.

## Root cause

The earlier compatibility repair accidentally turned the internal editorial
state into a publication gate: normal contributor documents were forced into a
draft/review path and direct publication returned
`editorial_workflow_publish_refused`. That did not match TPI's actual
contributor policy. The same compatibility state was also exposed through
member-facing labels such as “Legacy editor” and “Legacy Conversion Queue.”

## Implementation

- New Nova documents may be created as drafts while the contributor is
  authoring them.
- A contributor may publish a normal document directly from Nova when ready;
  the server no longer refuses that publication or requires editorial approval.
- Existing historical workflow rows remain readable and retain their audit
  history for compatibility, but they are not the normal contributor policy.
- Owner and Administrator-level moderation authority may remove published work
  afterward when it violates TPI Community Rules, Standards & Ethics, privacy,
  safety, or other applicable requirements. Removal is moderation, not review.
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

The focused regression updates cover new draft creation, direct contributor
publication, imported-content compatibility, administrative removal, and the
member-facing wording boundary. `git diff --check` passed. The Nova
editorial content-control contract passed **22/22**; the revision and
compatibility regression passed **30/30**; the maintained Nova workflow suites
passed **47/23/47/67**; and the release-impact audit passed **15/15**.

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
