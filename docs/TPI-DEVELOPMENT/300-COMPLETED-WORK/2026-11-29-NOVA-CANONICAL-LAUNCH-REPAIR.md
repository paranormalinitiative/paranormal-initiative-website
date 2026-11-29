# Nova Canonical Launch Repair

Date: **2026-11-29**  
Status: **DEPLOYED AND LIVE VERIFIED**

## Problem

The production member shell could leave Nova editorial launch links pointing
at the main-site `paper-editor.html` compatibility document. That document is
still a protected compatibility alias, but it is not the standalone Nova
Documents workspace. The owner screenshot showed the resulting header/footer
with no usable workspace body.

## Repair

`member-shell.js` now maps production Nova launches from `paper-editor`,
`paper-editor/`, `paper-editor.html`, and the existing `/nova/` aliases to the
canonical application root:

`https://nova.paranormalinitiative.com/`

Relative links remain in the authored member HTML so local development stays
on `http://127.0.0.1:8787/`. The legacy `paper-editor.html` document remains
protected and available as a compatibility alias. StudioFlow's canonical
launch mapping is unchanged.

## Verification

- `node --check member-shell.js` — passed.
- `tpi-member-sidebar.mjs` — passed.
- `tpi-nova-009-editorial-workspace.mjs` — 11/11 passed.
- Full release preflight — certified, 38 gates passed.
- Visual family — 204/204 passed.
- Site-wide responsive audit — 1,340 checks passed.
- Live anonymous production smoke — 10/10 passed.
- `npm run verify:application-hosts` — 14/14 passed.
- Deployed `member-shell.js` contains the canonical Nova-root mapping.

No production content, authentication records, permissions, Groups, Studios,
recordings, or Nova documents were changed.

## Release and rollback

| Item | Value |
| --- | --- |
| Release | `rel-72a6e2b3d19b-64a0b545559c` |
| Source commit | `72a6e2b3d19b2addfe5cc8cf3716b2b3ce7b1ab5` |
| Website Worker | `20140e34-3158-4c51-ae70-1885bc295287` |
| Website rollback | `437a149a-4c25-429a-a10a-e0f0da5796af` |
| StudioFlow Worker | `44e8c745-bf3e-4363-8665-d3c006fdda8f` |
| StudioFlow rollback | `890937a6-6841-47a2-a113-c5fcc1b88679` |
| Nova Worker | `513990e3-0b54-41a0-910e-27cf22a01583` |
| Nova rollback | `8a653166-9635-4c18-8ee4-c03217889e7f` |

