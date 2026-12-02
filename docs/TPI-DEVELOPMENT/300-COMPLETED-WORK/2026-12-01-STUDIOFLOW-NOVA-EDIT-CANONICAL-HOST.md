# StudioFlow Nova Edit Canonical-Host Handoff

Date: 2026-12-01

Status: **DEPLOYED AND LIVE VERIFIED**

## Problem

StudioFlow's Nova Edit panel constructed its embedded Nova URL from the
current origin. On the production StudioFlow host, that produced
`https://studio.paranormalinitiative.com/nova/`, a deliberately isolated path
that returned Not Found instead of opening Nova.

## Change

Nova Edit now selects the canonical Nova origin for the controlled production
hosts:

`https://nova.paranormalinitiative.com/nova/?mode=studioflow&embedded=1`

The official local environment continues to use:

`http://127.0.0.1:8787/nova/?mode=studioflow&embedded=1`

Other development origins retain their existing same-origin behavior. Nova
continues to own its application document and styling; this change only fixes
the destination selected by StudioFlow's iframe handoff.

## Verification

- Source Nova Edit routing verifier: 15/15 passed.
- Application separation boundary: 9/9 passed.
- Full Tier 1 release certification: 61/61 gates passed.
- Live anonymous production smoke: 10/10 passed.
- Isolated production Firefox acceptance: 65/65 passed.
- Application host monitor: 16/16 passed.
- Authenticated live bundle check confirmed `https://nova.paranormalinitiative.com`
  is present and the old same-host `/nova/` fallback is absent.
- No member, Studio, recording, or Nova document data was changed.

## Release and rollback

- Release: `rel-8e941c45337b-52a1ac9ae1e1`
- Website source commit: `8e941c45337b003bb960ed1efb1873d3d0ac44b4`
- StudioFlow source commit: `8a054e6b133f844c3452fc42316a08c218d3293b`
- Certified manifest: `6dabec119896d059e875a2b4f9e7c3b097366e970e07b485e12f72e6154e7562`
- Main Worker deployed version: `c2baf6cc-fd96-47b4-9167-fd12c5a34138`
- Main Worker rollback: `a24aa206-e083-47e7-b8ad-9b17596b78f4`
- StudioFlow deployed version: `f0794849-77bb-46a8-ab77-71833f5811af`
- StudioFlow rollback: `0b872fe3-8fb8-41c3-a350-dab789fee9ee`
- Nova deployed version: `41876042-6707-4688-90ef-aede2997eaf2`
- Nova rollback: `2cc32fb2-2a93-4d8e-874c-b6d05c574b06`
