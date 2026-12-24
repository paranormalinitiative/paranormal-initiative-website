# StudioFlow Full Stabilization Audit — Voice FX, Stage Controls, and Placement

## Current status

This is the current evidence record for the StudioFlow stabilization pass. The
authoritative source is `/Users/toddknipple/Documents/StudioFlow/web`; the
website repository is only the staged/integrated release surface.

The candidate source commit is `9ea82ee79a94d8e3db8c1bb6d50d571f71cd891b`.
The release includes a Voice FX retry path, a viewport-safe host editing menu,
working stage-layout selection, and restored on-stage widget placement
controls. It is live and verified under release
`rel-b4ff20922c4b-03b832ecc883`.

## Findings and repairs

### Voice FX

The worklet and processed-track pipeline were present and functional. The
reported `Needs attention` state is the generic label for any failed or
interrupted AudioWorklet startup, but the panel had no recovery action. The
controller now supports a fresh startup attempt and the panel exposes `Retry
Voice FX` when startup fails. The existing fail-safe remains: StudioFlow does
not silently substitute the natural microphone after a processing failure.

The source and browser checks confirmed:

- `/studio/voice-fx-worklet.js` and the bridge worklet load from the mounted
  `/studio/` route.
- A synthetic microphone reaches `Ready in this browser` in Firefox Developer
  Edition.
- Voice FX remains available in the Studio panel and processed audio is
  initialized before the browser regression completes.

### Host editing menu

The host three-dot menu was rendered inside a participant card with
`overflow: hidden`, and the participant tray sits near the bottom of the
viewport. The menu could therefore be clipped or placed below the visible
window. The host card now permits the menu to escape, and the menu opens upward
inside the viewport with all six editing actions visible.

### Stage layouts and placement

The eight layout controls were wired to the active demo scene, but there was no
browser regression proving that a click changed the saved scene. The regression
now selects Cinema layout and verifies the active scene and local persistence.

Widget placement state already existed in the compositor but had no user
controls. The Banners panel now exposes clock, elapsed, countdown, countdown
duration, start/stop, and top-left/top-right/bottom-left/bottom-right placement
controls. Selecting a placement persists to `studioflow.widgetSettings` and is
used by the program compositor.

## Verification evidence

Source checks:

- `npm run check:voice-fx` — passed.
- `npm run check:visual-effects` — passed.
- `npm run check:destinations` — passed.
- `npm run build` — passed.
- `node scripts/stage-studioflow-authoritative.mjs --apply` — passed with
  reproducible generated assets and the approved source commit above.

Official local Worker:

- Runtime: `http://127.0.0.1:8787/studio/`.
- Firefox Developer Edition synthetic-microphone regression:
  `TPI-STUDIOFLOW-091-VIDEO-SETUP` — 25/25 passed.
- The 25 checks include Voice FX readiness, host-menu visibility, active-scene
  layout persistence, and widget placement persistence.

Production release evidence:

- Guarded preflight: Tier 1 / StudioFlow profile, 37 certified gates passed.
- Anonymous production smoke: 10/10 passed.
- Fresh live isolated Firefox Developer Edition acceptance: 67/67 passed.
- Front-door Worker version: `6fc961aa-139c-48d6-a7eb-b7d040f9d0da`.
- StudioFlow service version: `a59d52b5-5aa0-42d6-855d-aa8b08938fbb`.
- Nova service version: `422e1af3-45ed-4c47-9242-1b2376f0e1ec`.
- Rollback version: `4e20c196-9180-450c-909d-725509ea7cdb`.

## Remaining boundary

The automated tests use disposable synthetic media and cannot replace the
owner's physical microphone/headphone check. Facebook and YouTube automatic
destination connection also remain subject to provider credentials, OAuth
configuration, and platform permissions; the release must not claim those
provider accounts are connected merely because the StudioFlow UI loads.

