# Nova Published Article Library Button Placement Repair

Date: 2026-11-29  
Status: **DEPLOYED AND LIVE VERIFIED**

## Outcome

The orb research paper keeps the correct **Back to Research Library** label and
canonical Investigation Science destination. The repair was placement: the
button was rendered below the article card instead of inside it. It now appears
inside the top paper card, after the author footer, with its divider and spacing
contained within that card.

## Site-wide behavior

The shared published-article renderer places the navigation band inside the
paper card after the author footer for every published article. The canonical
route remains `education-area-investigation-science.html` for the orb paper,
and the button label remains **Back to Research Library**. Main Education
Center destinations and unknown destinations keep their existing routes and
labels.

The repair applies to all published articles rendered through
`published-article.js`; it is not a paper-specific database change.

## Live verification

Article ID: `5e76be55-0c5f-412b-bb6f-4ba7fc75403d`  
Title: *Orbs: Environmental Particulates, Apparent Intelligent Movement, and
the Possibility of Paranormal Manifestation*

Verified live after deployment:

- button text: `Back to Research Library`;
- destination:
  `https://paranormalinitiative.com/education-area-investigation-science.html`;
- button parent: the paper card (`.paper-single-textbox`);
- button order: after `.paper-author-footer`, before the card closes;
- paper author, image, headings, tables, and public article route unchanged.

## Verification and release

- Nova publication formatting contract: 11/11
- Website release preflight: 13 gates passed
- Live anonymous production smoke: 10/10
- Release: `rel-2a405365e5cb-147bdc703c75`
- Source commit: `2a405365e5cb8f3a00adeb76e9b24a53313b2ab7`
- Deployed Worker: `02c7bc27-d244-42c1-8583-e4ae694a5e33`
- Rollback Worker: `37a9074f-959b-45d1-a4d5-e76cc8c29b91`

No member permissions, Groups, StudioFlow, recordings, Nova ownership, or
unrelated documents changed. No production D1 rows, R2 objects, or owner data
were deleted or rewritten.
