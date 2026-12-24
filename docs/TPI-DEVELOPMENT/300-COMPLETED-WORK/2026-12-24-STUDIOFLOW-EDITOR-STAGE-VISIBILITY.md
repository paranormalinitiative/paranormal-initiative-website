# StudioFlow Editor Stage Visibility Repair

Date: 2026-12-24

Status: **DEPLOYED AND LIVE VERIFIED**

## Outcome

The custom layout editor no longer blacks out the main program stage. The
editor overlay and its geometry canvas are transparent, allowing the actual
stage composition to remain visible while the creator moves and resizes the
camera, guest-grid, and media slots.

## Release identity

- Website release: `rel-1aa756ae88d4-412b23b000e1`
- Website source commit: `1aa756ae88d41cb942af31bc6859a47e24bcd59b`
- StudioFlow source commit: `214b24a69e473eba8cc07856a2d2277049ed6e1f`
- Website Worker: `48d72f8a-2088-4780-9a91-a427ffe0ce4f`
- StudioFlow Worker: `b70ab5ab-e2bd-4c56-a954-98a10c6b961f`
- Nova Worker: `7a49fca4-6372-442c-9076-1913d4f9545d`
- Rollback Worker: `05113e4f-5ff8-4d76-9185-53dbf230f15c`

## Verification evidence

- StudioFlow preflight: **40 certified gates passed**.
- Focused Firefox StudioFlow regression: **33/33 passed**.
- Production smoke: **10/10 passed**.
- Live isolated Firefox acceptance: **67/67 passed**.
- Focused live custom-layout/Voice FX audit: **19/19 passed**.

The live audit measured both the editor overlay and editor canvas as
`rgba(0, 0, 0, 0)`, then verified the three-line Scene menu, Edit Video Layout,
resize handles, camera keyboard movement, media-slot insertion, Scene save,
Voice FX Ready/activation, and Hear my voice monitoring.

## Files

- `creator-studio/src/styles.css`
- `scripts/verify/tpi-studioflow-091-video-setup.mjs`
- `studio/index.html`
- `studio/assets/index-CXsfAZR4.css`
- `studio/assets/index-CulxVf3-.js`
