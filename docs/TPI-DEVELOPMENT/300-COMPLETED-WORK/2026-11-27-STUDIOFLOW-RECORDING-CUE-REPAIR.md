# StudioFlow Recording Cue and Save-State Repair

Date: 2026-11-27
Status: Implemented, staged, and locally verified; pending guarded production release

## Owner-visible change

StudioFlow program recording now follows a predictable recording sequence:

- Record starts the recorder and plays the assigned Intro automatically.
- If no Intro is assigned, recording begins on the normal demo scene.
- Stop plays the assigned Outro before the recorder is stopped and the file is
  finalized.
- If no Outro is assigned, the recorder stops immediately.
- Manual Intro/Outro previews remain independent and do not stop a recording or
  livestream.

Automatic Intro/Outro scene changes are transient program cues. They are not
 written into the selected Studio's saved active-scene setting, preventing the
 workspace autosave indicator from cycling through false `Saving` /
 `Unsaved changes` states during a recording.

The Record header action remains the primary production control. Add
destination is now a secondary outlined action. One-off recordings may leave
Owning Studio unselected and still save to the StudioFlow Library.

An Intro/Outro media error returns the stage to the normal scene and allows the
recording-stop path to finish instead of leaving the production stuck in a
stopping state. Abort errors from browser media startup are reported with a
specific recovery message.

The refresh path now rehydrates saved Intro/Outro `blobKey` metadata whenever
workspace activation delivers it after the first render. Automatic production
cues require a playable local or server URL; when a saved Intro is still
hydrating, recording retries it briefly and then continues on the live scene.
The visible stage also explicitly starts the clip after media data is loaded.

The follow-up recording-storage repair hardens the saved output path as well:

- MediaRecorder now prefers broadly decodable VP8 WebM output before VP9.
- Completed recordings are decode-checked before they are indexed in Library.
- Library hydration decode-checks browser-stored recordings after refresh.
- An unreadable result is reported as a failed save while its recovery
  checkpoint is retained instead of presenting a broken video card as saved.

The microphone recording repair closes the remaining audio-path regression:

- A missing microphone-volume preference now defaults to full microphone gain;
  an absent browser-storage value can no longer coerce to zero and mute the
  live microphone in the program mix.
- An intentionally saved microphone-volume preference is still respected.
- The recording/storage regression now decodes the saved recording and checks
  for non-silent audio data, so a recording containing only Intro/Outro audio
  cannot pass as a healthy live recording.

## Implementation evidence

- Authoritative StudioFlow source commit:
  `39302c932b6ab30fc8e91f5d82b967127174f181`
- Deterministic staging command:
  `node scripts/stage-studioflow-authoritative.mjs --apply`
- Reproducible source builds: passed.
- Focused playback verification: 23/23 passed.
- Recording and storage verification: 35/35 passed, including real browser
  decode and non-silent audio verification of the saved Library recording.
- Source build: passed with TypeScript and Vite.

## Intentional contract change

This supersedes the former behavior in which Record/Stop never interacted with
Intro/Outro playback. The current contract is maintained in
`docs/TPI-DEVELOPMENT/TPI-STUDIOFLOW-PLAYBACK-CONTRACT.md`.
