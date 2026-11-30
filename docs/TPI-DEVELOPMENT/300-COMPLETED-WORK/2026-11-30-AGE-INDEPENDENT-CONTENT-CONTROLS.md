# Age-Independent Member Content Controls

Date: 2026-11-30  
Status: deployed and verified

## Outcome

Content age is no longer used as an edit or delete restriction. A member can
continue to manage content they own regardless of whether it was created today,
six months ago, a year ago, or during the earlier legacy publishing period.

The owner and authorized editorial administrators can also moderate content
owned by another member when it violates the site's terms. Steve's and Bill's
ownership records were not reassigned or deleted by this repair.

## Controls restored

- Nova's owner library can open and edit Todd-owned articles, including older
  Ghostology, posts, and article records. The previous source-label and age
  gate was removed from existing contributor-owned content access.
- Nova now has an explicit `Remove article` action. It removes the article from
  public publication, moves the linked structured Nova document to Trash when
  present, and preserves the document, revisions, and audit history for later
  recovery or review.
- Members can edit or delete their own Community Feed posts regardless of age
  or current hidden state.
- Members can edit or delete their own Community Feed comments regardless of
  age or current hidden state.
- Owner and administrator moderation remains available for another member's
  posts, comments, and Education Center articles through the protected
  moderation controls. Ordinary members cannot moderate another member's
  content.
- Nova's article list no longer presents a misleading visible `Legacy` state
  as a reason that an owner cannot work with a document. Historical records
  remain historically attributable and retain their revisions.

The generic document-delete endpoint remains separate from public article
removal for compatibility. Nova uses the explicit publication-removal route,
so removing a public article cannot be confused with destroying its structured
editorial history.

## Verification

The full Tier 1 release profile passed 61 certification gates, including:

- Nova editorial ownership, publication, boundary, and persistence checks.
- Member and owner permission checks, including hidden-content edit/delete
  behavior and protected moderation boundaries.
- Local and production authentication, route, asset, and application-boundary
  checks.
- Live anonymous smoke: 10/10.
- Live isolated Firefox Developer Edition acceptance: 65/65.
- Full StudioFlow regression suite, including lifecycle, ownership, deletion,
  notes, responsive layout, and production media behavior.

## Release evidence

- Release: `rel-7c187fe6bf03-dec1c7a8de6d`
- Source commit: `7c187fe6bf03ec435befe554a6012c913e6df6e0`
- Certification: Tier 1 full profile, 61 gates passed
- Website Worker: `9e52726a-b10e-4fc5-9ea0-cc6f10627690`
- Website rollback: `79f9c610-8002-435c-98fa-5d069a386af3`
- StudioFlow Worker: `6ca551db-4a04-4232-b5e9-37fb4fd6b9c1`
- StudioFlow rollback: `c3880bb3-0a0f-403b-aabc-4b5cfdb0bb52`
- Nova Worker: `dd0c973f-2a42-4dc2-9dfb-96a78976e004`
- Nova rollback: `44797033-9348-4749-8d75-e62757169f62`

The live release was deployed without bypassing the Firefox Web Audio safety
gate; the production acceptance completed successfully for this candidate.
