# Application Subdomain Cutover — 2026-11-29

Status: **DEPLOYED AND LIVE VERIFIED.**

StudioFlow and Nova now have independent production Custom Domains while
continuing to use the existing member authentication, D1 database, R2 bucket,
permissions, Studios, recordings, Groups, and Nova document records. No data
migration or permission change was performed.

## Custom Domains

| Application | Custom Domain | Worker | Version |
| --- | --- | --- | --- |
| StudioFlow | `https://studio.paranormalinitiative.com/` | `tpi-studioflow` | `4366395d-957e-4937-93a5-dc01e6ea5b90` |
| Nova | `https://nova.paranormalinitiative.com/` | `tpi-nova` | `29081403-db74-44fc-8614-951a01472150` |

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

- Source commit: `d6748038b43bd9f2e993bbdf4eccb4d132604589`
- Release: `rel-d6748038b43b-1dd498b7aa3c`
- Certification digest: `f35701a26e5364e113de6859e209e2a2b715798da3eb6957c0af35fd7440a16f`
- Full preflight: 61 gates passed.
- Production smoke: 10/10 passed.
- Isolated production Firefox acceptance: 65/65 passed.
- Direct isolated Firefox StudioFlow subdomain acceptance: root and legacy
  paths rendered the authenticated StudioFlow application using the shared
  session.
- Direct anonymous and limited-QA Nova-host requests returned the expected
  protected `403`. The authorized Nova-entry source boundary remains certified
  at 13/13; no owner credential was used to bypass the available QA account's
  capability limit.

Website Worker version: `ee81b998-e086-45fe-ba4b-4667fe584bf1`.
Coordinated website rollback target: `af3c782d-c759-4eba-8a0e-9238b26f3f46`.
The previous service versions are recorded in
`.local-dev/application-service-deployments.json` and were not needed for
rollback.
