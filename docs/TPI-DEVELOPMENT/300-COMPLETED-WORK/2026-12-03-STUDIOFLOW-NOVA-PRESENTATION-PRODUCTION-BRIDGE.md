# StudioFlow Nova Presentation Production Bridge

Date: **2026-12-03**  
Status: **DEPLOYED AND LIVE VERIFIED**

## Delivered

StudioFlow Nova Edit now connects editable Nova Slides presentations to the
StudioFlow production plan:

- Nova exposes **Add to Production** only in the embedded StudioFlow mode.
- The action is available only after the presentation is saved.
- Nova sends the presentation ID and title through a typed, origin-targeted
  parent message.
- StudioFlow validates the iframe source and Nova origin before accepting it.
- My Scenes stores a deduplicated `Nova Presentation` shortcut per presentation.
- The shortcut persists with the active Studio's scene-panel manifest.
- Selecting it reopens the same presentation at its Nova Slides editor route.
- Removing or renaming the shortcut does not delete or alter Nova content.
- The existing Documents and Slides editor, presenter mode, revisions,
  authentication, permissions, legacy content, and application boundaries stay
  intact.

StudioFlow does not copy slide content or claim ownership of the presentation.
Nova remains the editable source of truth; StudioFlow keeps the production-plan
reference. Live compositor rendering of a Nova deck remains a separate future
track and was not represented as part of this bridge.

## Source and release

| Item | Verified value |
| --- | --- |
| StudioFlow source commit | `855eb5549e94f881c876f4b2ce60e2d06df000c6` |
| Website release commit | `48838a13142dcea67704c6f978201e9a30c85f3b` |
| Release | `rel-48838a13142d-7b9768d1b90f` |
| Certified manifest digest | `e2501ae19798dd0a94b332da59536a283fd2edf55e2ac695eb92a756e488fe5b` |
| StudioFlow JavaScript | `index-CUez9dpo.js` — SHA-256 `8118f72219c51150040380b1a60213a426efd1b390aa2a0eff774d18c5a5e15e` |
| StudioFlow CSS | `index-DySDa5QY.css` — SHA-256 `d3ddfa74193cd55098e648d990afa6f226d789647bdb7c1d6131eed46cb8fa4e` |

## Production versions and rollback targets

| Worker | Deployed version | Immediate rollback target |
| --- | --- | --- |
| Website/member/Groups (`theparanormalinitiative`) | `f6e3a2e0-9943-41f8-8f2c-000a15022c02` | `9312ffe1-6d9f-488b-a930-ceee4d4de997` |
| StudioFlow (`tpi-studioflow`) | `4690efb6-60fa-4a36-80b5-417cd3e97ac9` | `9b00ed64-08ce-407d-a915-74f0b1e4bf8f` |
| Nova (`tpi-nova`) | `c9e4a9b6-f54a-44ad-8a10-d8480c8d22ce` | `1638d3c6-39d1-4950-86a4-43ef9efbec7a` |

Application Workers were deployed before the website front door. The front
door was confirmed at 100% traffic after live verification.

## Verification

- Nova Edit bridge verifier: **18/18 passed**.
- Nova Slides parity verifier: **23/23 passed**.
- Nova Documents editor parity verifier: **12/12 passed**.
- Application boundary verifier: **7/7 passed**.
- Full Tier 1 preflight: **62 certified gates passed**.
- Authoritative StudioFlow source: two clean detached-worktree builds matched.
- Local isolated Firefox Developer Edition acceptance: **65/65 passed**.
- Live isolated production Firefox Developer Edition acceptance: **65/65 passed**.
- Anonymous production smoke: **10/10 passed**.
- Microphone, Studio lifecycle, ownership, deletion, Notes, responsive,
  mobile, Teleprompter, and protected-application suites passed during the
  same certification.

The separate Codex computer-control browser channel was unavailable on this
machine, so no owner Firefox profile was reused and no manual owner-browser
tab was touched. The release used the maintained disposable Firefox profiles
and the existing browser acceptance suite; the new bridge's direct contract is
covered by the 18-check verifier above.

No production schema write, member-data change, Studio mutation, recording
change, Nova document change, R2 deletion, DNS change, or Crossroads mutation
was made.
