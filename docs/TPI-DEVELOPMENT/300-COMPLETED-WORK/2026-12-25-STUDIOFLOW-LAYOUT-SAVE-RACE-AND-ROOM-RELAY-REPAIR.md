# StudioFlow layout save race and room relay repair

Date: 2026-12-25  
Release: `rel-2a4dec4dde3f-df43922b7765`  
Status: DEPLOYED AND VERIFIED IN PRODUCTION

## Owner-visible problem

The layout editor could show a successful save while a stale workspace
hydration response replaced the edited geometry before the server write. The
three-line menu, Cinema editor, Escape behavior, and custom-layout tray were
also part of the same fragile save path. Backstage status tried to reach a
retired `127.0.0.1:8788` companion room server, so the official Worker on
port 8787 could not deliver room status.

## Repair

- Layout Save captures an immutable Scene/catalog/draft snapshot before any
  asynchronous work begins.
- Workspace hydration cannot overwrite a protected layout draft or a verified
  save response.
- The bridge verifies returned geometry and Studio version before the editor
  closes; rejected or mismatched saves keep the editor open with Retry.
- Escape closes the editor safely, while Cancel remains guarded during a save.
- Cinema opens with real letterboxed camera geometry over the actual program
  background and preserves custom geometry in both server configuration slices.
- Save as new persists a named custom layout into the tray and survives reload.
- Room guest/status/signal routes use Studio access authorization.
- Local room routing uses the official same-origin Worker at `127.0.0.1:8787`;
  same-origin signaling uses visibility-aware polling because the Worker has no
  same-origin EventSource route.
- The custom-layout source contract was updated to assert the bridge-based
  persistence contract rather than the retired direct-localStorage path.

## Verification

- Focused layout-save race: 62/62.
- Focused backstage status: 7/7.
- Custom-layout editor contract: 12/12.
- Official local Worker video setup: 39/39 in both microphone suites.
- Full guarded Tier 1 certification: 40/40 gates.
- Site-wide responsive audit: 1,340/1,340.
- Six-theme visual family acceptance: 204/204.
- Live anonymous production smoke: 10/10.
- Live isolated Firefox Developer Edition acceptance: 67/67.
- New website Worker confirmed at 100% traffic.
- Disposable QA Studios created by the verification suites were cleaned up;
  no owner Studio or owner browser profile was used.

## Source and deployment identity

- Website release source: `2a4dec4dde3fc2a038e700a66881ced6429e85b7`
- StudioFlow source: `a843ae3b856da7e8f5a434322e4f6e0a2804e4c8`
- Website Worker: `d0d06d97-54e2-4742-ba7c-4c8038e0b12d`
- StudioFlow Worker: `ce874ccc-fcac-446e-a368-37776cf4bce8`
- Nova Worker: `f4ffa30f-603d-4811-b45d-9e2b4478cec6`
- Website rollback: `9639222f-432b-492f-ad8f-76188054fefa`
