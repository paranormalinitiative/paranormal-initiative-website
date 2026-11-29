# TPI-ARCH-006 — Application Service Separation

Status: **deployed and live verified** on `codex/tpi-development`.

## Purpose

The Paranormal Initiative now has explicit application boundaries for the public
website, member/Groups platform, StudioFlow, and Nova. The public host paths
remain unchanged. Production deploys the website, StudioFlow, and Nova as
separate Worker packages while keeping the existing D1 database, R2 bucket,
session cookie, and object keys. Current members, permissions, Studios,
recordings, Groups, and Nova documents therefore require no data move.

## Ownership map

| Surface | Public paths | Worker | Primary ownership |
| --- | --- | --- | --- |
| Website | `/`, public pages, Education Center, published reading | `theparanormalinitiative` | public presentation and published output |
| Member/Groups | member pages, sessions, entitlements, Administration Center, `/teams` APIs | `theparanormalinitiative` | identity, permissions, membership, Groups |
| StudioFlow | `/studio/`, `/api/studio/*`, `/api/notes/*`, Studio media and recovery snapshots, room relay APIs | `tpi-studioflow` | Studio UI, Studio state, recordings/media authorization |
| Nova | `/nova/`, `/content-editor-nova/`, `/paper-editor*`, Nova/editorial/article APIs | `tpi-nova` | editorial workspace and Nova documents |

The executable routing map is `/lib/application-boundaries.js`. No application
may infer access from a URL, an object key, browser storage, or a raw member
role. Consumer APIs continue to resolve server-side capabilities and row
ownership.

## Deployment model

Production `wrangler.toml` keeps the website Worker as the host front door and
adds service bindings named `STUDIOFLOW_SERVICE` and `NOVA_SERVICE`. Those
bindings preserve the original request URL and `tpi_session` cookie while
executing the application in its own Worker. `wrangler.local.toml` and
`wrangler.dev.toml` intentionally omit the bindings; the official local
acceptance environment remains `http://127.0.0.1:8787/studio/`.

The independent Workers now also declare production Custom Domains:
`studio.paranormalinitiative.com` for StudioFlow and
`nova.paranormalinitiative.com` for Nova. Production sets the shared cookie
domain only for controlled TPI hosts. The main host remains the member login
front door, and the migration preserves the existing host-only session while
the browser receives the shared cookie. Local and development configurations
remain host-only and do not declare these Custom Domains.

The certified release candidate contains three independently hashed packages:

- the website candidate;
- `application-services/studioflow` with `worker-studioflow.js` and StudioFlow assets;
- `application-services/nova` with `worker-nova.js`, Nova assets, and the editorial entry files.

The complete production package split completed on 2026-11-29. The exact
deployment record is [Application Service Separation Release](../300-COMPLETED-WORK/2026-11-29-APPLICATION-SERVICE-SEPARATION-RELEASE.md).
The subsequent Custom Domain cutover is recorded in [Application Subdomain Cutover](../300-COMPLETED-WORK/2026-11-29-APPLICATION-SUBDOMAIN-CUTOVER.md).

Production deployment order is:

1. certify the complete candidate and all boundary/permission gates;
2. deploy `tpi-studioflow` and `tpi-nova` from the certified application packages;
3. deploy `theparanormalinitiative` from the website package, which excludes
   StudioFlow and Nova application assets;
4. run anonymous smoke, permission checks, and isolated Firefox acceptance;
5. record each Worker version and rollback target in the release record.

If live acceptance fails, the release runner rolls back the website front door
and then the application Workers from the recorded deployment versions. The
three packages are versioned independently, but the release is treated as one
coordinated production unit. No schema SQL or data copy is part of this
separation.

## Authorization contract

`GET /api/authz/context` is the versioned server-derived context for future
independently deployed clients. It contains the account state, named
capabilities, effective staff role, explicit editorial capabilities, Groups
roles, an entitlement revision, and a short expiry. It is private and no-store.

The member platform remains the only source of session identity and capability
resolution. StudioFlow and Nova may consume the context, but they do not write
membership or Groups rows. `team_members` remains owner-only exactly as
deployed; no admin/member role workflow is introduced by this change.

The following remain separate and fail closed:

- Creator capability controls StudioFlow access;
- Contributor capability controls Nova editorial workspace access;
- editorial review and publish are explicit ledger capabilities;
- Administration Center role checks remain distinct from editorial authority;
- row ownership is checked by the API that owns the row;
- anonymous requests receive 401 where authentication is required, and
  authenticated but unauthorized requests receive 403 or 404 according to the
  existing resource contract.

## Theme contract

Website theme selection remains user-configurable. StudioFlow now loads its
own `studio/theme-adapter.js`; Nova already owns its own theme bootstrap. The
website Worker does not inject website presentation code into those documents.
Application semantic colors remain application-owned: the active microphone
signal is green, idle is neutral, and error is red regardless of the selected
site accent.

## Required checks for future agents

Before changing one surface, run the boundary suite and the surface-specific
checks. Shared Worker, auth, D1/R2, Wrangler, or release-tooling changes require
the full profile.

```sh
npm run verify:arch-001-permission-matrix
npm run verify:arch-001-groups-isolation
npm run verify:arch-001-route-inventory
npm run verify:arch-001-theme-invariants
npm run verify:arch-001-nova-entry-boundary
npm run verify:arch-001-media-authorization
npm run verify:arch-002-application-boundaries
npm run verify:arch-003-build-isolation
npm run verify:arch-004-application-separation
```

Use `npm run dev:local` for owner acceptance. Do not replace port 8787 with an
isolated server. Production uses only:

```sh
npm run release:preflight
TPI_PRODUCTION_DEPLOY=approved npm run release:production
```

The release candidate is immutable. Do not rebuild an application after
certification, change a service binding by hand, apply schema SQL inside the
release, or use a browser profile containing owner data for automated testing.

Production website candidates exclude `studio/`, `nova/`,
`content-editor-nova/`, the Paper Editor entry files, and the application
Worker entry files. If a required production service binding is absent, the
website front door returns a no-store `503` rather than serving a mixed or
partial application. Local and development configurations intentionally omit
the bindings and continue serving the complete integrated application through
the official single Worker on port 8787.

The Administration Center remains part of the website/member package. Groups
remains owner-only and does not grant StudioFlow or Nova access. Creator
Incentive financial behavior remains disabled and fail-closed until its policy
is approved; eligibility foundations are not a payout policy.
