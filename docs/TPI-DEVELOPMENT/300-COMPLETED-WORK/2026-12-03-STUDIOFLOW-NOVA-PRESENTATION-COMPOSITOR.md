# StudioFlow Nova Presentation Live Compositor

Date: **2026-12-03**  
Status: **DEPLOYED AND LIVE VERIFIED**

## Delivered

StudioFlow now renders saved Nova Slides presentations in the production
preview and program compositor.

- Nova sends the structured saved presentation when **Add to Production** is
  used in embedded Nova Slides.
- Later embedded saves send an update so the StudioFlow snapshot stays current.
- StudioFlow validates the presentation envelope before storing it on the
  active Studio's My Scenes manifest.
- Selecting the scene row renders the selected slide with Previous/Next
  controls.
- The same renderer feeds the program capture canvas used by recording and
  live output.
- Slide backgrounds, text, shapes, lines, images, tables, and charts render in
  the compositor.
- The row can still be opened in Nova Edit for continued authoring.
- Removing the row removes only the StudioFlow shortcut; it never deletes Nova
  content or revisions.

Nova remains the editable source of truth. StudioFlow stores a production
snapshot so the compositor can remain independent of the embedded editor while
the creator is presenting or recording. Live screen share and ordinary
presented media retain their existing priority and behavior.

## Source and release

| Item | Verified value |
| --- | --- |
| StudioFlow source commit | `5366637d6c144c2e2f000fa777e2c80376eeaa6b` |
| Website release commit | `831b07ce2f11a332a4e616877e06521eaf1c196a` |
| Release | `rel-831b07ce2f11-cf3e0874754e` |
| Certified manifest digest | `af21bcff7333d9aa09fa89ab417534c7a18a6efb74e33f712cc071f5b5c4955a` |
| StudioFlow JavaScript | `index-HRW1O-ON.js` — SHA-256 `485ad42727bffc794eb9851a89c441bdf391440c8a4bf7952d1726c8425230e8` |
| StudioFlow CSS | `index-Dgk1L5oe.css` — SHA-256 `ed303949f49ffe6ac15c2d3287d35727986a2ceb5ec54f8b0e09e2159464b802` |

## Production versions and rollback targets

| Worker | Deployed version | Immediate rollback target |
| --- | --- | --- |
| Website/member/Groups (`theparanormalinitiative`) | `463fa2ba-c311-4aa0-9c19-6a778d002b80` | `f6e3a2e0-9943-41f8-8f2c-000a15022c02` |
| StudioFlow (`tpi-studioflow`) | `2fa4d2db-16f5-4fab-bffc-966a6b91ffad` | `4690efb6-60fa-4a36-80b5-417cd3e97ac9` |
| Nova (`tpi-nova`) | `8fe14402-3b7e-4d8e-92df-ecbd3e1c8349` | `c9e4a9b6-f54a-44ad-8a10-d8480c8d22ce` |

## Verification

- Focused Nova/StudioFlow compositor contract: **21/21 passed**.
- Full Tier 1 release preflight: **62 certified gates passed**.
- Authoritative StudioFlow source: **two reproducible builds passed**.
- Local isolated Firefox Developer Edition: **65/65 passed**.
- Live isolated production Firefox Developer Edition: **65/65 passed**.
- Anonymous production smoke: **10/10 passed**.
- Durable application boundaries: **7/7 passed**.
- Production front door confirmed at **100% traffic**.

The Codex computer-control browser channel was unavailable on this machine, so
no owner Firefox profile was reused or touched. The maintained disposable
Firefox acceptance profiles passed both local and live checks.

No production schema write, member-data change, Studio mutation, recording
change, Nova document change, R2 deletion, DNS change, or Crossroads mutation
was made.
