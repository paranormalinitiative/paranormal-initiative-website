# TPI-ARCH-003 — Durable Application Boundaries

Date: 2026-11-28  
Status: **DEPLOYED AND LIVE VERIFIED**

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

## Production completion

The boundary release was certified and deployed through the maintained release
runbook. The boundary suite passed 7/7; full application certification passed
50 gates; the corrected deletion acceptance passed 38/38 in Firefox and Chrome;
production smoke passed 10/10; and live isolated Firefox acceptance passed
65/65. Release `rel-9aa7d98cf051-5649fe133440` deployed Worker version
`97f4e375-b5ec-4da0-bded-037e2319b74c` at 100% traffic. The immediate rollback
version is `0994ee34-a351-4736-b0c5-e4db53ec4803`.

The deployed release made no production D1/R2 changes and did not modify
recordings, Studios, Groups, member entitlements, permissions, or Nova
documents. A later test-only commit tightened the deletion acceptance so a
reported browser failure cannot be hidden by a successful process exit; the
protected application bytes were unchanged.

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
