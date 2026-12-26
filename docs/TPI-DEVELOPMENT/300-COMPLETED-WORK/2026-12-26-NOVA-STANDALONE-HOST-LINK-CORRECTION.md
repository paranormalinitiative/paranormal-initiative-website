# Nova standalone-host link correction

Date: 2026-12-26

## Outcome

Help Center and Ask Nova now direct members to the standalone Nova Editorial
Workspace at `https://nova.paranormalinitiative.com/`.

The Help Center article now presents clickable links for Open Nova, Read Nova
Editorial Workspace Help, and Browse Apps & Studio Help.

The old main-site `/paper-editor.html` route remains a protected compatibility
alias for existing bookmarks and internal regression coverage. It is no longer
the normal Help Center or Ask Nova destination. This preserves existing access
without presenting the legacy route as the current product entry point.

## Verification

- Local Help Center separation regression passed.
- Local Firefox Nova Help regression passed.
- Full guarded preflight certified 39 gates.
- Live anonymous production smoke passed 10/10.
- Live production Firefox confirmed the Nova answer contains the standalone
  host link and contains no `/paper-editor.html` link.
- Live production Firefox confirmed the guide exposes all three clickable links
  and contains no `/paper-editor.html` link.

## Release

- Source commit: `b74dae23fa6e01b440941a24c0c7870774972ab2`
- Release ID: `rel-b74dae23fa6e-12784145922e`
- Website Worker: `ecea15ca-863a-4fdc-9312-4cb78beb3ba2`
- StudioFlow service Worker: `a32f89ce-45c7-4eac-bf32-0ba7d8cf03e7`
- Nova service Worker: `31b158d4-e2cf-4ac6-afda-536a81283a95`
- Rollback Worker: `4f0bf1fa-e34e-4d1a-abec-68b5d9c31d53`

The clickable guide follow-up was deployed as release
`rel-f811574396da-4e0f6ee6f9e4`, with website Worker
`a8f036da-aa9e-4eca-8359-5f6919c6fddb` and rollback Worker
`ecea15ca-863a-4fdc-9312-4cb78beb3ba2`.
