# Community Feed Media Picker Repair

Date: 2026-12-25  
Status: DEPLOYED AND LIVE VERIFIED  
Release: `rel-3bc34dd660fe-fb036b20a83a`  
Website source commit: `3bc34dd660fef4fd3503ea90ba738d2f588725a6`  
Website Worker version: `888e2493-1b80-4e71-ae66-19b8133682c3`

## Owner-visible issue

In Member Home, clicking Photo, Video, or File did not reliably open a file
picker, so members could not attach media to a Community Feed post.

## Repair

The composer still uses one shared file input, but it is now visually hidden
with CSS while remaining present and usable in the document. The browser
`hidden` attribute was removed because browsers may refuse a programmatic
`.click()` on an input that is `display: none`. The existing controls continue
to set their specific accept filter before opening the picker, and the existing
preview, upload, post, and feed-rendering paths were preserved.

Changed application source:

- `member-home.html` — reliable shared media picker element.
- `scripts/verify/tpi-community-media-upload-browser.mjs` — isolated Firefox
  regression covering all three controls and image/file upload round trips.
- `scripts/verify/tpi-community-youtube-preview-browser.mjs` — stabilized an
  existing preview test against the Messenger overlay so the release gate can
  complete deterministically; no product behavior changed.

No StudioFlow source changed. No production schema migration, R2 deletion,
Crossroads mutation, owner browser-storage change, or owner-data operation was
performed.

## Verification evidence

- Focused local browser regression: passed.
- Focused production browser regression: passed 5/5 using an isolated Firefox
  Developer Edition profile and disposable synthetic member data.
  - browser selected image and file
  - composer rendered both previews
  - browser uploaded both attachments
  - feed rendered image and file
  - disposable post was created and removed
- Full Tier 1 production preflight: 39 gates passed.
- Anonymous production smoke: 10/10 passed.
- Deployment result: `DEPLOYED_AND_VERIFIED`.

The production acceptance did not use the owner's browser profile, Studio, or
existing posts. The focused test created and removed only its disposable post.

## Rollback

The release procedure recorded website rollback target
`237715be-5551-49ca-add2-289cb5b18219`. Any rollback must use the guarded TPI
release workflow and owner-authorized production controls.
