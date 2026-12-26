# StudioFlow avatar audio fallback and microphone-driven voice ring repair

Date: 2026-12-26  
Release: `rel-e057da51c7ce-2266a9386e1d`  
Status: DEPLOYED AND VERIFIED IN PRODUCTION

## Owner-visible problem

An uploaded avatar could exist in StudioFlow but remain unused when the camera
was turned off because the saved Audio avatars preference was disabled. The
avatar also was not guaranteed to be warm before the camera transition, the
camera-off frame could use a non-circular style, and the voice ring was
breathing on its own instead of following the speaker's voice.

## Repair

- Preload the saved avatar image as soon as it is loaded from local storage.
- Automatically enable Audio avatars when an uploaded avatar is restored or
  newly saved, so it is ready when the camera is turned off.
- Force the live camera-off avatar inside the voice-ring wrapper to a circular
  frame.
- Keep the voice ring driven by `programMicLevel`; remove autonomous CSS
  animation so the DOM ring's scale and opacity move only with microphone
  level, with a short smoothing transition. The recording compositor uses the
  same microphone-level input.
- Added a focused Firefox regression covering avatar upload, camera-off stage
  fallback, circular geometry, Voice FX availability, and no-autopulse ring
  behavior.

## Verification

- Focused official-local Firefox avatar/audio regression: 11/11.
- Full guarded Tier 1 certification: 40 gates passed.
- Local isolated Firefox StudioFlow acceptance: 67/67.
- Live anonymous production smoke: 10/10.
- Live isolated Firefox Developer Edition acceptance: 67/67.
- New website Worker confirmed at 100% traffic.
- No owner Studio, owner browser profile, Crossroads data, or production media
  was used or modified by the verification suites.

## Source and deployment identity

- Website release source: `e057da51c7ce39dd4d8a8bb6a80a544c08ea621c`
- Authoritative StudioFlow source: `4e8e8b8db0fa54aac6a5836244a11b59aecd9022`
- Website Worker: `1a9b3d13-2460-424b-b41f-907fd1494296`
- StudioFlow Worker: `aef141a3-0457-4388-82ba-d1d2ad3a33ab`
- Nova Worker: `5add2ed7-e3b5-457e-9058-1b117277d8b3`
- Website rollback: `d5c1a9a9-1e8e-45da-9cc0-4e3723b36de3`
