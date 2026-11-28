# StudioFlow quiet microphone meter and no-input status

Date: 2026-11-27  
Status: DEPLOYED AND VERIFIED — PHYSICAL RODE ACCEPTANCE PENDING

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

## Production release

Website release commit: `8ade3930607a83543e784e9fe4beaebe9d8951a4`.

The guarded full-platform preflight certified release
`rel-8ade3930607a-abb16d58f397` after **43 gates**. The mandatory microphone
checks passed **12/12** for the normal input path and **13/13** for deliberately
quiet input. Standard isolated Firefox acceptance passed **65/65**.

The exact certified candidate was deployed as Worker version
`6baf80f0-86e4-489a-a018-5909fc0f9f40`, with rollback version
`8a831916-d257-436b-a49c-d260660930ad`. Live anonymous smoke passed **10/10**,
live isolated Firefox acceptance passed **65/65**, and the new Worker was
confirmed at **100% traffic**.
