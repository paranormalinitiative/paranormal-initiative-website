# Nova Help Editorial Workspace Navigation Repair

Date: 2026-12-26  
Status: DEPLOYED AND LIVE VERIFIED  
Release: `rel-7e57a51ded62-981d5a733822`  
Website source commit: `7e57a51ded620e0e670d92f87e6133a405dec101`  
Website Worker version: `de2704df-9d8d-4309-9cbf-a2d3dba8d7b3`

## Owner-visible issue

Nova TPI Help did not correctly answer how to open the Nova editor. It did not
use the product name “Nova Editorial Workspace,” identify the exact member
navigation path, or provide clickable links to the editor and related Help
Center guidance.

## Repair

Nova now answers the direct question with the exact path:

`Member Home → left navigation → Content Tools → Nova Editorial Workspace`

The response identifies the editor by its full name, explains that missing
Content Tools means the account is signed out or lacks contributor access, and
provides links to:

- `/paper-editor.html` — Open Nova Editorial Workspace.
- `/help-center-article.html?id=nova-editorial-workspace` — Nova Editorial Workspace Help.
- `/help-center-category.html?id=apps-studio` — Apps & Studio Help.

The public guide was updated and the related Member Home and member-navigation
guides now repeat the same route. Remote approved public source URLs in Nova
responses also render as clickable links. Cache versions were bumped for the
updated public Help data and Nova assistant script.

## Verification evidence

- Help Center separation and boundary regression: 36/36.
- Focused local Firefox Developer Edition acceptance: 7/7.
- Focused production Firefox Developer Edition acceptance: 7/7 using a
  disposable profile; the owner’s Firefox profile was not used.
- Full Tier 1 preflight: 39 gates passed.
- Anonymous production smoke: 10/10.
- Deployment result: `DEPLOYED_AND_VERIFIED`.
- Production Worker traffic: 100% on the new version.

No StudioFlow or Nova application source was changed. No production schema
migration, R2 deletion, Crossroads mutation, owner browser-storage change, or
owner-data operation was performed.

## Rollback

The release procedure recorded website rollback target
`1a9b3d13-2460-424b-b41f-907fd1494296`. Any rollback must use the guarded TPI
release workflow and owner-authorized production controls.
