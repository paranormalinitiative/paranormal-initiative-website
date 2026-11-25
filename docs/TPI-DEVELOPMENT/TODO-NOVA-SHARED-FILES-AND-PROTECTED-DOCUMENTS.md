# TODO — Nova Shared Files and Protected Documents

**Planning date:** 2026-11-24  
**Owner:** The Paranormal Initiative  
**Scope:** Nova Editorial Workspace and the member Community Feed / Shared Files repository

## Purpose

Allow members who are authorized to use Nova Editorial Workspace to create Word documents and presentation slide decks, share them to the Community Feed, and place them in Shared Files for member reference without weakening the existing Education Center publication workflow.

## Non-negotiable scope boundary

- This work is for Nova Editorial Workspace only.
- StudioFlow must not be changed, rebuilt, redeployed, or retested as a feature dependency for this work.
- StudioFlow may continue sharing Nova only for its existing Nova Edit workflow inside StudioFlow.
- Do not change the StudioFlow source-to-live path, StudioFlow assets, StudioFlow browser storage, recordings, or preferences.
- Existing Nova → Education Center publishing must continue to work exactly as it does now.
- Existing My Files must remain private and owner-scoped.
- Existing community posts and existing Shared Files records must remain readable during migration.

## Intended member workflow

An authorized Nova member creates a document or slide deck and chooses one or more destinations:

- Education Center
- Community Feed
- Shared Files
- Community Feed and Shared Files

When Community Feed and/or Shared Files is selected, the system displays:

- Document or presentation title
- File type
- Upload date
- Author/uploader
- Read-only Open in Nova action
- Protected Download action
- Required attribution and redistribution terms, when applicable

The feed should visibly show that a file was uploaded so members can reference it without hunting through the repository.

## Supported first-release file types

Nova’s supported first-release set is:

- Word/Docs: `.doc`, `.docx`, `.docm`
- PowerPoint/Slides: `.ppt`, `.pptx`, `.pptm`
- PDF
- ZIP
- 7-Zip

Excel/Sheets is intentionally excluded until the GenOffice spreadsheet component is installed, integrated, and verified. Do not expose Excel upload or publication choices before that gate passes.

Unsupported formats must be rejected or retained only as protected TPI-internal data. They must never receive an unprotected external download path.

## Protection model

### Read-only viewing

- Nova opens an authorized read-only preview without requiring the external download password.
- The original file remains private in TPI storage.
- There must be no public raw-object URL in the page, API response, or feed markup.
- Preview access must be checked server-side.
- Copy protection may deter ordinary copying, but screenshots and screen photography cannot be prevented.

### Download and redistribution

- Download is separate from viewing.
- A download requires an authorized, expiring link and a separately entered password.
- The password must not be placed directly in the URL.
- The author or Owner can grant download permission.
- Redistribution must be an explicit permission, not an implied consequence of download access.
- A grant should record recipient, issuer, expiration, attribution requirements, and revocation state.
- Downloaded Word and PowerPoint files should receive open/modify protection where the format supports it.
- ZIP and 7-Zip exports should use archive encryption.
- Passwords must not be stored in plaintext, and lost passwords must not be recoverable by ordinary staff actions.

### Format limitations

Password and edit protection is format-specific. If TPI cannot produce and verify a protected export for a format, that format must not be offered for external download.

## Implementation plan

### Phase 1 — Audit and design

- Review the current Nova article/document record and publication APIs.
- Review the existing community attachment and Shared Files paths.
- Identify the canonical author, source-document, attachment, and feed-post relationships.
- Confirm which GenOffice Docs and Slides reader/export capabilities are available to Nova.
- Define additive schema only; do not rewrite or delete existing document or attachment records.
- Define the exact permission states: view, download, edit, redistribute, revoke, and expire.

### Phase 2 — Nova destination controls

- Add explicit Community Feed and Shared Files destinations to Nova.
- Keep Education Center destinations unchanged.
- Keep StudioFlow’s Nova Edit handoff unchanged.
- Add a confirmation step showing where the document will appear.
- Require a title and author identity before sharing.
- Make feed posting optional unless the member selects it.

### Phase 3 — Shared-file records and feed handoff

- Create an additive shared-file record linked to the canonical Nova document.
- Reuse the existing feed attachment behavior where safe; do not duplicate file bytes unnecessarily.
- Create a feed card containing title, type, date, author, read-only viewer action, and protected download action.
- Ensure the same record appears in Shared Files with sorting/filtering by date and type.
- Keep deleted, hidden, or removed feed posts out of the visible repository.
- Preserve the author’s private My Files copy separately.

### Phase 4 — Nova read-only viewer

- Add a protected viewer route for supported Word, PowerPoint, and PDF files.
- Render the document or slides read-only.
- Keep editing disabled in the viewer.
- Show source author, publication date, file type, and attribution information.
- Provide a clear unavailable state for a format Nova cannot safely render.

### Phase 5 — Protected export and authorization

- Replace the current unprotected Shared Files download path with a protected export flow.
- Add author/Owner controls for issuing and revoking download permissions.
- Generate protected Word/PowerPoint exports where native protection is supported.
- Generate encrypted ZIP/7-Zip packages when the source format cannot provide the required protection.
- Add expiring signed download links and password verification.
- Add audit records for grants, downloads, redistributions, revocations, and failed password attempts.
- Never expose the storage object directly.

### Phase 6 — Verification

Use disposable local accounts and disposable files only.

- Nova authorization checks
- Education Center publication regression
- Community Feed publication regression
- Shared Files indexing regression
- Word read-only preview
- PowerPoint/Slides read-only preview
- PDF read-only preview
- ZIP/7-Zip protected package behavior
- Password-required download
- Password-required external opening/editing where supported
- Invalid password rejection
- Expired link rejection
- Revoked grant rejection
- Attribution display
- Author edit/delete permissions
- Owner/Admin moderation permissions
- Private My Files isolation
- Anonymous access rejection
- No raw storage URL exposure
- Mobile and desktop layout acceptance

## Release safeguards

- Work in a focused branch or isolated worktree.
- Use additive migrations only.
- Keep the feature behind a disabled-by-default release flag until local acceptance passes.
- Do not use owner production data for tests.
- Do not change StudioFlow files or StudioFlow deployment inputs.
- Run the focused Nova, Community Feed, Shared Files, and file-security checks first.
- Because the Worker/API and Nova paths are protected release surfaces, run the official full release preflight before deployment.
- Deploy only the certified candidate through the guarded production workflow.
- Perform live Firefox acceptance with disposable production QA data.
- Confirm the existing Education Center and StudioFlow behavior remains unchanged after deployment.

## Definition of done

- Authorized Nova users can create Word documents and slide decks.
- They can publish to Education Center without behavior changes.
- They can share to the Community Feed and Shared Files.
- Feed cards show title, type, date, and author.
- Nova opens supported files in read-only mode without an external download password.
- Downloads require authorization and a password.
- Redistribution permissions and attribution are recorded.
- Unsupported formats cannot bypass TPI protection.
- Authors can manage their own shared documents.
- Owners and authorized administrators can moderate all shared documents.
- My Files remains private.
- StudioFlow is unchanged.
- Focused and full release checks pass before production activation.

## Current starting point

The existing Shared Files repository is deployed and currently indexes files attached to visible community posts. Its current direct Open/Download behavior must be replaced by the protected viewer/export flow described above. This TODO deliberately records that next change without changing the already-deployed behavior tonight.
