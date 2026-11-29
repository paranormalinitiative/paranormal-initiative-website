# Nova Editorial Search and StudioFlow Destination Readiness

Date: **2026-11-29**  
Status: **IMPLEMENTED / RELEASE CANDIDATE READY**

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

The candidate still requires the standard full release preflight, guarded
production deployment, and isolated Firefox acceptance before it is described
as live. Hosted external livestream delivery remains configuration-required
until an approved relay is provisioned and a disposable provider stream is
verified end to end.
