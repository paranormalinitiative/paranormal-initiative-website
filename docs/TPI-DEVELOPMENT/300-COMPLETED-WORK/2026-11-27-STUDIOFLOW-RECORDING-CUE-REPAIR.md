# StudioFlow Recording Cue and Save-State Repair

Date: 2026-11-27
Status: Implemented in source and staged for guarded release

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

## Implementation evidence

- Authoritative StudioFlow source commit:
  `8854ee28320e4a1185a4cec74970615da9c62412`
- Deterministic staging command:
  `node scripts/stage-studioflow-authoritative.mjs --apply`
- Reproducible source builds: passed.
- Focused playback verification: 21/21 passed.
- Source build: passed with TypeScript and Vite.

## Intentional contract change

This supersedes the former behavior in which Record/Stop never interacted with
Intro/Outro playback. The current contract is maintained in
`docs/TPI-DEVELOPMENT/TPI-STUDIOFLOW-PLAYBACK-CONTRACT.md`.
