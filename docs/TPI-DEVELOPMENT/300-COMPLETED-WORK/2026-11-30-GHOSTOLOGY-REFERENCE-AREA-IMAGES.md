# Ghostology Reference Area images

Date: 2026-11-30  
Status: **DEPLOYED AND LIVE VERIFIED**

The 20 Ghostology 101 lesson cards injected into the Reference Areas section
now have their own image series. These are separate from the existing artwork
on the top lesson library cards, so the two presentations are visually
distinct and easier to understand.

The new artwork is stored as 20 optimized WebP assets under
`assets/ghostology-101/reference/`. Each lesson maps to its matching numbered
asset, and the cards keep lazy loading so the page does not decode all 20
images before a member scrolls to them.

## Verification

- Production Firefox Education Center acceptance: **36/36 passed**.
- All 20 reference cards have distinct image paths.
- All 20 image URLs returned HTTP 200 in production.
- The existing top-lesson artwork remains unchanged.
- Site-wide responsive audit: 1,340/1,340 passed.
- Six-theme visual audit: 204/204 passed.
- Anonymous production smoke: 10/10 passed.

## Production release

- Release: `rel-63c060aa59e2-3700f290456b`
- Deployed source commit: `63c060aa59e24462b7ca6994c431283bc5b5f2fd`
- Verification follow-up commit: `86cbbcff8431667f0eee1d8c192cea82a5df55fa`
- Main Worker: `141737fa-e782-4470-9af1-b1317400a755`
- Main Worker rollback: `97a9c795-c206-4867-963a-666a27bd3bec`
- StudioFlow Worker: `5643b93c-0de9-414e-b5ff-9d780ef6d691`
- StudioFlow rollback: `99c16eb5-75de-413f-9511-273bcd8a9067`
- Nova Worker: `08d45fa7-648c-407b-a276-6f790eb682f7`
- Nova rollback: `227c5a55-7be9-4e71-a093-972b00513291`
- Traffic: 100% on the certified candidate
