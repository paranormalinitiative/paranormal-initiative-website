# Nova Unified Document Library

Date: 2026-11-30

Status: **DEPLOYED AND LIVE VERIFIED.**

Nova's Documents view now presents native Nova documents and the owner's
previously created papers and articles in one unified, date-sorted library.
Older content no longer appears in a separate section or carries a visible
legacy label. Existing article records remain unchanged.

Selecting an older paper or article opens it through the existing Nova
conversion workflow and creates a structured Nova working document linked to
the original article. The original public record remains intact until the
owner edits and publishes a revision. After conversion, the structured Nova
document appears in the same library as every other Nova document.

The unified projection is limited to active Documents views (All documents
and Unfiled); Archive and Trash continue to show the status-specific Nova
records. Search applies to both native Nova documents and unlinked owned
articles. No production data migration was performed, and no article,
document, revision, permission, Group, Studio, recording, or authentication
record was deleted or changed by the release.

## Verification

- Nova typecheck and production bundle build passed.
- Editorial workspace verifier passed 19/19.
- Isolated Nova browser acceptance passed 144/144 in Firefox Developer Edition
  and Chromium.
- Full release certification passed 61 gates.
- Live anonymous production smoke passed 10/10.
- Live isolated Firefox Developer Edition acceptance passed 65/65.
- The deployed candidate reached 100% traffic.

## Release evidence

- Release: `rel-3481b499e8ff-d403a6261da8`
- Source commit: `3481b499e8ff135de055e68387034c6b041d74db`
- Certification manifest digest: `52c4b7555a498784bcf6f76a4c4ab5612faec5de0fed2462ef16abb2a48cf068`
- Website/member/Groups Worker: `6ec480b6-40fe-48db-9d9c-5e3cdd54ba29`
- Website rollback: `fc9184a2-29f4-415c-8ebb-a67a133549f5`
- StudioFlow Worker: `f61ad5ba-b73d-4c6c-a800-86612bacc6e9`
- StudioFlow rollback: `4d763e97-b152-4e8c-b1ce-f2b00dcdcf99`
- Nova Worker: `6c1ebc8f-360c-4972-9714-060c6d3205fc`
- Nova rollback: `a536d326-6171-4bfa-86e8-7e7597ea1547`
