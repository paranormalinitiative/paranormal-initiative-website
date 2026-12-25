# StudioFlow Custom Layout Quick Edit

Date: 2026-12-25  
Status: DEPLOYED AND LIVE VERIFIED  
Release: `rel-f45bfe1b9959-0232f1aec562`  
Website source commit: `f45bfe1b9959a449b0a87a5c62be1fa59b834106`  
StudioFlow source commit: `bef20b199690915872b5bdb4e221f352dd3fa16c`  
StudioFlow Worker version: `f906ffc7-12e3-44e6-a05f-f9def01fa241`  
Website Worker version: `a5402c17-4b65-4e9f-b8e6-b916695ba14f`

## Owner-visible issue

After creating a custom layout, the tray showed the layout but did not provide
a quick way to reopen that same saved geometry. The creator had to use the
general Edit layout action and could not clearly edit the custom layout from
its own tray entry.

## Repair

Each saved custom layout now has a pencil button beside its tray preview. The
button selects that layout, applies its saved normalized slots to the active
Scene, and opens the existing full-frame editor with the stored geometry. The
creator can then click a camera, guest-grid, or media slot and drag or resize
it, followed by Save or Save as new.

The existing layout persistence path was preserved. The quick-edit action
clones slot objects before editing, so modifying a draft cannot mutate the
catalog before Save succeeds.

Changed files:

- `creator-studio/src/App.tsx` — custom-layout quick-edit action and saved
  geometry rehydration.
- `creator-studio/src/styles.css` — visible pencil affordance styling.
- `scripts/verify/tpi-studioflow-custom-layout-editor.mjs` — source contract
  for the quick-edit action.
- `scripts/verify/tpi-studioflow-091-video-setup.mjs` — Firefox interaction
  regression proving the saved layout reopens with its geometry.
- `studio/index.html`, `studio/assets/index-DOFs1FJy.js`, and
  `studio/assets/index-CC8R9HG6.css` — authoritative staged bundle.

## Verification evidence

- StudioFlow production build: passed.
- Official local Worker `http://127.0.0.1:8787/studio/`: Firefox quick-edit
  regression passed 41/41.
- Quick-edit checks included:
  - saved custom layout displays an Edit pencil
  - clicking it opens the editor
  - the saved camera geometry is restored
  - the editor still supports drag, resize, Save, and Save as new
- Full Tier 1 preflight: 40 certified gates passed.
- Anonymous production smoke: 10/10 passed.
- Live isolated Firefox Developer Edition acceptance: 67/67 passed.
- Deployment result: `DEPLOYED_AND_VERIFIED`.

The acceptance runs used disposable synthetic accounts and isolated Firefox
profiles. They did not open, modify, or clear the owner's Studio, profile, or
recordings.

## Rollback

The release procedure recorded website rollback target
`888e2493-1b80-4e71-ae66-19b8133682c3`. Any rollback must use the guarded TPI
release workflow and production controls.
