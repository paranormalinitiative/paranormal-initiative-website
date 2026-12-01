# Ghostology Feed Cleanup

Date: 2026-11-30  
Status: deployed and verified

## Outcome

Ghostology 101 remains published, searchable, accessible, and editable in
Nova. The shared Community Feed and member Profile Feed now show one
`Ghostology 101` course-overview entry instead of repeating all 20 individual
lesson records as separate feed cards.

Opening the overview still provides the complete Ghostology 101 lesson library
and links to each full lesson. No Ghostology article was deleted, unpublished,
reassigned, or made read-only.

The filter is deliberately limited to the imported Ghostology lesson records,
identified by their stable source prefix and course-lesson title pattern. It
does not hide ordinary member articles, other Education Center content, or the
course overview itself.

## Verification

- Member interaction source contracts: 45/45 passed.
- Site-wide responsive audit: 1,340/1,340 passed.
- Six-theme visual family: 204/204 passed with zero overflow, blank pages,
  broken images, or page errors.
- Live anonymous production smoke: 10/10 passed.
- Live isolated Firefox Developer Edition acceptance: 65/65 passed.
- The full StudioFlow regression and protected application checks passed; no
  StudioFlow or Nova application behavior was removed.

## Release evidence

- Release: `rel-32cbf50f54d2-0f5b02c25eb1`
- Source commit: `32cbf50f54d2258230ab4f92aa08424329d60dda`
- Certification: Tier 1 shared-API profile, 35 gates passed
- Website Worker: `fc9184a2-29f4-415c-8ebb-a67a133549f5`
- Website rollback: `9e52726a-b10e-4fc5-9ea0-cc6f10627690`
- StudioFlow Worker: `4d763e97-b152-4e8c-b1ce-f2b00dcdcf99`
- StudioFlow rollback: `6ca551db-4a04-4232-b5e9-37fb4fd6b9c1`
- Nova Worker: `a536d326-6171-4bfa-86e8-7e7597ea1547`
- Nova rollback: `dd0c973f-2a42-4dc2-9dfb-96a78976e004`
