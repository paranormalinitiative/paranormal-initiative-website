# StudioFlow saved custom layout catalog repair

Date: 2026-12-24  
Status: **DEPLOYED AND LIVE VERIFIED**

## User-visible result

When a member opens the custom video layout editor and chooses **Save as
new**, the new named layout now appears with the other layout choices in the
screen-setup tray. Selecting it applies the saved camera, guest-grid, and
media geometry to the active Scene. The catalog is browser-local to the
member's Studio, survives refresh and Studio switching, and does not alter
the main stage background or the existing built-in presets.

## Root cause

The editor previously generated a new layout ID and attached the geometry only
to the active Scene. The tray was rendered exclusively from the built-in
`layoutOptions` list, so the saved layout had no catalog entry and could not
be selected after the editor closed.

## Implementation

- Added the `studioflow.customLayouts` browser-local catalog and hydration.
- Migrated legacy custom geometry found on existing Scenes into that catalog.
- Upserted named layouts during **Save as new** and immediately persisted the
  catalog.
- Rendered custom layouts beside the built-in layout buttons with a custom
  marker and pressed state.
- Applied cloned custom geometry when a custom tray button is selected and
  cleared custom geometry when a built-in preset is selected.
- Included the catalog in Studio workspace bridge/default state handling and
  reset it for a newly created Studio.
- Added regression coverage for the tray button, catalog persistence, and
  selected state.

## Source and release evidence

- Canonical source: `creator-studio/src/App.tsx`
- Workspace bridge: `studio/workspace-bridge.js`
- Asset-state bridge: `studio/workspace-asset-state-bridge.js`
- Focused regression: `scripts/verify/tpi-studioflow-091-video-setup.mjs`
- Static contract: `scripts/verify/tpi-studioflow-custom-layout-editor.mjs`
- StudioFlow source commit: `a8a32463589af9ebde9f073edc7b1ffc637d956f`
- Website release commit: `7343559ea5e71d94c220f030c0003d82c1172339`
- Release: `rel-7343559ea5e7-e68e3cd4918c`
- StudioFlow Worker: `7f9196e8-4ec0-408e-96a1-4bed6eabf1b3`
- Website Worker: `a4e46ccd-ac21-4ef9-9877-f65ec44a8582`
- Nova Worker: `cc0e717f-66a0-4512-b836-a3eb378912dd`

## Verification

- Creator Studio production build: passed.
- Custom layout static contract: **6/6**.
- Official local Worker Firefox interaction regression: **34/34**.
- Authoritative staging reproducibility and bundle comparison: passed.
- Guarded StudioFlow preflight: **40 certified gates**.
- Live anonymous production smoke: **10/10**.
- Live isolated Firefox Developer Edition acceptance: **67/67**.

No production schema migration, R2 deletion, Crossroads mutation, or owner
browser-storage change was performed.
