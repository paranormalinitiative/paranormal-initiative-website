# StudioFlow Member Home Navigation Hardening

Date: 2026-12-01

Status: **DEPLOYED AND LIVE VERIFIED**

## Problem

Members could be stranded on a Not Found page when a stale or relative link
requested `/member-home` on `studio.paranormalinitiative.com`. The current
StudioFlow bundle already generated an absolute link to the main website, but
the application host did not safely handle the older direct path.

## Change

The StudioFlow Worker now redirects `/member-home` and `/member-home/` on the
canonical StudioFlow host to:

`https://paranormalinitiative.com/member-home?member=1`

Existing query parameters are preserved. The redirect is limited to the
StudioFlow application host; the official localhost environment and the main
website's own Member Home route are unchanged. StudioFlow continues to own its
entry document and styling, with no website HTML or CSS injected into it.

## Verification

- Full Tier 1 release certification: 61/61 gates passed.
- Live anonymous production smoke: 10/10 passed.
- Isolated production Firefox acceptance: 65/65 passed.
- Application host monitor: 16/16 passed.
- StudioFlow and Nova cross-host isolation remained protected.
- No member, Studio, recording, or Nova data was changed.

## Release and rollback

- Release: `rel-6902f74e5c3b-d814070aaf26`
- Website source commit: `6902f74e5c3bca460ebfb13c4c16a9dd33688893`
- StudioFlow source commit: `d20263f66fab0521f81acc81af511d675572feba`
- Certified manifest: `d40abda5016dde2d084f440bff335f548d12814fa902e3f1e534bc8810e283d8`
- Main Worker deployed version: `a24aa206-e083-47e7-b8ad-9b17596b78f4`
- Main Worker rollback: `e5b25b14-fb02-4033-a0b7-f2cf2fffeb3b`
- StudioFlow deployed version: `0b872fe3-8fb8-41c3-a350-dab789fee9ee`
- StudioFlow rollback: `e83134f9-3205-4384-9428-e59ccd47001d`
- Nova deployed version: `2cc32fb2-2a93-4d8e-874c-b6d05c574b06`
- Nova rollback: `185fd611-41d7-4a41-8aa4-a5299eca0dc9`
