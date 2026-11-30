# Nova Canonical Editorial Workspace Restoration

Date: **2026-11-29**  
Status: **DEPLOYED; PACKAGE AND BOUNDARY VERIFIED LIVE**

## Problem

The canonical Nova host opened the standalone Documents/Slides shell, while the
development editor remained the complete Paper Editor experience. The live
Paper Editor route also lacked its website-provided stylesheet and supporting
scripts on the independent Nova Worker, so it rendered as unstyled HTML and
could not provide the expected editorial workspace.

## Repair

- Nova subdomain root `/` now routes to the full `paper-editor.html` workspace.
- The standalone Documents/Slides application remains available at `/nova/`.
- Nova service staging now includes the editor API client, contribution and
  education metadata scripts, and an app-owned `paper-editor.css` shell.
- The Paper Editor no longer loads the website `style.css` or `includes.js`.
- Hosted Nova links back to Member Home and My Videos now target the main site.
- Shared authentication, permissions, Groups, Studios, recordings, Nova
  documents, D1, and R2 ownership remain unchanged.

## Verification

- Local `127.0.0.1:8787/paper-editor.html`: sidebar, document counts, editorial
  filters, ribbon, editable canvas, Education Center, and New document flow all
  passed in Firefox Developer Edition.
- `tpi-arch-001-nova-entry-boundary.mjs`: 13/13.
- `tpi-nova-009-editorial-workspace.mjs`: 11/11.
- Production package boundary: 8/8, including all Nova editor dependencies.
- Full release preflight: 61 gates, Tier 1 full profile.
- Live anonymous production smoke: 10/10.
- Live isolated Firefox Developer Edition acceptance: 65/65.
- Live canonical/legacy host monitor: 14/14.

The production synthetic QA identity is a regular member without Nova/editorial
capability. It was not elevated. Therefore the final authenticated Nova visual
screen still requires an already-authorized editorial identity; the live
anonymous checks correctly confirm the route is protected rather than exposing
the editor publicly.

## Release and rollback

| Item | Value |
| --- | --- |
| Release | `rel-ea9f5d2dc29a-21d148364dad` |
| Source commit | `ea9f5d2dc29ac5d5366e115e133a68db76f977e1` |
| Website Worker | `1316cafc-cf66-43b1-8a3a-da10cf32fab6` |
| Website rollback | `20140e34-3158-4c51-ae70-1885bc295287` |
| StudioFlow Worker | `59661ea4-2e59-421e-bf87-5bfdefb159aa` |
| StudioFlow rollback | `44e8c745-bf3e-4363-8665-d3c006fdda8f` |
| Nova Worker | `aaccdbe3-8f45-4aa2-934e-a7c578d3cc67` |
| Nova rollback | `513990e3-0b54-41a0-910e-27cf22a01583` |

No production schema migration, content deletion, R2 deletion, or account
permission change was performed.
