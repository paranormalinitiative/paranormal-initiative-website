# StudioFlow avatar audio fallback and voice ring repair

Date: 2026-12-26  
Release: `rel-3657814c3a0e-a4e211eadce9`  
Status: DEPLOYED AND VERIFIED IN PRODUCTION

## Owner-visible problem

An uploaded avatar could exist in StudioFlow but remain unused when the camera
was turned off because the saved Audio avatars preference was disabled. The
avatar also was not guaranteed to be warm before the camera transition, the
camera-off frame could use a non-circular style, and the voice ring needed an
explicit speaking-state animation check.

## Repair

- Preload the saved avatar image as soon as it is loaded from local storage.
- Automatically enable Audio avatars when an uploaded avatar is restored or
  newly saved, so it is ready when the camera is turned off.
- Force the live camera-off avatar inside the voice-ring wrapper to a circular
  frame.
- Keep the voice ring driven by `programMicLevel`; while the speaking state is
  active, the DOM ring animates and the recording compositor draws a matching
  microphone-level pulse.
- Added a focused Firefox regression covering avatar upload, camera-off stage
  fallback, circular geometry, Voice FX availability, and speaking-state ring
  animation.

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

- Website release source: `3657814c3a0eb0f2fff20743375bde8a6f4a7485`
- Authoritative StudioFlow source: `5a514fa8d0ca573ad60c71d771a26a72c0114b94`
- Website Worker: `d5c1a9a9-1e8e-45da-9cc0-4e3723b36de3`
- StudioFlow Worker: `91ab96a1-a338-4fb6-8289-007e783f077c`
- Nova Worker: `e574a548-255d-4552-a27f-915007ef5ed2`
- Website rollback: `147d7bdb-c5e2-4cc0-a7b7-d6c806816ca3`
