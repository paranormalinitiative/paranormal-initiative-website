# StudioFlow Voice FX custom-host repair — 2026-12-24

Status: **DEPLOYED AND LIVE VERIFIED.**

## Root cause

StudioFlow's custom production host is `studio.paranormalinitiative.com`, but
the Voice FX resolver only detected the `/studio/` pathname. On that host it
requested `/voice-fx-worklet.js`, which returned a 404. The deployed service
owns the worklet at `/studio/voice-fx-worklet.js`. That failed processor start
left the panel showing a misleading Active state while disabling Hear my voice.

## Repair

- The Voice FX asset resolver now recognizes the custom Studio host and uses
  `/studio/` for the worklet request there, while preserving the Vite-root
  development path.
- The quick status now says Active only when the processor is ready; failed
  startup is shown as Unavailable and disables the misleading toggle.
- Added `verify:studioflow-custom-host-voicefx` and wired it into protected
  StudioFlow release preflight.
- Regenerated and staged the authoritative bundle from source commit
  `10d00ff160b48b57a791348960acf5830ada8235`.

## Evidence

- Source contract: 4/4.
- Authoritative build: two reproducible builds matched.
- Local protected Firefox acceptance: 67/67.
- Focused local microphone/Voice FX regression: 27/27 for both activation and
  quiet-input suites.
- Production anonymous smoke: 10/10.
- Production live Firefox acceptance: 67/67.
- Live custom-host Firefox check:
  `/voice-fx-worklet.js` = 404 as expected,
  `/studio/voice-fx-worklet.js` = 200 JavaScript,
  Voice FX = Ready, processed meter = `-23 dBFS`, Voice FX enable = passed, and
  Hear my voice toggle = passed with no monitor error.

## Release

Release `rel-42845d452efc-e7a7ebf5b068` deployed website Worker version
`5accef88-fbde-4b6c-91f9-8c18f7346bf2`. The independent StudioFlow service is
version `3c3b1498-15a8-4a14-937b-1d82040fada4`; Nova is
`e059a6e3-26a2-4b83-90d4-4cb2803222fa`. The website rollback target is
`42230fb9-9e6c-45bc-b562-673314518152`; StudioFlow's previous version was
`65531e9d-bb3f-4f5b-bcbe-0813291be951`.

No owner Studio, recording, credential, Crossroads, production schema, or R2
data was changed by this repair.
