# Nova Editorial Search and StudioFlow Destination Readiness

Date: **2026-11-29**  
Status: **DEPLOYED AND LIVE VERIFIED**

## Delivered

### Nova Editorial Workspace

- Added a server-backed **Search documents** field to the Documents surface.
- Search is scoped to the current Documents, Archive, or Trash view and folder
  selection.
- The existing Nova API title filter remains authoritative; no document bodies,
  permissions, ownership, revisions, or stored content were changed.
- Added an accessible clear action and a specific no-results message.

### StudioFlow Destinations

- Added a delivery-readiness panel to Destinations.
- Local StudioFlow checks the dedicated RTMP companion health endpoint and
  confirms FFmpeg availability before showing **Delivery ready**.
- Hosted StudioFlow clearly reports that the approved relay still needs to be
  configured; it does not claim that Go Live is available merely because a
  destination is saved.
- Existing manual RTMP, connected YouTube/Facebook destinations, recordings,
  Nova Edit, Studios, and provider credentials remain unchanged.

## Source and verification

| Area | Evidence |
| --- | --- |
| Nova source | Website repository `nova-app/` |
| StudioFlow source | `/Users/toddknipple/Documents/StudioFlow/web` commit `9c43543776331bf59db7a5188731c2c200176e28` |
| Nova build | `npm run build` passed |
| Nova parity | `verify:nova-006-editor-parity` — 12/12 passed |
| Nova Edit integration | `verify:nova-008-studioflow` — 13/13 passed |
| StudioFlow build | `npm run build` passed |
| Destination regression | `npm run check:destinations` — 20/20 passed |
| Social destination contracts | `verify:social-destinations` — 16/16 passed |
| Reproducible staging | `stage-studioflow-authoritative.mjs --apply` passed twice with matching assets |

The guarded release completed successfully:

| Release evidence | Result |
| --- | --- |
| Release | `rel-550ee0ba7f7a-e63709fe294f` |
| Website/member/Groups Worker | `57e22606-7110-4fe9-a50f-28a9c0054007` |
| StudioFlow Worker | `296fb35e-d783-49fa-b76b-2cb1cabbf615` |
| Nova Worker | `0e40fe0b-1fb1-48cb-9b00-3d0f5397f7cb` |
| Website rollback | `228680df-e3cf-48d1-8350-a30980056c5a` |
| StudioFlow rollback | `6aaa813d-2dac-4c4e-b749-bba0260f9bf7` |
| Nova rollback | `e6778b77-e1fd-4fb0-a966-c36e46972ece` |
| Full certification | 61 gates passed |
| Live anonymous smoke | 10/10 passed |
| Isolated production Firefox | 65/65 passed |

Hosted external livestream delivery remains configuration-required until an
approved relay is provisioned and a disposable provider stream is verified end
to end; this release implements the readiness state and does not claim hosted
Go Live availability.
