# Nova Publication Formatting and Research Paper Route Repair

Date: 2026-11-29  
Status: **DEPLOYED AND LIVE VERIFIED**

## Outcome

Nova publications now preserve readable structured formatting site-wide. Tables
created in Nova publish at the available reading width instead of collapsing to
the 40-pixel cell-minimum sentinel used by the editor's table model. Existing
published snapshots that contain that sentinel are repaired by the shared
public-article stylesheet, while future snapshots are corrected by both the
server and browser converters.

The former `research-papers.html` destination now redirects to the Education
Center. New Nova papers use the canonical Investigation Science destination,
and existing papers using the former value are grouped into that shelf. The
affected orb paper remains attributed to Todd Wayne and is now visible in the
Investigation Science shelf with a canonical return link.

## Root causes

1. Nova's table renderer used `widthPx: 40` as a cell-minimum sentinel, but
   publication treated it as a literal table width.
2. New paper creation defaulted to `research-papers.html`, which was not a
   real Education Center document route.
3. The public article surface had no shared table layout rules, so older
   published HTML exposed the narrow sentinel directly.

## Site-wide repair

- Normalized the sentinel in `lib/nova-document-html.js` and
  `content-editor-nova-convert.js` to publish a full-width table.
- Added shared table, media, overflow, and responsive rules to `style.css`.
- Added destination compatibility in `education-center-subjects.js` and
  `published-article.js`.
- Added the safe `research-papers.html` compatibility route.
- Changed the Nova paper default to
  `education-area-investigation-science.html`.
- Added `tpi-nova-publication-formatting.mjs` as a mandatory release gate.
- Corrected the direct Nova publication regression expectation to match the
  approved contributor workflow.

No member permission, Groups, StudioFlow, recording, Nova ownership, or
published article content was deleted or rewritten by this repair.

## Affected paper verification

Article ID: `5e76be55-0c5f-412b-bb6f-4ba7fc75403d`  
Title: *Orbs: Environmental Particulates, Apparent Intelligent Movement, and
the Possibility of Paranormal Manifestation*  
Author: Todd Wayne

Live Firefox verification confirmed:

- the published paper loads successfully;
- structured tables render as tables at the reading width;
- the author attribution remains Todd Wayne;
- the canonical Back link points to Investigation Science;
- the Education Center shelf lists the paper;
- the former research-paper URL redirects to the Education Center.

## Verification

- Nova publication formatting: 10/10
- Nova table renderer: 7/7
- Nova publication workflow: 67/67
- Education destination contract: 37/37
- Paper Editor to Feed Firefox journey: 18/18
- Full release preflight: 57 gates passed
- Live anonymous production smoke: 10/10
- Live isolated Firefox acceptance: 65/65
- Deployed Worker: `e37448c3-80ee-4a17-b903-153d333ac1e8`
- Release: `rel-7fef7ed3bc52-5f7fb205fb54`
- Source commit: `7fef7ed3bc5217132570266978271d2216c3bd1d`
- Rollback Worker: `4ae3b0f0-b802-4e8c-b94c-80efc3efe70a`

The release used the guarded production workflow. No production D1 migration,
R2 write, permission change, Group change, Studio change, recording change, or
Nova document rewrite was performed.
