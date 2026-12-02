# Nova Documents canonical workspace

Date: 2026-12-01  
Status: **DEPLOYED AND LIVE VERIFIED**  
Release: `rel-a54e98ec6382-b22de6121bc5`

## Problem

The canonical Nova host opened the protected Paper Editor compatibility entry
instead of the Documents/Slides workspace. The current Nova document surface
also hid removed legacy articles from the owner's list, did not show complete
sidebar counts, and presented legacy rows with too little metadata to identify
older papers and posts confidently.

## Repair

- The canonical Nova host root now maps to `/nova/index.html`, the
  application-owned Documents/Slides workspace.
- `/paper-editor.html` remains an explicit protected compatibility path only;
  it is not used as the canonical root landing page.
- Nova now loads all native document statuses for accurate sidebar totals.
- The owner's unlinked legacy articles remain in the Nova list even when their
  publication status is removed, allowing them to be opened and edited with
  the existing Nova editor and lifecycle controls.
- Legacy rows show their subtitle or contribution type, destination, and
  published/removed/draft status when available.
- Sidebar counts now cover native documents, archive/trash, drafts, published
  articles, and removed articles.
- The repair is scoped to the owner's document workspace. It does not migrate,
  rewrite, or delete Steve's, Bill's, or any other member's records.

## Verification

Focused and release verification completed successfully:

- Nova editorial workspace: 23/23.
- Nova full acceptance suite: 144/144.
- Nova editor parity: 12/12.
- Nova workstation checks: 9/9.
- Session-cookie migration contract: 6/6.
- Full Tier 1 release certification: 61 gates passed.
- Live anonymous production smoke: 10/10.
- Live isolated Firefox Developer Edition acceptance: 65/65.
- Production application-host monitor: 14/14.
- Authenticated production Nova acceptance: 14/14 in isolated Firefox
  Developer Edition using a disposable `qa-nova-live` identity.

The authenticated run confirmed the production Documents landing, entitlement
recognition, disposable document creation, title/body editing, autosave,
server persistence, refresh persistence, Trash, and permanent deletion. The
disposable document was removed, then the QA entitlement was revoked, all
sessions were deleted, and the account was disabled. A post-cleanup login
attempt returned 401. The local Nova editorial suite continues to provide the
owner-scoped legacy article list, conversion, editing, counts, metadata, and
lifecycle verification without using the owner's production browser session.

## Release and rollback

Source commit:
`a54e98ec6382328a79a96f62a217b86c579b0a29`

Certified manifest digest:
`63f9e5c7b30f0781726c1350a3a57884cab3a6b88023f922f8afd3405b1391c7`

| Worker | Deployed version | Rollback target |
| --- | --- | --- |
| Website/member/Groups (`theparanormalinitiative`) | `e5b25b14-fb02-4033-a0b7-f2cf2fffeb3b` | `8e016085-4579-4d3f-9f3b-882d17c84c9d` |
| StudioFlow (`tpi-studioflow`) | `e83134f9-3205-4384-9428-e59ccd47001d` | `10854a34-1f66-4f2e-903d-d22746d3a1f9` |
| Nova (`tpi-nova`) | `185fd611-41d7-4a41-8aa4-a5299eca0dc9` | `99cbf810-98c5-49ce-ad6a-7f0aa7429117` |

The release is live at 100% traffic. No production data migration or content
rewrite was performed.
