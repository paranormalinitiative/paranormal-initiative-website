# StudioFlow Microphone Level Meter Repair

Date: 2026-11-27
Status: Implemented in source, staged, and locally verified; pending guarded production release

## Owner-visible change

The Audio tab in StudioFlow Settings now keeps the microphone level meter
active while the selected microphone is connected. The setup screen and the
Audio tab use the same live input signal, so speaking into the selected
microphone produces a visible level response in both places.

The meter uses a zero-gain downstream sink to keep the browser's analyser graph
processing without monitoring the microphone through the speakers. This avoids
feedback while preserving the existing recording and program-audio behavior.

## Implementation evidence

- Authoritative StudioFlow source commit:
  `cf2d0b9c318c8c1601c44d81d2fff35f7c72b796`
- Source build: passed with TypeScript and Vite.
- Authoritative staging: passed with reproducible builds and exact asset-hash
  parity.
- Isolated Firefox setup verification: the setup meter responded to synthetic
  microphone audio, and the new Audio-settings meter assertion also passed.
- The saved-recording microphone-audio regression remains covered by
  `TPI-STUDIOFLOW-035`.

## Regression coverage

`scripts/verify/tpi-studioflow-091-video-setup.mjs` now verifies both the setup
meter and the Audio-settings meter against synthetic capture. The existing
Voice FX check remains a separate assertion and is not part of the meter path.

## Intentional behavior

No microphone monitoring was added. The visible meter is diagnostic only; it
does not route the microphone to the selected speaker or headphones.
