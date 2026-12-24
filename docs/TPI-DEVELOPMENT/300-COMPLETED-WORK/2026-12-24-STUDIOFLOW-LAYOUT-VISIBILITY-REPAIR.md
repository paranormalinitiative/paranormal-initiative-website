# StudioFlow Single-Participant Layout Visibility Repair

Date: 2026-12-24  
Status: **DEPLOYED AND LIVE VERIFIED**

## Problem

The eight screen-setup buttons rendered and updated the selected scene state,
but the stage looked unchanged when one participant was on stage. The scene
three-line menu and custom-video “Edit Video Layout” action were also part of
the audit because the layout editor must be reachable from both workflows.

## Root cause

The generic `.program-live-grid.count-1` CSS reset appeared after the
layout-specific rules. Its full-screen tile and transparent background styles
overrode the one-person versions of split, grid, spotlight, news, and cinema.
The React handler and `aria-pressed` state were working; the visual compositor
was hiding the result.

## Repair

- Added layout-specific one-person framing after the generic reset.
- Preserved the normal full-screen behavior for Speaker view, Screen share
  without an active share, and Picture-in-picture without a second tile.
- Kept the selected split/grid compositions ready for additional participants.
- Restored immediate Spotlight, News, and Cinema composition; Cinema now keeps
  its letterbox bars and `7% 9%` stage padding.
- Added a source contract and extended the Firefox video-setup regression to
  add the host to stage, click Cinema, and verify computed stage framing.

## Verification

Release `rel-e404dac4b5f7-56c7bf648c39` was certified and deployed from website
commit `e404dac4b5f708074102902cdb57bc1f85632ae0`, using StudioFlow source
commit `e7973b0b44e33bf58f6a358e1f221deafc1e1329`.

- Full Tier 1 preflight: **64 certified gates passed**.
- Firefox Developer Edition local release acceptance: **67/67**.
- Focused video-setup, Voice FX, and layout regression: **28/28**.
- Live anonymous production smoke: **10/10**.
- Live Firefox production acceptance: **67/67**.
- Live custom-host audit: **13/13**, including:
  - scene three-line menu opens;
  - scene “Edit Video Layout” focuses the editor;
  - custom-video “Edit Video Layout” focuses the editor;
  - Cinema renders `program-live-grid layout-cinema count-1`;
  - Cinema computes `padding: 7% 9%` and the letterbox gradient;
  - Voice FX reaches Ready and enables without error;
  - Hear my voice enables without monitor error.

Deployed versions: website Worker
`b65ff26f-6ec5-475b-b0be-d98bafa03741`, StudioFlow Worker
`8e78caf7-1938-4321-82e0-d5a09512f56b`, and Nova Worker
`b34d85f4-9008-47c7-aa52-e04171c48938`.

No production schema migration, R2 deletion, owner browser-storage change,
credential change, or unrelated application behavior change was made.
