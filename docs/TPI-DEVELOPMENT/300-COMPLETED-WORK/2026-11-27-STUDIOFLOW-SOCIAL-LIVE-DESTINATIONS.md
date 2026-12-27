# StudioFlow Connected YouTube and Facebook Live Destinations

> Current destination and Green Room instructions are maintained in [`TPI-STUDIOFLOW-RTMP-AND-GREEN-ROOM-GUIDE.md`](../TPI-STUDIOFLOW-RTMP-AND-GREEN-ROOM-GUIDE.md). This file remains historical evidence; the current member workflow is RTMP-first.

Date: **2026-11-27**  
Status: **DEPLOYED / PROVIDER CONFIGURATION AND PROVIDER-SIDE ACCEPTANCE REQUIRED**

## Owner request

StudioFlow destination settings should let an authorized creator connect
YouTube or Facebook Live by signing in, instead of requiring a manually copied
RTMP server and stream key every time.

## Implemented

- Added connected-account destination controls to the authoritative StudioFlow
  source at `/Users/toddknipple/Documents/StudioFlow/web`.
- YouTube and Facebook destinations now offer account connection while keeping
  manual RTMP/RTMPS as a fallback.
- StudioFlow uses the existing TPI OAuth boundary and connected-destination
  table. OAuth state remains single-use, time-limited, and return-path allow
  listed for `/studio/#destinations`.
- Provider access and refresh tokens remain encrypted on the Worker. They are
  not written to StudioFlow local storage or returned to the browser.
- At Go Live, the Worker creates a fresh provider live broadcast, receives the
  provider ingest address and key, and StudioFlow sends those ephemeral ingest
  details through the existing RTMP fan-out bridge.
- YouTube access tokens refresh server-side when needed.
- Existing manual destinations, Rumble/Odysee/Custom RTMP support, recordings,
  Nova Edit, and StudioFlow navigation remain unchanged.
- Added source and Worker regression checks for provider-managed destinations,
  OAuth access, server-side ingest creation, and provider lifecycle contracts.
- Deployed the certified implementation to production in release
  `rel-77bac51d83af-d3e220c2c5ae` (Worker version
  `a86b3eb1-a949-429f-accc-5120cc22b5da`).
- Live anonymous smoke and isolated Firefox acceptance passed after deployment;
  these verify the application and access boundary, not a real provider stream.

## Provider boundaries

- YouTube requires a Google Cloud OAuth web client with the YouTube Data API
  and Live Streaming API access enabled. The authorized channel must be
  eligible for live streaming.
- Facebook uses Facebook Page Live creation. The connected Facebook account
  must have a usable Page and the necessary Meta permissions/review status.
  Profile/Page eligibility rules remain provider-controlled.
- The existing hosted RTMP relay still must be configured and approved before
  production Go Live can be called complete. A connected account alone does
  not prove end-to-end live delivery.

## Verification completed

- StudioFlow `npm run build` — PASS.
- StudioFlow `npm run check:destinations` — PASS.
- TPI `npm run verify:social-destinations` — PASS, 16 checks.
- Worker JavaScript syntax checks — PASS.
- Authoritative StudioFlow staging — PASS; two reproducible builds matched the
  maintained baseline and preserved all StudioFlow bridge files.

## Remaining controlled acceptance

1. Configure `META_APP_ID`, `META_APP_SECRET`, `YOUTUBE_CLIENT_ID`,
   `YOUTUBE_CLIENT_SECRET`, and `SOCIAL_OAUTH_ENCRYPTION_KEY` through the
   secure Cloudflare secret workflow. As of this record, production contains
   none of these provider secrets, so the automatic connection controls remain
   unavailable until this step is completed.
2. Register these production callback URLs in both provider consoles:
   `https://paranormalinitiative.com/api/social/oauth/facebook/callback` and
   `https://paranormalinitiative.com/api/social/oauth/youtube/callback`.
3. Connect one disposable/test Facebook Page and one YouTube channel through
   StudioFlow, create a test broadcast, verify ingest and stop behavior, then
   disconnect both accounts.
4. After provider configuration is present, perform the provider-specific
   acceptance once: connect, create a disposable test broadcast, verify ingest
   and provider stop behavior, then disconnect. The guarded application release
   itself is already complete.

No provider login or live stream was simulated or claimed as verified by the
source/build checks above.
