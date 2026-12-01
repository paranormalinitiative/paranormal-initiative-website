# Ghostology 101 lesson descriptions

Date: 2026-11-30  
Status: **DEPLOYED AND LIVE VERIFIED**

Each Ghostology 101 course lesson now has a short, lesson-specific
description on its Education Center card. Members can understand what a
lesson covers before opening it.

The original lesson titles and bodies remain unchanged. Descriptions are
stored as article subtitle metadata and remain editable in Nova. The guarded
metadata migration changed only the generic imported subtitles; any subtitle
that had already been customized in Nova was preserved.

## Verification

- Full release preflight: passed, 38 certified gates.
- Production D1 ledger: 79 repository migrations recorded, 0 missing.
- Production Firefox Education Center acceptance: **35/35 passed**.
- All 20 Ghostology 101 lessons have non-generic descriptions.
- Ghostology 101 Academy also has a descriptive subtitle.
- Investigation Science remains separate from Ghostology 101.
- Anonymous production smoke: 10/10 passed.

## Production release

- Release: `rel-a607cb2c574a-3adae2b0a239`
- Source commit: `a607cb2c574acef98ad98cc68f337d0348841df1`
- Main Worker: `97a9c795-c206-4867-963a-666a27bd3bec`
- Main Worker rollback: `0da20a5b-91f4-4f99-8021-0c8310cef047`
- StudioFlow Worker: `99c16eb5-75de-413f-9511-273bcd8a9067`
- StudioFlow rollback: `500ce96c-8f6e-42fe-82a9-e4898ed22841`
- Nova Worker: `227c5a55-7be9-4e71-a093-972b00513291`
- Nova rollback: `9ab8f4ec-389e-4598-9d37-c87f24daed0c`
- Traffic: 100% on the certified candidate
