# Nova Published Article Library Button Repair

Date: 2026-11-29  
Status: **DEPLOYED AND LIVE VERIFIED**

## Outcome

Published Nova articles now keep the back-link text synchronized with the
destination shelf. The orb research paper now displays **Back to Investigation
Science** and links directly to the Investigation Science Education Center
shelf.

The previous output paired a subject-shelf URL with the generic label “Back to
Research Library.” The URL was valid, but the label did not identify the page
the reader would reach. This has been corrected in the shared published-article
renderer so future Nova publications use the same destination/label mapping.

## Site-wide behavior

The renderer now recognizes the existing Research Papers aliases and maps them
to the canonical Investigation Science route and label. It also preserves the
main Education Center route as **Back to Research Library** when that is the
actual destination. Unknown destinations continue using their stored label and
relative route rather than changing unrelated article behavior.

The repair applies to all published articles rendered through
`published-article.js`; it is not a paper-specific database change.

## Live verification

Article ID: `5e76be55-0c5f-412b-bb6f-4ba7fc75403d`  
Title: *Orbs: Environmental Particulates, Apparent Intelligent Movement, and
the Possibility of Paranormal Manifestation*

Verified live after deployment:

- button text: `Back to Investigation Science`;
- destination:
  `https://paranormalinitiative.com/education-area-investigation-science.html`;
- paper author, image, headings, tables, and public article route unchanged.

## Verification and release

- Nova publication formatting contract: 10/10
- Full release preflight: 34 gates passed
- Live anonymous production smoke: 10/10
- Release: `rel-53680aed5dff-2c6fb5b5793c`
- Source commit: `53680aed5dff7d421f5b2f5e645aa12b298cb1c5`
- Deployed Worker: `0c549166-480c-44f0-a133-106425a926ef`
- Rollback Worker: `2e6aac37-bc8c-4640-83e3-3c728cc5e784`

No member permissions, Groups, StudioFlow, recordings, Nova ownership, or
unrelated documents changed. No production D1 rows, R2 objects, or owner data
were deleted or rewritten.
