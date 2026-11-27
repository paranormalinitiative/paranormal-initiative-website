# Imported Content Wording and New-Document Workflow Repair

Date: 2026-11-27

Status: **IMPLEMENTED LOCALLY — PENDING GUARDED RELEASE**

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

Pending the guarded release run. The focused regression updates cover new draft
creation, direct-publication refusal, grandfathered compatibility, and the
member-facing wording boundary. `git diff --check`, the Nova editorial content
control contract, the revision lifecycle regression, and the full release
preflight will be recorded here after execution.

## Release and live acceptance

Pending. This section will record the release identifier, Worker version,
preflight result, live anonymous smoke result, and isolated Firefox Developer
Edition acceptance result. No release claim is made by this document until
those checks pass.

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

The change is source-only until deployment. It does not rewrite existing
production rows. If guarded live acceptance fails, the release procedure must
roll back to the last verified Worker version; the compatibility records remain
untouched.
