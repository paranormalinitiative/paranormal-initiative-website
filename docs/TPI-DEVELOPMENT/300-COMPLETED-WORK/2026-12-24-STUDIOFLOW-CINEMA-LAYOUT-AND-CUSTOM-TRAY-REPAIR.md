# StudioFlow Cinema Layout and Custom Tray Repair

Date: 2026-12-24  
Status: **DEPLOYED AND LIVE VERIFIED**

## Outcome

The Cinema preset no longer covers the program background with a dark overlay.
The layout tray also keeps saved custom layouts visible after hydration,
refresh, and Studio switching. Creating a layout with **Save as new** now
persists it before the editor closes, so the new layout is not lost in a save
race.

## Root causes

- Cinema had an explicit `linear-gradient` background on both its normal and
  single-participant stage rules. Those rules were changed to a transparent
  background so the selected real stage background remains visible.
- Workspace hydration restored saved scenes but did not update the React
  custom-layout catalog state. The tray therefore could render without the
  custom layout after hydration.
- The tray now derives a safe catalog from both `studioflow.customLayouts` and
  Scene geometry, preserving current and legacy custom layouts while state
  converges.
- `Save as new` previously depended on a later debounced workspace save. It now
  writes both browser configuration slices synchronously and calls the current
  workspace save with `force: true` before closing the editor.

## Verification

- Official local Worker restarted with owner control on port `8787`.
- StudioFlow production build: passed, 1608 modules.
- Custom layout source contract: **9/9**.
- Official local Firefox Developer Edition interaction acceptance: **36/36**.
- Full Tier 1 release preflight: **40 certified gates passed**.
- Anonymous production smoke: **10/10**.
- Live isolated Firefox Developer Edition acceptance: **67/67**.
- New Worker version confirmed at **100% traffic**.

The browser runs used isolated disposable Firefox profiles and did not access
the owner's browser profile or Studio data.

## Release evidence

- Release: `rel-6c897fa10c8c-84f8f531c2cc`
- Website source commit: `6c897fa10c8c9a48652cb68bf62fe2ea5c54acc1`
- StudioFlow source commit: `4688e8bdb1f6953b2ea22c58319402aae5fda05c`
- Website Worker: `f44fe32e-617b-415d-9be8-c0425e521a88`
- StudioFlow Worker: `0b82f143-134f-4efa-8af3-48f39245aba0`
- Nova Worker: `cbc3c33f-9241-4d91-9480-5ee0fb400b51`
- Rollback Worker version: `a4e46ccd-ac21-4ef9-9877-f65ec44a8582`
- Manifest digest: `12414c6fa6aa7b13cda7710d299e3a7402bb5a11705448b16193eae5b0180012`

No production schema migration, R2 deletion, Crossroads mutation, or owner
browser-storage change was made.
