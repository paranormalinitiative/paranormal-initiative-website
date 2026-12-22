# StudioFlow Core Controls Repair

Date: **2026-12-22**
Status: **DEPLOYED / LIVE VERIFIED**

## Finding

The StudioFlow interface exposed destination, Voice FX, and Visual Effects
controls whose production behavior was incomplete. Visual Effects were
placeholder controls with no shared state or compositor output. Voice FX could
report ready before its AudioWorklet had signaled readiness and did not verify
that its processed track was live. Add Destination could leave the user behind
an unavailable provider OAuth path instead of exposing the supported manual
RTMP destination form.

Facebook and YouTube automatic account connection also require real provider
configuration. The production Worker currently has no Meta or Google OAuth
client credentials, OAuth encryption key, or approved hosted RTMP relay. The
repair does not invent or bypass those external requirements.

## Repair

The authoritative StudioFlow source now:

- persists functional Visual Effects settings and applies them to the camera
  preview and program compositor;
- provides controlled background, filter, tone, and enhancement controls with
  honest labels for the supported effects;
- waits for the Voice FX worklet readiness signal and requires a live processed
  audio track before reporting output readiness;
- falls back to the manual destination form when provider OAuth is not
  configured, while retaining the automatic provider connection path when
  credentials are configured.

Authoritative StudioFlow source commit:
`2b0a8d1b4b2889de44367f103a8fa52f66cd2483`.

## Verification before release

- `npm run check:destinations` — passed.
- `npm run check:voice-fx` — passed.
- `npm run check:visual-effects` — passed.
- Authoritative source `npm run build` — passed.
- Provenance staging — passed; two clean builds matched exactly.
- StudioFlow JavaScript: `index-BzudA0S5.js`, SHA-256
  `016600e70c13738f0f1fd36596a7184e429bece02fccfb2ee72963de9661684b`.
- StudioFlow CSS: `index-Dgk1L5oe.css`, SHA-256
  `ed303949f49ffe6ac15c2d3287d35727986a2ceb5ec54f8b0e09e2159464b802`.

The guarded production release and live Firefox acceptance are recorded here
below. Until provider credentials and an approved hosted relay are configured,
automatic Facebook/YouTube account connection and hosted external livestream
delivery remain explicitly configuration-required.

## Production release

| Item | Verified value |
| --- | --- |
| Release | `rel-d42620a877b7-ee9fd0022286` |
| Website commit | `d42620a877b71c407725fa4714dc1f506eec9c63` |
| StudioFlow source commit | `2b0a8d1b4b2889de44367f103a8fa52f66cd2483` |
| Front-door Worker | `a1d35317-3af4-4dda-a021-b12ea4bdc6e3` |
| StudioFlow service Worker | `462db2d9-dbfb-4756-b959-84972baa54e3` |
| Nova service Worker | `9f644c3c-f11b-4172-90a0-8ca0fa3431be` |
| Rollback target | `1a9ad066-306f-466d-9184-ada3adacde24` |

## Live verification

- Anonymous production smoke — **10/10 passed**.
- Isolated production Firefox Developer Edition acceptance — **67/67 passed**.
- Authenticated production `/studio/` served the expected
  `index-BzudA0S5.js` bundle at HTTP 200.
- Live JavaScript SHA-256 matched the certified hash:
  `016600e70c13738f0f1fd36596a7184e429bece02fccfb2ee72963de9661684b`.
- Production traffic confirmation — new Worker at **100%**.

No provider credentials, OAuth secrets, external relay credentials, owner
recordings, or Crossroads data were changed by this release.
