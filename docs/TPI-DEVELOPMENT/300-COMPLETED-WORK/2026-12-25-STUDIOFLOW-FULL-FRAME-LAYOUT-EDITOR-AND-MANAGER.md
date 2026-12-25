# StudioFlow full-frame layout editor and layout manager

Date: 2026-12-25  
Release: `rel-73246b51ca6a-32a5d09db46b`  
Status: DEPLOYED AND VERIFIED IN PRODUCTION

## Owner-visible problem

The Edit layout control opened an editor whose selection boxes did not line up
with the live video stage. The editor canvas sat below the toolbar as a flex
child and had its own inset, while the compositor used the complete program
frame. Save and Save as new also appeared unreliable because the custom layout
was not consistently exposed through the layout catalog/tray and there was no
layout manager for visibility or ordering.

## Repair

- Made the editor canvas an absolute full-stage overlay using the same program
  frame as the compositor.
- Kept the toolbar and help text above the canvas as overlays, so they cannot
  change the geometry coordinate system or hide the real stage background.
- Preserved drag, resize handles, snapping, keyboard nudging, Reset, Cancel,
  Save, and Save as new.
- Added Add item entries for Camera slot, Dynamic camera grid, and Media slot.
- Persisted saved custom layouts to both browser configuration slices before
  closing the editor and catalogued them beside the built-in layouts.
- Added Studio settings > Layouts for visibility, ordering, creating a custom
  layout, and reopening a custom layout for editing.
- Kept Cinema's stage background visible instead of putting a dark editor
  background over the production frame.

## Verification

- StudioFlow production build: passed, 1,608 modules.
- Official local Worker `http://127.0.0.1:8787`: video setup regression 37/37.
- Custom layout static contract: 11/11.
- Full guarded certification: 40/40 gates.
- Live anonymous production smoke: 10/10.
- Live isolated Firefox Developer Edition acceptance: 67/67.
- New website Worker confirmed at 100% traffic.

## Root cause

The mismatch was a coordinate-space bug, not a camera-size calculation bug.
The editor used a separate layout box below the editor controls, while the
live compositor positioned items against the complete program frame. The fix
makes both surfaces use the same frame and keeps controls out of that
coordinate space.

## Source and deployment identity

- Website release source: `73246b51ca6a0f2f15635ac9398c1af19139272b`
- StudioFlow source: `c754c7f98fe1f5785d4e22b79e44687296f37257`
- Website Worker: `3f215dc6-ff8b-49fe-9f8e-5f4aaae8a95e`
- StudioFlow Worker: `0cfa62e5-6531-4f25-a1a3-1cb0e0e4018a`
- Nova Worker: `90b3a4c1-af78-47d0-8e8a-687a9ee35833`
- Website rollback: `f44fe32e-617b-415d-9be8-c0425e521a88`

Owner workflow after a hard refresh:

1. Open `Edit layout` beside the layout tray.
2. Add or select items, then drag/resize them on the stage.
3. Choose `Save` or `Save as new`.
4. Open Studio settings > `Layouts` to show/hide, reorder, create, or edit
   custom layouts.
