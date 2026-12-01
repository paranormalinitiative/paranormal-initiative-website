# Ghostology Reference Area full-image framing

Date: 2026-12-01  
Status: **DEPLOYED AND LIVE VERIFIED**

The 20 Ghostology 101 Reference Areas now show their complete square artwork,
matching the full-image presentation used by the lesson cards above them.
The previous fixed-height banner frame cropped the square artwork. The card
frame now preserves the full square image without changing the unique
lesson-to-image mapping or lazy-loading behavior.

## Verification

- Production Firefox Education Center acceptance: **37/37 passed**.
- All 20 reference cards have distinct image paths.
- All 20 image URLs returned HTTP 200 in production.
- All 20 rendered reference image frames passed the square-frame check.
- Site-wide responsive audit: 1,340/1,340 passed.
- Six-theme visual audit: 204/204 passed.
- Anonymous production smoke: 10/10 passed.

## Production release

- Release: `rel-270b409088e1-bb17da0e0b82`
- Deployed source commit: `270b409088e12318636d740d9c7c95db90871804`
- Main Worker: `f5b5f2a0-a302-4b06-abdf-e7ae677d09af`
- Main Worker rollback: `141737fa-e782-4470-9af1-b1317400a755`
- StudioFlow Worker: `964a3e66-555c-491f-aa68-879f151ce430`
- StudioFlow rollback: `5643b93c-0de9-414e-b5ff-9d780ef6d691`
- Nova Worker: `121d7b75-4135-43c4-84e0-dcf607f5dc4a`
- Nova rollback: `08d45fa7-648c-407b-a276-6f790eb682f7`
- Traffic: 100% on the certified candidate
