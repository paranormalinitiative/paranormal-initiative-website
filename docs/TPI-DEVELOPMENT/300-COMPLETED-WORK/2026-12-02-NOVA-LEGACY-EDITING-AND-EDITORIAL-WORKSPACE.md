# Nova legacy editing and editorial workspace improvements

Date: 2026-12-02

Status: **DEPLOYED AND LIVE VERIFIED**

## Scope

Nova's Documents workspace was improved so older owner-authored Education
Center content remains usable as normal editorial content. The work covered
document organization, legacy article discovery, removed-content recovery,
article metadata editing, and title synchronization.

## Implemented

- Added persistent document sorting: newest, oldest, title A–Z, and title Z–A.
- Expanded legacy search to include title, subtitle, destination, contribution
  type, and author.
- Kept removed unlinked owner articles visible in Trash for recovery and later
  opening in Nova.
- Added an editable Public article details panel for subtitle, destination,
  contribution type, author, affiliation, organization, correspondence, and
  website.
- Kept the Nova document title as the single public-title control and
  synchronized title changes to the linked Education Center article.
- Preserved server-side ownership, review locking, autosave, revisions,
  Trash/restore, permanent-delete safeguards, and member isolation.
- Allowed an article's owner to edit attached metadata after public removal;
  removed content remains unable to bypass the protected review/publication
  workflow.

## Verification

- Nova editorial workspace verifier: 29/29.
- Nova Core isolated API verification: 105/105.
- Nova isolated Firefox editor acceptance: passed.
- Full release preflight: 62/62, Tier 1.
- Production anonymous smoke: 10/10.
- Production Firefox Developer Edition acceptance: 65/65.
- New main Worker confirmed at 100% traffic.

No production schema migration or production content mutation was performed.
Disposable test records and browser profiles were used for acceptance.

## Release record

- Release: `rel-37162885200f-840cc2e2cb44`
- Website source commit: `37162885200fb05a40f1091189ec9f33d1977e1d`
- Certified manifest: `53d2a34a36f77b4da900833cb7f799910071c222da3b9a9c85903e46464f6101`
- StudioFlow source commit carried forward: `cf3787499fa02311aa3d31254789446304b950a2`

| Worker | Deployed version | Rollback target |
| --- | --- | --- |
| Website/member/Groups | `a946f2b4-1d11-48a3-84c1-0dae3a8c1349` | `addcc2f2-6905-40c0-bc9a-bd89412e04a2` |
| StudioFlow | `ddae3003-7817-40f3-978f-b1aa0fe267d7` | `a597465d-5e7d-49f6-a040-65f00bf10f5f` |
| Nova | `3c37311a-afe2-4666-8de1-427dbb734ceb` | `8e5a686d-1697-438d-9f1f-e4fc3af5ca7e` |
