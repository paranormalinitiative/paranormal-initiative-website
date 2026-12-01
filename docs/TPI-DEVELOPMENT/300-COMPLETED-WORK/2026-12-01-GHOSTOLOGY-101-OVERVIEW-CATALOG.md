# Ghostology 101 Overview Catalog

Date: 2026-12-01  
Status: **DEPLOYED AND LIVE VERIFIED**  
Release: `rel-6177e9b07f2f-1ac4d1dbc16f`  
Source commit: `6177e9b07f2fb5aaf5abd4e55da5b2ec13c526bd`

## Outcome

Ghostology 101 now presents its overview/catalog as the first featured item,
centered above the Ghostology 101 lesson library. The overview has its own
cover image and explains that it is the course catalog before members enter
the 20 individual lessons.

The feature card opens:

`ghostology-101.html#ghostology-101-lesson-library`

This keeps the member in the canonical Ghostology catalog and avoids the
broken `published-article.html` Article Not Found path. The overview is also
filtered out of the dynamic Reference Areas list so it is not shown twice.
The Academy remains first in the Reference Areas course sequence, followed by
Lessons 01–20.

## Changed surface

- Added `assets/ghostology-101/overview.webp` as the overview/catalog cover.
- Added the centered overview feature card and lesson-library anchor in
  `ghostology-101.html`.
- Added responsive overview-card styling in `style.css`.
- Kept the defensive legacy overview fallback in `published-article.js`.
- Filtered the overview record from dynamically loaded Reference Areas cards
  while preserving the Academy and all 20 lesson cards.
- Added browser verification for ordering, centering, canonical destination,
  image loading, and square image frames.

## Verification

- Production Firefox education acceptance: **40/40 passed**.
- Site-wide responsive audit: **1,340/1,340 passed**.
- Six-theme visual family acceptance: **204/204 passed**.
- Anonymous production smoke: **10/10 passed**.
- The first site-wide audit had one disposable Firefox abort on an unrelated
  Ghostology lesson route; the required rerun passed all 1,340 checks.

## Production versions

| Worker | Deployed version | Rollback target |
| --- | --- | --- |
| Website/member/Groups (`theparanormalinitiative`) | `8e016085-4579-4d3f-9f3b-882d17c84c9d` | `1a20b228-57b4-4ac5-bbb9-4a6a11534ea9` |
| StudioFlow (`tpi-studioflow`) | `10854a34-1f66-4f2e-903d-d22746d3a1f9` | `ba021c24-40ff-4da9-9ac7-6b6b46e4b9bf` |
| Nova (`tpi-nova`) | `99cbf810-98c5-49ce-ad6a-7f0aa7429117` | `335ee10a-b141-4866-bb44-d38aa2ff61b1` |

