# StudioFlow setup microphone meter recovery

Date: 2026-11-27  
Status: **DEPLOYED AND VERIFIED — PHYSICAL OWNER ACCEPTANCE PENDING**

## Owner report

The owner demonstrated a physical external microphone and live camera on the
production setup screen. StudioFlow reported **Microphone connected**, but the
horizontal setup meter and the vertical camera-preview meter remained at zero
while the owner spoke.

No owner Studio, recording, browser storage, D1 row or R2 object was modified
during investigation or local verification.

## Root cause

The microphone capture track and the level analyser have separate browser
lifecycles. Setup auto-connects camera and microphone from a React effect after
the navigation gesture has expired. Under Firefox's Web Audio autoplay policy:

1. `getUserMedia` returned a live physical microphone track;
2. StudioFlow correctly displayed **Microphone connected** from that track;
3. the separately created `AudioContext` remained `suspended`;
4. the analyser therefore returned silence and both meters stayed flat.

The earlier source commit `4141a4d` added `resumeAudioMeter`, but wired it only
to pointer activity *inside Settings > Audio*. It did not cover the setup screen
shown in the owner report. The maintained synthetic meter test also set
`media.autoplay.default = 0`, disabling the Firefox policy that caused the real
failure, so it could not catch the regression.

The last working meter algorithm itself was not lost: its RMS calculation,
smoothing and zero-gain downstream sink remain correct. This repair restores
the missing browser-activation lifecycle around that approved implementation.

## Repair

Authoritative StudioFlow source commit:
`9ca3f0d6fa4df3851959e23f42472117aa0f0f9b`.

- Added explicit `idle`, `suspended` and `running` meter states.
- Retained live microphone-track detection separately from analyser state.
- Added document-level trusted pointer and keyboard activation recovery so
  selecting a device or interacting with setup resumes a suspended analyser.
- Added a visible **Activate microphone meter** action whenever Firefox has a
  connected microphone but a suspended analyser.
- Added equivalent paused/running status and recovery in Settings > Audio.
- Preserved the selected microphone track, microphone level preference,
  recording gain, Voice FX path, program mix and silent zero-gain meter sink.
- Added no audible microphone monitoring and no new microphone recording.

## Regression verification

`tpi-studioflow-091-video-setup.mjs` now runs Firefox Developer Edition with
strict Web Audio autoplay blocking instead of disabling it. The isolated test
proved the exact failing sequence:

- camera and microphone capture were live;
- the auto-connected analyser reported `suspended`;
- the activation control was visible;
- a trusted click changed the analyser to `running`;
- the setup meter moved with synthetic microphone input;
- the Settings > Audio meter also moved;
- selected devices, profile persistence and Voice FX initialization survived.

Result: **12/12 PASS** at the authoritative local Worker
`http://127.0.0.1:8787/studio/` in an isolated Firefox profile.

The broader recording and storage regression also passed **35/35**, including
a playable saved recording with independently verified non-silent microphone
audio. This confirms the meter lifecycle repair did not alter recording gain,
recording destinations or Studio-specific recording preferences.

The focused suite is now a mandatory guarded release gate. Physical microphone
acceptance remains distinct from synthetic verification and requires the owner
to observe the deployed meter with the external microphone after release.

## Source-to-live state

The committed source was built twice from a clean detached worktree. Both
builds produced identical assets:

- JavaScript: `index-BC5a5sVN.js` —
  `5c3f661d164dab99e59fa2da640e57ddb5370675ee3679e2bf054342e8112bba`
- CSS: `index-CI0wV3H0.css` —
  `83f67b5519bbe969a83cdbc563d6ceb84c3f9dd3c1750214232a36a24a5d15c3`

Website integration commit:
`4e0f528ea295fcf741b07b99865ec970b5b24b8f`.

The full guarded preflight certified release
`rel-4e0f528ea295-9d2cfc79d774` after **42/42 gates**, including the standard
isolated Firefox acceptance (**65/65**) and the new strict microphone-meter
regression (**12/12**).

The exact certified candidate was deployed to production as Worker version
`8a831916-d257-436b-a49c-d260660930ad`, with rollback version
`8946bc7e-97d2-4436-82ab-43af6c230f7f`. Live anonymous smoke passed **10/10**,
live isolated Firefox acceptance passed **65/65**, and the deployed Worker was
confirmed at **100% traffic**.

Automated acceptance uses isolated synthetic media and therefore does not
claim physical-device proof. Final physical acceptance requires the owner to
reload production and confirm that the meter responds while speaking into the
selected external microphone.

