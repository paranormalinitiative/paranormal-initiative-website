# StudioFlow quiet microphone meter and no-input status

Date: 2026-11-27  
Status: LOCAL VERIFICATION COMPLETE — PRODUCTION PENDING

The owner reported that both setup and Settings meters remained flat with the
External Microphone selected, even after the Firefox audio context activation
repair. The owner reported recent successful recording with the Rode microphone.
The screenshots showed no suspended-meter prompt, so the previous fix did not
explain the remaining flat level.

The meter used 8-bit time-domain samples. Low-level microphone samples can
quantize to the byte value representing silence before the meter calculates
RMS. The meter now reads floating-point samples and maps their RMS level onto
a decibel display scale. This changes only the visual diagnostic meter; it
does not change microphone capture, recording gain, Voice FX or output audio.

The previous “Microphone connected” status only proved a live browser track.
After four seconds with a running analyser and no level, setup and Settings
now report that no input level was detected from the captured track's label.
The message clears if samples arrive. This is an intentional status change.

Authoritative source commit: `8ec382e23ff06d9f66207037ab0918106d28b325`.
Previous source commit: `9ca3f0d6fa4df3851959e23f42472117aa0f0f9b`.

Local isolated Firefox checks:

- Normal synthetic microphone: 12/12.
- Quiet generated microphone input: 13/13, both meters move.
- Connected silent microphone input: 12/12, setup and Settings show no-level status.
- StudioFlow TypeScript and Vite production build passed.
- Reproducible authoritative source staging passed; JS
  `index-DUm3hbdz.js` SHA-256
  `dfc7acc3fda94596e125b6ba772e7df0141bb9428ac903b8ef5060ac2e7d1ef3`.

Physical Rode microphone acceptance remains pending. Automated media fixtures
cannot prove that the owner's physical microphone supplies samples to Firefox.
No owner Studio, recording, browser storage, D1 row or R2 object was changed.
