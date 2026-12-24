# TPI Development Overview

## Current production checkpoint — 2026-11-28

The latest verified production application release is
`rel-866d7dceb6aa-baa4d7bef88a`, Worker
`0994ee34-a351-4736-b0c5-e4db53ec4803`, at 100% traffic. It integrates website
source `866d7dceb6aa59cb7e419bb33a64cfb483a2e5f8` and authoritative StudioFlow
source `2d48f07c64723031a056eea37ed6d611a957d076`. It makes the visible host
and program microphone meters follow the Mic volume control site-wide and keeps
their active-signal color green across all TPI site themes, while retaining a
separate raw-input diagnostic path for device troubleshooting.
The release passed 31 certified preflight gates, production smoke 10/10, and
isolated production Firefox 65/65. The immediate rollback target is
`1d3b2dd6-02f6-4732-8fc0-d9abdf534df7`. StudioFlow remains separately
versioned and protected by immutable candidate hashing and byte-integrity
guards; it is not disconnected from the build because that would risk source
and deployed-artifact drift. This production checkpoint does not change the
separate development-environment records below.

## Scope

The Paranormal Initiative (TPI) is maintained from the canonical checkout:

/Users/toddknipple/Documents/GitHub/paranormal-initiative-website

The repository contains the public website, member/community features, Cloudflare Worker APIs, the protected Creator Studio integration, and the separate Refine + shadcn/ui Administration Center preview.

## Official workspace rules

The canonical application source is:

`/Users/toddknipple/Documents/GitHub/paranormal-initiative-website`

All approved application development must use this checkout. The Desktop workspace at `/Users/toddknipple/Desktop/paranormal-initiative-website` is an older checkout containing unique uncommitted StudioFlow/member-site work and approximately 188 MB of Paranormal Teams research, verification data, review queues, evidence, and scripts. It is preserved archive/research material. Do not delete, overwrite, automatically synchronize, merge, or deploy from it. Any useful work must be separately reviewed before incorporation.

The maintained website release branch is `codex/tpi-development`. Preserve
`main` and do not merge to it unless the owner explicitly changes branch
policy. Guarded production deployment from `codex/tpi-development` is covered
by the standing authority when the current task calls for a live release.

Creator Studio source is maintained inside this repository at
`creator-studio/`. Follow `TPI-STUDIOFLOW-SOURCE-TO-LIVE-WORKFLOW.md`; source,
local runtime, development Worker, GitHub, and production are still distinct
states, but there is only one project checkout.

## Environment status

| Environment | Address | Status |
| --- | --- | --- |
| Local source | repository checkout | Available; commands are documented in 003-LOCAL-DEVELOPMENT.md |
| Cloudflare development | https://theparanormalinitiative-dev.paranormalsomerset.workers.dev/ | VERIFIED isolated Worker, D1, R2, and authenticated test workflow |
| Production | https://paranormalinitiative.com/ | Protected; latest verified application release recorded above |

The root Wrangler configuration remains production-bound: Worker `theparanormalinitiative`, D1 `tpi_contributor_portal` (`f36b9161-b517-4634-9857-bef4147cefe3`), and R2 `tpi-contributor-media`. The development configuration is `wrangler.dev.toml`; it binds `TPI_DB` to `tpi_contributor_portal_dev` (`4948ecc5-35de-4782-8f6b-b07fa1782b66`) and `TPI_MEDIA` to `tpi-contributor-media-dev`.

The development architecture is implemented and deployed. Its development-only accounts are `tpi-dev-owner` and `tpi-dev-member`; passwords are not documented or committed. The Worker has no cron trigger and no Resend secrets.

## Historical TPI-DEV-026 development status

At the time of TPI-DEV-026, the latest committed source was `ba050af` on
`codex/tpi-development`. The latest
deployed application source was `a8ef0df`, served by development Worker
version `a51e3478-b620-4b6b-811c-a777af9b4a95`. The deployed provenance endpoint
reports that Worker, branch, and source commit directly.

DEV-024 and DEV-025 verified owner-scoped workspace persistence, entitled creator
access, cross-account isolation, local JSON configuration backup/import, and
recording-storage boundaries. DEV-026 found no new runtime application defect;
authenticated browser visual acceptance, browser file-picker behavior, browser
session-restart recording recovery, and positive external RealtimeKit behavior
remain unverified or separately authorized.

The development D1 contains `studio_workspaces`. The remote migration ledger
still reports `0051_studioflow_workspaces.sql` as pending even though the table is
present. This is a migration-ledger reconciliation item; no migration was applied
by DEV-026.

## Safety decision

The workers.dev address must not be treated as an isolated development environment. The public HTML returned by the workers.dev address and the production domain was byte-identical during this audit (19,312 bytes each; SHA-256 87669c4992174b729e1b8d220c24dfd041951d3de008fe9041f747ed1b86d6e0c2c6f). The configured deployment target also exposes the production D1 and R2 bindings.

The historical shared workers.dev endpoint remains production-bound and must not be used for development. Remote development deployment now uses only the explicit dev configuration and preflight script.

## Status vocabulary

- **Verified current state** means directly inspected in the repository or Cloudflare configuration and supported by an audit record.
- **Approved future architecture** means the intended design recorded for later implementation; it is not an active environment.
- **Implemented and tested** means the change has both source evidence and execution evidence. A document describing a safeguard does not prove that the safeguard exists.

## Protected areas

Do not replace /admin-panel, modify production member data, change production authentication, alter production R2 objects, activate memberships, launch livestreaming, implement new administrative roles, or access other projects as part of this workflow.
