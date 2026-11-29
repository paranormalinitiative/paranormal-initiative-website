# Nova Editorial Workspace Workflow Controls

Date: **2026-11-29**  
Status: **DEPLOYED AND LIVE VERIFIED**

## Delivered

Standalone Nova now exposes the contributor-facing editorial state for a linked
Education Center article. Contributors can see whether a document is enrolled,
submitted, in review, changes requested, approved, or published, and can use the
server-guarded actions that apply to their state:

- Submit for review
- Withdraw a submission before review begins
- Resubmit after reviewer-requested changes
- Start a new revision after an approved article is published

Submitted, in-review, and approved documents become read-only in Nova. The
surface reports contributor-visible reviewer feedback without exposing reviewer
identity, private notes, or Publisher-only details. Reviewer and Publisher
authority remains in the protected Administration Center and existing Worker
workflow routes.

Nova Edit inside StudioFlow deliberately does not render this editorial panel;
StudioFlow's existing Notes/Nova integration remains unchanged. Existing Nova
documents, revisions, folders, permissions, Groups, Studios, recordings, and
public article snapshots were preserved. No production migration or data
mutation was performed.

## Source and verification

| Area | Evidence |
| --- | --- |
| Source commit | `569f6deba9e609000c771f0b14d041667d05bd99` |
| Nova source verifier | `verify:nova-009-editorial-workspace` — 11/11 passed |
| Nova browser acceptance | `verify:nova-004` — 144/144 passed |
| Full release certification | 61 gates passed; Tier 1 full profile |
| Anonymous production smoke | 10/10 passed |
| Live isolated Firefox acceptance | 65/65 passed |
| Canonical/legacy host monitor | 14/14 passed |

## Production release

| Release evidence | Result |
| --- | --- |
| Release | `rel-569f6deba9e6-6ba921d6ed78` |
| Website/member/Groups Worker | `437a149a-4c25-429a-a10a-e0f0da5796af` |
| StudioFlow Worker | `890937a6-6841-47a2-a113-c5fcc1b88679` |
| Nova Worker | `8a653166-9635-4c18-8ee4-c03217889e7f` |
| Website rollback | `57e22606-7110-4fe9-a50f-28a9c0054007` |
| StudioFlow rollback | `296fb35e-d783-49fa-b76b-2cb1cabbf615` |
| Nova rollback | `0e40fe0b-1fb1-48cb-9b00-3d0f5397f7cb` |

The canonical hosts remain `studio.paranormalinitiative.com` and
`nova.paranormalinitiative.com`. The `/studio/` and `/nova/` paths remain active
compatibility aliases during member transition.
