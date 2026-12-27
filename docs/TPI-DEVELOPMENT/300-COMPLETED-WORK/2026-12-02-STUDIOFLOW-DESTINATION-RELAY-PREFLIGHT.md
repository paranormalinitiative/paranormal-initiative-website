# StudioFlow Destination Relay Preflight

> Current destination and Green Room instructions are maintained in [`TPI-STUDIOFLOW-RTMP-AND-GREEN-ROOM-GUIDE.md`](../TPI-STUDIOFLOW-RTMP-AND-GREEN-ROOM-GUIDE.md). This file remains historical evidence.

Date: **2026-12-02**
Status: **DEPLOYED AND LIVE VERIFIED**

## Scope

StudioFlow's destination workflow was hardened so a live session verifies the
configured RTMP relay and FFmpeg encoder before it creates provider-side live
ingests. This prevents an unavailable hosted relay from leaving an orphaned
YouTube or Facebook live broadcast behind. The Destinations page and the live
session path now use the same readiness contract and report the three real
states: ready, relay unavailable, or hosted relay not configured.

Manual RTMP destinations, connected YouTube/Facebook destinations, local
recording, destination editing, OAuth return paths, and the existing local
companion relay boundary remain unchanged. Hosted external livestream delivery
is still deliberately configuration-required until an approved production
relay/provider adapter is provisioned and tested end to end.

## Source and release

| Item | Verified value |
| --- | --- |
| StudioFlow source commit | `8200416c37d6996f382f7d79c40636e03ff42b67` |
| Website release commit | `088d9cb6774101036e121417fa3773ac61b9feea` |
| Release | `rel-088d9cb67741-326cc4483b46` |
| Certified manifest digest | `d87f0b377998a4b31041b26b62f0be7c2bd22482ed15b18a66d0f2ddedc3b491` |
| StudioFlow JavaScript | `index-BiCTEh9f.js` — SHA-256 `29354f8bcbe922e98cefe2f9349c20087afb9470b0cb1ae3387605254e52b051` |
| StudioFlow CSS | `index-BY1LV2YL.css` — SHA-256 `1d637a6f18003a25a5359abfb5ee5691f5fc22c0908867fb74aacb56e2219065` |

The authoritative source was rebuilt twice from a clean detached worktree;
the builds matched and the maintained TPI bridge files were preserved.

## Production versions and rollback targets

| Worker | Deployed version | Immediate rollback target |
| --- | --- | --- |
| Website/member/Groups (`theparanormalinitiative`) | `9312ffe1-6d9f-488b-a930-ceee4d4de997` | `a946f2b4-1d11-48a3-84c1-0dae3a8c1349` |
| StudioFlow (`tpi-studioflow`) | `9b00ed64-08ce-407d-a915-74f0b1e4bf8f` | `ddae3003-7817-40f3-978f-b1aa0fe267d7` |
| Nova (`tpi-nova`) | `1638d3c6-39d1-4950-86a4-43ef9efbec7a` | `3c37311a-afe2-4666-8de1-427dbb734ceb` |

The website Worker remained at 100% traffic. The application service versions
were deployed before the front door, and the production package boundary
remained enforced.

## Verification

- Full Tier 1 StudioFlow preflight: **37 certified gates passed**.
- StudioFlow destination contract: **22/22 source checks passed**.
- Local and production isolated Firefox acceptance: **65/65 passed** each.
- Site-wide responsive audit: **1,340/1,340 passed**.
- Six-theme visual acceptance: **204/204 passed**.
- Studio lifecycle: **29/29 passed**.
- Studio ownership: **40/40 passed**.
- Studio deletion and safety suites: **32/32, 26/26, and 38/38 passed**.
- Notes, Home, mobile, microphone, and Teleprompter continuity suites passed.
- Anonymous production smoke: **10/10 passed**.
- New front-door version confirmed at **100% traffic**.

No DNS change, production schema write, member-data change, Studio mutation,
recording change, Nova document change, or Crossroads data mutation was made.
