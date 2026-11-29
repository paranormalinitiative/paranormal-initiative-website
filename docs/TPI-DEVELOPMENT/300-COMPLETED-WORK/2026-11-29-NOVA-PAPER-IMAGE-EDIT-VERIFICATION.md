# Nova Paper Image Edit and Republish Verification

Date: 2026-11-29  
Status: **DEPLOYED AND LIVE VERIFIED**

## Outcome

The orb research paper was reopened in Nova under Todd Wayne's account, saved,
and republished through the explicit `Publish Article` workflow. The corrected
illustration from `/Users/toddknipple/Desktop/Orb.png` now appears in the live
Education Center article.

The paper remains in Research Papers → Investigation Science. Its author,
structured headings, tables, public article route, and Education Center return
link were preserved.

## Image replacement

The source image was converted to the durable site asset:

- Asset: `/assets/orb-research-illustration.jpg`
- Dimensions: 1400 × 788
- Delivery size: 217 KB
- SHA-256: `6a51281fb99914ca69b13ef4eb66fb5e3b43a7bc4763e2719859231290ad8900`

The document continues to reference the same durable asset URL, so replacing
the deployed asset updates the existing paper without putting a large data URL
inside Nova's document body. This is the site-wide image behavior used by the
server-side publication renderer.

## Edit and publication verification

Article ID: `5e76be55-0c5f-412b-bb6f-4ba7fc75403d`  
Title: *Orbs: Environmental Particulates, Apparent Intelligent Movement, and
the Possibility of Paranormal Manifestation*  
Author: Todd Wayne  
Destination: Research Papers → Investigation Science

Live Firefox verification confirmed:

- Nova reopened the existing published document under Todd Wayne;
- Nova saved the document successfully;
- the explicit `Publish Article` action reported `Published to the Education
  Center`;
- the public article retained Todd Wayne as the author;
- the canonical category link remained
  `education-area-investigation-science.html`;
- the public article loaded the replacement asset at 1400 × 788;
- the screenshot showed the corrected wooden-room/orb illustration at full
  responsive reading width;
- the published headings, tables, and article structure remained intact.

Public article:

`https://paranormalinitiative.com/published-article.html?id=5e76be55-0c5f-412b-bb6f-4ba7fc75403d`

## Release evidence

- Source commit: `13d3bd00981d22d34ab988adf417caf3901d2ab5`
- Release: `rel-13d3bd00981d-870621f17443`
- Deployed Worker: `2e6aac37-bc8c-4640-83e3-3c728cc5e784`
- Rollback reference: the prior verified Worker captured by the guarded release
  record
- Website preflight: 13/13 gates passed
- Live anonymous smoke: 10/10 passed
- Live Nova edit/save/republish: passed
- Live public image verification: passed

The release changed only the durable research illustration asset. No member
permissions, Groups, StudioFlow, recordings, Nova ownership, or unrelated
documents changed. No production D1 rows, R2 objects, or owner data were
deleted or rewritten.
