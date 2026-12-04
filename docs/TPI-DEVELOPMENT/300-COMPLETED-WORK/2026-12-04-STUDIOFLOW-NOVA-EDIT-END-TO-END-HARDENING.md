# StudioFlow and Nova Edit End-to-End Hardening

Date: **2026-12-04**  
Status: **DEPLOYED AND LIVE VERIFIED**

## Delivered

The StudioFlow/Nova Edit product track is complete for owner live testing.

- Added a new Nova Slides presentation to an already populated StudioFlow
  **My Scenes** library.
- Confirmed the handoff saves to the server-backed Studio workspace.
- Confirmed the Nova presentation renders in the StudioFlow compositor and
  advances to its next slide.
- Reopened the same production item in Nova Edit, changed its title, and
  confirmed the update returned to StudioFlow and persisted server-side.
- Preserved existing Nova presentations and the existing StudioFlow scene
  configuration.
- Increased the finite normalized workspace-state bound from 64 KiB to 256
  KiB so realistic My Scenes libraries remain editable and saveable.
- Corrected the acceptance verifier's final server read-back to use Nova's
  canonical application host.

Nova remains the editable source of truth. StudioFlow keeps the production
shortcut and normalized snapshot needed for preview; removing a shortcut does
not delete the Nova document or presentation.

## Source and release

| Item | Verified value |
| --- | --- |
| Website release commit | `eb8e95f25d823ac4fa310a399e164670fa3acb30` |
| StudioFlow source commit | `1502847b50f33ea1310e6367576b54de3b18caac` |
| Release | `rel-eb8e95f25d82-657c9e4337dc` |
| Certified manifest digest | `9e872247ee9cc177b5ce2734ee6cd943ba1b10bd80990366b467bd2d4bcd6fca` |

## Production versions and rollback targets

| Worker | Deployed version | Immediate rollback target |
| --- | --- | --- |
| Website/member/Groups (`theparanormalinitiative`) | `471b3ba1-4614-487c-b2fb-937bf0e07086` | `104e4214-2ef8-47a3-9a97-d357e3939afe` |
| StudioFlow (`tpi-studioflow`) | `9b46d864-f4f6-464b-b0b3-3e104512ca51` | `267fce29-56e1-40ec-99ef-00105815ab8a` |
| Nova (`tpi-nova`) | `45388cb9-4851-434f-b0c1-529f48301a48` | `b18ccc0c-9bd0-4a2e-907c-1b6d8931241f` |

## Verification

- Full Tier 1 release preflight: **62 certified gates passed**.
- Anonymous production smoke: **10/10 passed**.
- Live isolated Firefox Developer Edition acceptance: **66/66 passed**.
- Nova/StudioFlow bridge acceptance: **15/15 passed**.
- The bridge run covered authentication, Add to Production, server-backed
  persistence, compositor rendering, slide advance, reopen-for-editing,
  updated-title propagation, and final Nova server read-back.
- Disposable QA presentations were removed after verification.
- No owner browser profile, owner Studio, member content, recordings, or
  production data was mutated.

Canonical live entry points:

- [StudioFlow](https://studio.paranormalinitiative.com/)
- [Nova](https://nova.paranormalinitiative.com/)
