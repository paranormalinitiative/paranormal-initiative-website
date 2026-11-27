# StudioFlow Connected YouTube and Facebook Live Destinations

Date: **2026-11-27**  
Status: **IMPLEMENTED IN SOURCE AND STAGED / PROVIDER SECRETS AND LIVE ACCEPTANCE REQUIRED**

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
   secure Cloudflare secret workflow.
2. Verify the OAuth redirect URIs in both provider consoles for the production
   TPI origin.
3. Connect one disposable/test Facebook Page and one YouTube channel through
   StudioFlow, create a test broadcast, verify ingest and stop behavior, then
   disconnect both accounts.
4. Complete the guarded TPI preflight, production deployment, and isolated
   Firefox acceptance after the provider configuration is present.

No provider login or live stream was simulated or claimed as verified by the
source/build checks above.
