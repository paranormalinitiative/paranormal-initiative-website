# StudioFlow permanent-deletion acknowledgement repair

Date: 2026-11-27  
Status: **DEPLOYED AND VERIFIED**

## Owner report

The owner could not activate **Delete Studio and Its Contents Permanently** for
the browser-local Studio `The Paranormal Initiative`, even after entering the
exact Studio name. The supplied production screenshot showed the complete
inventory and correct name, but the final action remained disabled.

No owner Studio, recording, recovery snapshot, browser storage, D1 row or R2
object was modified while investigating or verifying this report.

## Root cause

The additional contents-deletion acknowledgement was still unchecked. It was
implemented as a button with `role="checkbox"`, but it had no deletion-specific
CSS, visible checkbox, checked indicator, required label or explanation near
the disabled submit action. It therefore appeared to be static gray text.

The safety state was operating as designed: exact-name entry alone must not
authorize deletion of exclusively owned recordings and media. The defect was
that the required second action was not visibly identifiable or diagnosable.

Git history in the StudioFlow source and website integration repositories was
reviewed. The guarded two-mode deletion implementation originated in source
commit `859febc`; the browser-local classification repair was released in
website commit `98e0ac8`. Neither implementation included styling for
`.studio-delete-ack`, so this was longstanding missing presentation rather than
a recent removal of a previously working indicator.

## Repair

Authoritative StudioFlow source commit:
`32bcb43710489db462a20a180dc71b9c379769ef`.

- Added a visible 20-pixel checkbox indicator to the acknowledgement control.
- Added a clear **Required** instruction before the acknowledgement.
- Added an unmistakable checkmark and green confirmed state after selection.
- Styled the two deletion modes so the selected scope is visible.
- Added live guidance identifying whether the remaining gate is inventory,
  acknowledgement, exact-name entry or a server safety block.
- Added a ready message only after all safeguards are satisfied.
- Stacked scope and action controls at narrow viewport widths.
- Preserved the complete inventory requirement, exact-name comparison,
  additional contents acknowledgement, active-production guard, optimistic
  version pinning, shared-data retention and both deletion modes.

## Regression coverage

The maintained `tpi-studioflow-130-deletion-button.mjs` suite now verifies in
isolated Firefox Developer Edition and Chrome profiles that:

- the unchecked acknowledgement has a visible box;
- exact-name entry alone does not bypass acknowledgement;
- the disabled-state message identifies the missing acknowledgement;
- selecting acknowledgement produces a visible checked state;
- acknowledgement plus the exact name enables contents deletion;
- clearing acknowledgement disables deletion again;
- the dialog remains usable at a narrow viewport;
- a disposable Studio can still be deleted through the real UI;
- an active production remains blocked with its reason visible.

The focused result is **38/38 PASS**. The broader deletion-safety suite is
**26/26 PASS**. All browser fixtures were uniquely named disposable test
Studios in isolated profiles and were removed after verification.

The focused suite is now part of the guarded StudioFlow release preflight so a
future loss of the indicator, guidance or acknowledgement state blocks release.

## Source-to-live state

The committed source was built twice from a clean detached worktree. Both
builds produced identical assets:

- JavaScript: `index-BWG4HXLx.js` —
  `a3d41cb9374ed28f17e306296bbfcf46d89af2f928cc59a626ba65d072f3aa64`
- CSS: `index-BtumpPU8.css` —
  `4e923b684592e5a78d523b4390a7854bec01d33aedc697df1925e691c8eb4251`

The build was staged in the website repository and verified locally at the
authoritative Worker URL `http://127.0.0.1:8787/studio/`. Local verification
was kept distinct from the later production release below.

## Production release

The exact certified candidate was deployed through the guarded production
workflow on 2026-11-27.

| Item | Result |
|---|---|
| Website release commit | `9fd2a6782cce98e7f4dd7978639907a17ed01249` |
| StudioFlow source commit | `32bcb43710489db462a20a180dc71b9c379769ef` |
| Release ID | `rel-9fd2a6782cce-196b7ca00dc8` |
| Deployed Worker | `8946bc7e-97d2-4436-82ab-43af6c230f7f` |
| Rollback Worker | `0cd7478c-4e76-4ea0-b89f-6d988c786812` |
| Final traffic | 100% on the deployed Worker |
| Preflight | PASS — 41 certified gates |
| Live anonymous smoke | PASS — 10/10 |
| Live isolated Firefox acceptance | PASS — 65/65; owner profile untouched |

The guarded deployment uploaded the new JavaScript, CSS and StudioFlow entry
point and reported the recorded deployed Worker version. No schema migration,
production D1 mutation or production R2 mutation was part of the release.

A separate live deletion-specific run was not executed because it would create
and permanently delete production QA records and requires separate explicit
owner approval for that destructive production operation. This limitation does
not weaken the verified local deletion result: the exact deployed bytes were
sealed from the 41-gate candidate, which included the 38/38 acknowledgement
suite and 26/26 deletion-safety suite. Owner-session confirmation remains the
final observation for the specific browser-local Studio shown in the report.

