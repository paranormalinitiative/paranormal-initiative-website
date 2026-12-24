# StudioFlow Virtual Background Repair

## Scope

Repair the Visual Effects controls so `Blur camera` preserves the presenter while softening the room behind them, and built-in stage backgrounds visibly replace the backdrop in the live Studio stage and program compositor.

## Root cause

The previous implementation applied a CSS blur to the entire camera element. Stage images were drawn behind a full-frame camera tile, so the camera covered them completely. Neither path isolated the presenter from the background.

## Implementation

- Added the pinned `@mediapipe/selfie_segmentation` runtime to the authoritative StudioFlow source.
- Added the MediaPipe model, loader JavaScript, and WASM runtime assets under `/studio/mediapipe/`.
- Added a processed camera canvas that uses the segmentation mask to keep the presenter sharp.
- `Blur camera` now draws a blurred copy of the camera outside the presenter mask.
- Built-in stage backgrounds now draw outside the presenter mask in the visible preview, live stage, and program compositor.
- The compositor falls back to the raw camera frame until the processed canvas is ready.
- Selected MediaPipe CPU inference for Firefox compatibility; the WebGL graph could initialize without returning a mask for a MediaStream-backed camera.
- Loaded MediaPipe's UMD bundle through its browser global instead of treating it as a named ES export, which had left the constructor unavailable at runtime.
- Added source checks that reject the old whole-camera CSS blur shortcut.

## Verification

- Source production build passed.
- Visual Effects, Voice FX, and Destination architecture checks passed.
- Authoritative staging built the pinned source commit twice with identical output.
- Staged JavaScript and CSS matched the release baseline.
- MediaPipe runtime assets were included in the staged `/studio` bundle.
- The official local Worker passed the focused visible-Firefox flow: approved QA login, runtime asset loading, Blur camera readiness, Nebula stage-background readiness, and rendered-output change between the two effects.

## Release evidence

Release ID, Worker versions, live asset responses, and Firefox acceptance evidence are recorded here after the guarded production release completes.
