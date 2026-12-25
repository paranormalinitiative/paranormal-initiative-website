# StudioFlow Intro and Outro media persistence repair

Date: 2026-12-25  
Release: `rel-2c40694f36f3-cd5eebe980f8`  
Status: DEPLOYED AND VERIFIED IN PRODUCTION

## Owner-visible problem

Intro and Outro clips could appear assigned in the browser, then disappear
after Studio hydration or a hard refresh. The server normalized the workspace
without the old Scene-level `videoClip` field even though the actual media was
stored in `videoClipSlots` or `videoClips`. Local IndexedDB media also had no
reliable promotion path to account-backed Studio media.

## Repair

- Preserve valid Intro and Outro references during server normalization when
  they are local `blobKey` references or account-backed media references.
- After workspace hydration, detect local Intro/Outro media that has not yet
  reached account storage, upload it through the existing Studio media API,
  patch the workspace with the returned server asset metadata, and re-render
  the active Studio.
- Broadcast the hydration and media-sync lifecycle events so the workspace
  bridge updates its selected Studio, list, fingerprint, and rendered state.
- Added cache-busting for the repaired authoritative bridge files and a
  disposable Firefox regression covering promotion, stage playback, URL
  availability, and hard-refresh persistence.

## Verification

- Focused Intro/Outro persistence regression: 9/9.
- Full guarded Tier 1 certification: 65 gates passed.
- Live anonymous production smoke: 10/10.
- Live isolated Firefox Developer Edition acceptance: 67/67.
- New website Worker confirmed at 100% traffic.
- No owner Studio, owner browser profile, Crossroads data, or production media
  was used or modified by the verification suites.

## Source and deployment identity

- Website release source: `2c40694f36f34c3401b874c0cc9f66e65e4ef832`
- Authoritative StudioFlow source: `a843ae3b856da7e8f5a434322e4f6e0a2804e4c8`
- Website Worker: `237715be-5551-49ca-add2-289cb5b18219`
- StudioFlow Worker: `1df87eee-8bdc-41b8-96cd-328115ef64bb`
- Nova Worker: `f55de50c-5e19-4464-85c8-15e204818358`
- Website rollback: `d0d06d97-54e2-4742-ba7c-4c8038e0b12d`
