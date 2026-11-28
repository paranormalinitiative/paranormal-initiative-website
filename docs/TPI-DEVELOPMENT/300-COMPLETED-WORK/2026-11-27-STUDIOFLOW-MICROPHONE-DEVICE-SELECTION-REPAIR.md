# StudioFlow microphone device selection and RØDE virtual routing repair

Date: 2026-11-27  
Status: DEPLOYED AND VERIFIED — SUPERSEDED BY THE 2026-11-28 PROGRAM-METER REPAIR

The device-selection and RØDE-routing repair recorded here remains deployed
behavior. The follow-up that makes visible host/program meters honor Mic
volume is recorded in
`2026-11-28-STUDIOFLOW-COMPLETE-AUDIT-AND-MIC-VOLUME-REPAIR.md`.

## Owner report and evidence

The production microphone meter was intermittently flat while the official
local Worker at `http://127.0.0.1:8787/studio/` metered the same physical RØDE
microphone correctly as **External Microphone**. Production later recovered
after Firefox permission and device activity without another deployment.

A separate physical-device audit reported that External Microphone delivered
audio while multiple RØDE Connect and RØDE Unify virtual inputs returned live,
unmuted tracks containing digital silence. Its temporary diagnostics were not
retained and it did not open the authenticated production setup screen, so the
measurements are supporting hardware evidence rather than live UI acceptance.

## Root cause

StudioFlow initialized an empty microphone selection from the first result of
`enumerateDevices()`. Browser enumeration order is not a user preference and
can differ by origin and permission state. Localhost and production therefore
could request different inputs, including a silent RØDE virtual route.

The microphone choice was not persisted. A refresh could select a different
first device. The capture lifecycle also allowed a slower earlier request to
finish after a newer selection and replace the active track.

## Repair

Authoritative StudioFlow source commit:
`da248595d95dc6bd531b1c2fd00dbe026c149614`.

Previous approved source:
`8ec382e23ff06d9f66207037ab0918106d28b325`.

- Initial capture omits the microphone device constraint and follows the
  operating system default.
- The selector adopts and names the track Firefox actually grants.
- Explicit microphone choices are persisted for the current browser origin.
- A saved choice is validated after permission exposes the complete device
  list; a stale device safely returns to the system default.
- Device enumeration and `devicechange` no longer assign the first microphone
  or override the active explicit selection.
- Capture requests use generations so a slower stale request cannot replace
  the creator's latest choice.
- A silent RØDE Connect or RØDE Unify virtual track receives routing-specific
  guidance while remaining selectable for creators who intentionally use it.
- The visual meter floor now extends to approximately -96 dBFS. Recording gain,
  Voice FX, program audio and speaker routing are unchanged.

## Verification

- StudioFlow TypeScript and Vite production build: PASS.
- Normal isolated Firefox setup, actual-track alignment, preference reload and
  stale-device fallback: **17/17 PASS**.
- Isolated Firefox with silent RØDE Connect first in enumeration and working
  External Microphone second: **21/21 PASS**. This includes system-default
  capture, explicit virtual selection, routing guidance, switching recovery,
  persisted preference, device refresh and overlapping-request ordering.
- Recording and storage regression: **35/35 PASS**, including playable saved
  recording bytes with non-silent microphone audio.
- Reproducible authoritative staging produced JavaScript
  `index-CdNlme-c.js` with SHA-256
  `3569d6069eb4920e87f59ae27e989699c84d382682b34104a3d68e74be901122`
  and unchanged CSS `index-CI0wV3H0.css` with SHA-256
  `83f67b5519bbe969a83cdbc563d6ceb84c3f9dd3c1750214232a36a24a5d15c3`.
- Guarded production preflight: **PASS**, 31 certified gates against website
  commit `daa610609c09bc8fabf901f26b999984e8f4ac01`.
- Release ID: `rel-daa610609c09-11cb5a7bdd80`.
- Deployed Worker version: `f09fbf8c-804d-46cf-89cc-ae2ba800acc6`.
- Verified rollback version: `6baf80f0-86e4-489a-a018-5909fc0f9f40`.
- Live anonymous production smoke: **10/10 PASS**.
- Live isolated Firefox Developer Edition acceptance: **65/65 PASS**.
- The new Worker version was confirmed to hold **100%** of production traffic.

## Site-wide reconciliation

StudioFlow creates one `useMediaDevices()` controller at application scope and
passes that same capture state and device-selection API to every current
microphone consumer. The repair therefore applies consistently to:

- creator Video Setup and its vertical speaking indicator;
- the live Studio microphone state and program recording input;
- Settings > Audio device selection and inline meter;
- guest setup device selection and speaking indicator;
- Voice FX input initialization and microphone switching; and
- reconnect, stale-device fallback, and browser `devicechange` handling.

Source inspection found no second StudioFlow microphone-selection engine that
could retain the old first-enumerated-device behavior. Recording and Voice FX
continue to consume the active shared stream; the repair does not create a
parallel raw microphone path or audible local monitor. The current-status,
source-to-live, runbook, deployment, overview, README, playback-contract, and
master-handoff Markdown records were reconciled to this release. Historical
release sections remain historical and were not rewritten as current facts.

Physical RØDE acceptance on the authenticated production origin remains
pending. No owner Studio, recording or owner browser storage was used during
automated acceptance. The guarded live acceptance used only its isolated
synthetic production account and disposable fixtures.
