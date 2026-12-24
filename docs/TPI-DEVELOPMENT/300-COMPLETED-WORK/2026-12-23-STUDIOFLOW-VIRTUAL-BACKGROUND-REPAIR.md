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

The guarded production release completed as `rel-2fc409aafb2f-3f4b6cdde5c0` from website commit `2fc409aafb2f0ed2a54814468a3e053b5e469a75` and StudioFlow source commit `fb17461356e54b5fd37dab51589fcdfc41d721cb`.

- Front door Worker: `4e20c196-9180-450c-909d-725509ea7cdb`
- StudioFlow service Worker: `f6d5ebf7-3e32-44e1-af5c-96442d09bae2`
- Nova service Worker: `52934b61-1ee4-4123-ac39-00b7569c00b4`
- Anonymous production smoke: 10/10 passed.
- Isolated production Firefox acceptance: 67/67 passed.
- Focused production Firefox visual-effects acceptance: 5/5 passed. The live MediaPipe assets loaded; Blur camera produced a ready processed canvas, Nebula produced a ready processed canvas, and the rendered output changed between the two effects.
