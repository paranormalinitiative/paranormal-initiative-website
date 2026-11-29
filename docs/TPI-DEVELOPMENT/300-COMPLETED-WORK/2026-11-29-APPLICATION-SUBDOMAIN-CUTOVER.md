# Application Subdomain Cutover — 2026-11-29

Status: **DEPLOYED AND LIVE VERIFIED.**

StudioFlow and Nova now have independent production Custom Domains while
continuing to use the existing member authentication, D1 database, R2 bucket,
permissions, Studios, recordings, Groups, and Nova document records. No data
migration or permission change was performed.

## Custom Domains

| Application | Custom Domain | Worker | Version |
| --- | --- | --- | --- |
| StudioFlow | `https://studio.paranormalinitiative.com/` | `tpi-studioflow` | `6aaa813d-2dac-4c4e-b749-bba0260f9bf7` |
| Nova | `https://nova.paranormalinitiative.com/` | `tpi-nova` | `e6778b77-e1fd-4fb0-a966-c36e46972ece` |

Cloudflare created the DNS and certificate bindings through Wrangler Custom
Domain declarations in `wrangler.studioflow.toml` and `wrangler.nova.toml`.
The main website Worker remained the authentication and member front door.

## Authentication and routing behavior

- The main host, StudioFlow host, and Nova host share the existing
  `tpi_session` cookie through the production-only
  `TPI_SESSION_COOKIE_DOMAIN=paranormalinitiative.com` setting.
- The migration preserves an existing main-host session and clears the old
  host-only cookie without reviving a logout session.
- Local and development Workers remain host-only, HTTP-safe, and single-Worker
  on `http://127.0.0.1:8787/`.
- The StudioFlow and Nova root hosts normalize only their own `/` entry path;
  legacy `/studio/` and `/nova/` paths remain available.
- Unauthorized direct requests continue to fail closed with `403`.

## Release evidence

- Source commit: `a114921716ba20626db9248223f810e1bd9389f8`
- Release: `rel-a114921716ba-5b703392959a`
- Certification digest: `d638aa564deb6c529e84073622986828d8f57d26a80fa4b91aa54cba4f9ae6a3`
- Full preflight: 61 gates passed.
- Production smoke: 10/10 passed.
- Isolated production Firefox acceptance: 65/65 passed.
- Direct isolated Firefox StudioFlow subdomain acceptance: root and legacy
  paths rendered the authenticated StudioFlow application using the shared
  session.
- Direct canonical and legacy Nova-host acceptance passed 21/21 with the
  authorized synthetic `qa-nova-prod` identity, including shared-cookie
  continuity, Documents, Slides, the Nova API, and the editorial compatibility
  route. Anonymous protected-route monitoring passed 14/14.

Website Worker version: `228680df-e3cf-48d1-8350-a30980056c5a`.
Coordinated website rollback target: `f5fa09a6-eceb-47e2-91a3-0dd766b444ea`.
StudioFlow rollback target: `24e26b76-849e-4565-99cc-137b1625b356`.
Nova rollback target: `cfc4bdb0-c618-44e9-81ec-23a408992f57`.
The previous service versions are recorded in
`.local-dev/application-service-deployments.json` and were not needed for
rollback.

The compatibility aliases remain active: the website's `/studio/` and `/nova/`
paths continue to route to the protected application services while members
transition to the canonical subdomains.
