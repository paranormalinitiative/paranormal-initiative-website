# StudioFlow Voice FX Worklet Path Repair

Date: **2026-11-27**
Status: **IMPLEMENTED / LOCALLY VERIFIED / PENDING GUARDED PRODUCTION RELEASE**

## Finding

The production StudioFlow bundle at the previous website baseline requested
`/voice-fx-worklet.js` and `/openvoicechanger-bridge-worklet.js`. The TPI Worker
publishes those worklets under `/studio/`, so the microphone capture path and
level meters worked while Voice FX failed to initialize in the actual
`/studio/` application.

## Repair

The authoritative source now derives both worklet URLs from the current
application mount. Vite development continues to use the root path, while the
TPI Worker resolves `/studio/voice-fx-worklet.js` and
`/studio/openvoicechanger-bridge-worklet.js`. No microphone monitoring,
recording, or natural-microphone fallback behavior was changed.

Authoritative StudioFlow source commit:
`608162982d6beb0c6fa22f8c556b49e679863af0` (`fix(voice-fx): resolve worklets from studio mount`).

## Verification

- Authoritative source `npm run build` — passed.
- Source checks `check:destinations`, `check:entry-route`, and `check:voice-fx` — passed.
- Provenance-checked staging — passed; two clean builds matched exactly.
- Static playback regression — **23/23** passed.
- Isolated Firefox Developer Edition microphone/setup verification on
  `http://127.0.0.1:8787` — **10/10** passed, including setup capture,
  both microphone meters, selected-device persistence, and in-Studio Voice FX
  initialization.

The browser run used synthetic capture in a disposable profile. Physical
microphone hardware behavior remains outside this automated evidence boundary
and was not claimed as verified here.

## Intentional behavior

This is a restoration of the existing Voice FX contract, not a new effect or
monitoring feature. The only user-visible change is that Voice FX initializes
again when StudioFlow is served from its maintained `/studio/` route.
