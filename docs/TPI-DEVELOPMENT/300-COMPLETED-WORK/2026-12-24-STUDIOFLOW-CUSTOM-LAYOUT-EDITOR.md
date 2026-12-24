# StudioFlow Custom Video Layout Editor

Date: 2026-12-24

Status: **DEPLOYED AND LIVE VERIFIED**

## Outcome

StudioFlow now provides the custom video layout editing workflow needed for
camera placement. The creator can open **Edit layout** beside the preset tray,
or use **Edit Video Layout** from the Scene/custom-video three-line menu, then
move and resize the camera composition directly on the stage editor.

The editor supports:

- camera slots, dynamic guest-grid slots, and media slots;
- pointer drag movement and eight resize handles;
- edge/center snapping guides;
- Arrow-key nudging, with Shift for faster movement;
- Reset, Cancel, Save, and Save as new.

The saved geometry is normalized to percentages, attached to the active Scene,
and shared with the DOM stage and canvas compositor. This keeps the saved
placement functional during the actual Studio preview/composition path instead
of limiting it to an editor-only mockup. Save as new creates a named custom
layout version for the active Scene.

## Release identity

- Website release: `rel-a024d202385e-25bdb5079847`
- Website source commit: `a024d202385e6f1cef505c8d5e3a7ebcd5f630b4`
- StudioFlow source commit: `402f63896d774857c7572011d31519b5f6ba145e`
- Website Worker: `05113e4f-5ff8-4d76-9185-53dbf230f15c`
- StudioFlow Worker: `ebd062b3-b6e2-4684-9dc6-c834de9f6949`
- Nova Worker: `f444693c-4119-4eae-aafc-318e3672c70f`
- Rollback Worker: `b65ff26f-6ec5-475b-b0be-d98bafa03741`

## Verification evidence

- Full Tier 1 preflight: **65 certified gates passed**.
- Custom layout source contract: **5/5 passed**.
- Firefox StudioFlow interaction regression: **32/32 passed**.
- Production smoke: **10/10 passed**.
- Live isolated Firefox acceptance: **67/67 passed**.
- Focused live custom-layout/Voice FX audit: **18/18 passed**.

The live audit specifically verified the Scene action menu, editor dialog,
resize handles, keyboard camera movement, media-slot insertion, Scene save,
custom-video Edit Video Layout, Voice FX Ready/activation, and Hear my voice
monitoring. The release made no production schema migration, R2 deletion,
Crossroads mutation, or owner-profile/browser-storage change.

## Files and regression coverage

- `creator-studio/src/LayoutEditor.tsx`
- `creator-studio/src/App.tsx`
- `creator-studio/src/styles.css`
- `scripts/verify/tpi-studioflow-custom-layout-editor.mjs`
- `scripts/verify/tpi-studioflow-091-video-setup.mjs`
