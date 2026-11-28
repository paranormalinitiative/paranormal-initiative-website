# TPI-ARCH-003 — Durable Application Boundaries

Date: 2026-11-28  
Status: **IMPLEMENTED LOCALLY — RELEASE VERIFICATION REQUIRED**

## Objective

Make ordinary website updates safe for StudioFlow, Nova, Groups, and member
permissions. The protected applications must keep their own entry-document
bootstrap and theme behavior, while the release system must carry their
approved bytes forward unchanged unless the application or a shared runtime
boundary is intentionally changed.

## Implemented boundary

- The Worker classifies `/studio/`, `/nova/`, and `/content-editor-nova/` as
  protected application namespaces.
- Website theme bootstrap code is injected only into website-bound HTML.
- StudioFlow continues to own its theme adapter and maps the member's selected
  site theme to its own presentation tokens.
- Nova and Nova Content Editor now own the same theme bootstrap inside their
  application entry documents.
- The similarly named public converter asset remains outside the protected
  Nova namespace.
- Local development keeps its request guard; production protected application
  HTML is no longer rewritten at request time.
- The architecture suite is part of the full release profile.

## Preservation rules

This work does not change Groups/Paranormal Teams routes, membership roles,
member entitlements, Studio records, recordings, Nova documents, or production
data. Application access remains server-authorized. Theme colors remain
available, but website CSS and HTML transforms cannot silently become part of
StudioFlow or Nova.

## Required release evidence

Before production completion, the maintained runbook must be followed:

1. Run the application-boundary suite and all existing ARCH-001 suites.
2. Build both Nova outputs and verify the protected application hashes.
3. Run the impact-aware full preflight, including isolated Firefox acceptance.
4. Deploy only the certified candidate through the guarded production command.
5. Verify live StudioFlow and Nova entry documents, theme behavior, Groups
   isolation, and member permission boundaries.

## Explicit non-goals

- No separate Groups role model is introduced.
- No StudioFlow or Nova data is migrated, deleted, or rewritten.
- No production database or object-storage operation is part of this change.
- No application is removed from release certification; the boundary is made
  explicit and testable instead.
