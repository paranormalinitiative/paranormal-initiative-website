# StudioFlow TPI launch and canonical-host routing hardening

Date: 2026-12-02

Status: **DEPLOYED AND LIVE VERIFIED**

## Outcome

StudioFlow's TPI Live Video and Podcast launch flows are now complete across
the member-facing website and canonical StudioFlow host:

- Creator Studio entitlement is recognized for eligible members even when the
  base membership role remains `member`.
- Live Video and Podcast launches preserve their mode through destination setup
  and OAuth callbacks.
- StudioFlow back controls return to the correct TPI destination page.
- The canonical StudioFlow service explicitly owns the shared session and TPI
  flow API families used by the standalone application.
- The canonical host serves the current StudioFlow bundle after authentication;
  the old bundle is absent.
- The existing `/studio/` compatibility route remains protected and available
  for members transitioning to the canonical host.

## Verification

- Full Tier 1 certification: 62/62 gates passed.
- StudioFlow TPI launch verifier: 12/12.
- Local isolated Firefox Developer Edition acceptance: 65/65.
- Production isolated Firefox Developer Edition acceptance: 65/65.
- Anonymous production smoke: 10/10.
- Application host monitor: 16/16.
- Authenticated canonical StudioFlow host probe: login 200, session 200,
  application page 200, current bundle present, obsolete bundle absent.
- StudioFlow lifecycle: 29/29.
- StudioFlow ownership/dashboard: 40/40.
- StudioFlow deletion/archive: 32/32.
- StudioFlow deletion safety: 26/26.
- Permanent deletion acknowledgement: 38/38.
- Floating actions menu: 44/44.
- Production item colors and teleprompter: 43/43.
- Scene persistence: 30/30.
- Notes workspace: 37/37 functional and 67/67 visual.
- Home layout: 41/41.
- True mobile viewport: 19/19.
- Microphone meter user activation: 22/22.
- Quiet microphone meter: 22/22.
- Production D1 migration ledger: 79/79 reconciled, zero writes.

## Release record

- Release: `rel-3dd866a43576-a71f3eddd4e6`
- Website source commit: `3dd866a43576811ec88b18a37290f7caf42b99b4`
- StudioFlow source commit: `cf3787499fa02311aa3d31254789446304b950a2`
- Certification manifest digest:
  `2d9e46fe31214e64af363500ba8d31f309420b2c51b00c5fc3d5267c68d3805f`

| Worker | Deployed version | Rollback target |
| --- | --- | --- |
| Website/member/Groups (`theparanormalinitiative`) | `addcc2f2-6905-40c0-bc9a-bd89412e04a2` | `b6d5d069-361a-4242-ae56-3727aae2d3a6` |
| StudioFlow (`tpi-studioflow`) | `a597465d-5e7d-49f6-a040-65f00bf10f5f` | `27f912d1-76f7-4bf8-b56c-0ee2f8de804f` |
| Nova (`tpi-nova`) | `8e5a686d-1697-438d-9f1f-e4fc3af5ca7e` | `2cb06b2b-0d09-4d97-8b53-f3feee87f1ab` |

## Safety notes

The release changed only the shared application-boundary allow-list and its
verification contract, together with the previously certified StudioFlow
launch bundle. No DNS changes were made. Production schema readiness and the
D1 migration ledger were read-only. Synthetic disposable QA fixtures were
cleaned up by the acceptance suites; owner accounts and member content were
not modified.
