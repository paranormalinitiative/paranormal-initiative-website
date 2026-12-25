# StudioFlow Cinema editing and save durability repair

Date: 2026-12-25  
Release: `rel-026a5e7d64f3-a700dc50a93d`  
Status: DEPLOYED AND VERIFIED IN PRODUCTION

## Owner-visible problem

Clicking Edit layout from Cinema did not provide the real Cinema camera
geometry. The editor could also appear to save while the persistence call had
failed because it closed immediately without checking the result.

## Repair

- Cinema now opens with its actual letterboxed camera geometry in the editor.
- The camera box is aligned to the full program frame and can be dragged and
  resized directly over the visible program background.
- Save persists the active Scene and custom-layout catalog before closing.
- Save remains disabled while persistence is in progress.
- A failed save keeps the editor open, reports the error, and allows retry.
- The same behavior applies to the three-line scene/custom-video editor entry
  points.

## Owner workflow

1. Hard refresh `https://studio.paranormalinitiative.com/studio/`.
2. Select the Cinema layout in the screen-setup tray.
3. Click **Edit layout**.
4. Click the camera box, drag it, or use a resize handle.
5. Click **Save** and wait for the editor to close.

If persistence fails, the editor stays open and shows the retryable error
instead of losing the draft.

## Verification

- StudioFlow production build: passed, 1,608 modules.
- Official local Worker `http://127.0.0.1:8787`: video setup regression 39/39.
- Custom layout source contract: 12/12.
- Full guarded certification: 40/40 gates.
- Site-wide responsive audit: 1,340/1,340.
- Six-theme visual acceptance: 204/204.
- Live anonymous production smoke: 10/10.
- Live isolated Firefox Developer Edition acceptance: 67/67.
- New website Worker confirmed at 100% traffic.

## Root cause

Cinema was routed through the generic custom-layout initializer, so the editor
did not represent the built-in Cinema compositor. Separately, the save handler
closed optimistically after starting the workspace save, hiding rejected or
false persistence results. The repair uses Cinema's compositor geometry and
makes closing conditional on a confirmed save.

## Source and deployment identity

- Website release source: `026a5e7d64f3cf0804c1c3629293558513014dc3`
- StudioFlow source: `e4b494da704870819d0b7551ffbddbb62ad885a1`
- Website Worker: `9639222f-432b-492f-ad8f-76188054fefa`
- StudioFlow Worker: `fd977cc8-f3ac-4f3f-80d4-72a6c3f2bcc8`
- Nova Worker: `b0cc439c-c2df-4a60-849b-3131afb6686e`
- Website rollback: `3f215dc6-ff8b-49fe-9f8e-5f4aaae8a95e`
