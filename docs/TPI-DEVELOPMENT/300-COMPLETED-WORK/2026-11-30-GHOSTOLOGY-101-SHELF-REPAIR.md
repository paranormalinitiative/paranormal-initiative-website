# Ghostology 101 shelf repair

Date: 2026-11-30  
Status: **DEPLOYED AND LIVE VERIFIED**

Ghostology 101 now has its own Education Center shelf and remains available
through the existing left navigation. Investigation Science is reserved for
investigation practice, planning, mythology, techniques, workflows, and
future investigation papers.

## Content classification

The targeted production classification migration moved 22 existing Ghostology
records from `education-area-investigation-science.html` to
`ghostology-101.html`:

- Ghostology 101 overview and course records remain published.
- Article bodies, links, ownership, publication state, and Nova/editorial
  history were not changed.
- The records remain editable in Nova; the destination change only places them
  on the correct Education Center shelf.
- A protected pre-migration production export was created before the update.

The Investigation Science shelf continues to show its overview and current
investigation-science papers. No Ghostology title remains mixed into that
shelf.

## Verification

- Full release preflight: passed, 38 certified gates.
- Production D1 ledger: 78 repository migrations recorded, 0 missing.
- Production classification query: 22 targeted records on
  `ghostology-101.html`.
- Production Firefox Education Center acceptance: **34/34 passed**.
- Investigation Science in live acceptance: 8 entries, no Ghostology titles.
- Ghostology 101 in live acceptance: 23 entries, including the 22 migrated
  records and its overview.
- Desktop and mobile shelf layout checks passed with no horizontal overflow.
- Anonymous production smoke: 10/10 passed.

## Production release

- Release: `rel-75dc7d5fd2fc-87470a2c4ebf`
- Source commit: `75dc7d5fd2fc04f01831b534d7bf29de469ef8e2`
- Main Worker: `0da20a5b-91f4-4f99-8021-0c8310cef047`
- Main Worker rollback: `6ec480b6-40fe-48db-9d9c-5e3cdd54ba29`
- StudioFlow Worker: `500ce96c-8f6e-42fe-82a9-e4898ed22841`
- StudioFlow rollback: `f61ad5ba-b73d-4c6c-a800-86612bacc6e9`
- Nova Worker: `9ab8f4ec-389e-4598-9d37-c87f24daed0c`
- Nova rollback: `6c1ebc8f-360c-4972-9714-060c6d3205fc`
- Traffic: 100% on the certified candidate

The next content task can add new Investigation Science papers without
reclassifying Ghostology material.
