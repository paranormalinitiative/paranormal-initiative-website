# StudioFlow Complete Audit and Site-Wide Mic Volume Repair

Date: 2026-11-28  
Status: DEPLOYED AND VERIFIED

## Owner report

The Settings > Audio Mic volume slider was at zero, but the visible
StudioFlow microphone meter still moved. The same microphone had worked in the
official local Worker and in a prior recording. The request was to repair the
behavior everywhere, complete a StudioFlow audit, and establish protection
against unrelated site updates breaking StudioFlow.

## Root cause

StudioFlow intentionally kept a raw analyser level for device diagnostics and
applied `micVolume` to the program recording gain. The visible creator-facing
meters, however, consumed the raw level directly. A zero program volume could
therefore mute the recorded program mix while the setup and Settings meters
continued to display input activity. That was confusing but consistent with
the old code paths.

## Repair

Authoritative StudioFlow source commit:
`8bb409087da4aa7f103483685b1436f7f4e73a25`.

Website integration commit:
`eb894689a95083f267ab28a6e05d96074f025e9f`.

The shared media controller now exposes a program-level microphone value:

`programMicLevel = raw analyser level × Mic volume`

The following surfaces use that value consistently:

- creator Video Setup horizontal meter and speaking indicator;
- live Studio vertical host meter and speaking style;
- Settings > Audio inline meter and connection status; and
- program recording input behavior, which already used the same volume gain.

At zero volume, the UI reports **program muted** rather than implying that the
device is disconnected. Raw device diagnostics remain independent so a
creator can still troubleshoot a physical or virtual input. Guest microphones
and private Voice FX monitoring remain independent by design.

## Complete audit result

The full StudioFlow impact-aware release profile was run after the repair.
It passed 31 certified gates, including:

- authoritative source provenance and reproducible build verification;
- local Worker lifecycle and authenticated Firefox acceptance;
- normal microphone capture, granted-track alignment, persisted selection,
  stale-device fallback, and the new zero-volume Setup/Settings regressions;
- RØDE-first quiet/virtual-device routing, no-signal diagnosis, preference
  persistence, device refresh, and capture race ordering;
- Studio creation, ownership, switching, persistence, deletion, archive and
  permanent-deletion safety;
- production item and Teleprompter scene persistence;
- Notes workspace, visual, home-layout and true-mobile acceptance;
- protected application integrity, Cloudflare account/version/rollback
  checks, candidate sealing and Wrangler dry-run.

Focused results were normal microphone **21/21**, RØDE-first quiet microphone
**21/21**, local isolated Firefox **65/65**, anonymous production smoke
**10/10**, and live isolated Firefox **65/65**. No production schema
migration, R2 deletion, owner Studio mutation, or owner browser-storage access
was used.

## Build protection decision

StudioFlow does not need to be disconnected from the website release process.
The maintained process already treats it as a separately versioned artifact:

1. The authoritative source lives in `/Users/toddknipple/Documents/StudioFlow/web`.
2. The website staging script builds that exact source and verifies the
   generated JavaScript/CSS hashes and maintained bridge files.
3. The release candidate is immutable and its manifest records both website
   and StudioFlow source identity.
4. The protected-application integrity guard carries StudioFlow bytes forward
   unchanged on unrelated website releases.
5. A direct StudioFlow or shared-runtime change automatically reopens the
   StudioFlow build, browser, staging, and live acceptance gates.

Fully disconnecting the application would make it easier for source and live
bytes to drift. The artifact firewall is the safer isolation boundary and was
itself exercised by this release.

## Production evidence

- Release: `rel-866d7dceb6aa-baa4d7bef88a`
- Worker: `0994ee34-a351-4736-b0c5-e4db53ec4803` at 100% traffic
- Immediate rollback: `1d3b2dd6-02f6-4732-8fc0-d9abdf534df7`
- Integrated JavaScript: `index-m1zxhdyf.js`
- JavaScript SHA-256: `02f30ce44e0793fc68cae16222fb5117864b6a7adde2be7f73a1482393b3a30d`
- Integrated CSS: `index-CrQNatsz.css`
- CSS SHA-256: `5e6aa749235827d45104bb33289a948d5e4fbebf6caceaa3d6c7b12610bb3ca6`
- Certification manifest digest: `1967c9a49e3aa686a283f036a28d86b8003193a39d2bc4fde533476a7a12a53a`

The live release completed with `DEPLOYED_AND_VERIFIED`. Documentation was
updated after deployment; the documentation-only follow-up does not create a
no-op Worker release.

## Follow-up: production theme-color repair

The live screenshot exposed a second issue: the TPI theme bridge intentionally
overrides StudioFlow's `--blue` variable. The production Seance theme sets it
to `#d46a7e`, so the meter looked red/pink even though it was receiving audio.
The meter was using a theme accent for a semantic signal state.

The authoritative source fix uses a fixed green signal fill for `.meter`,
leaving theme colors available for navigation and decorative controls. The
meter behavior and color are now independent of the selected TPI theme.

- StudioFlow source commit: `2d48f07c64723031a056eea37ed6d611a957d076`
- Website commit: `866d7dceb6aa59cb7e419bb33a64cfb483a2e5f8`
- Release: `rel-866d7dceb6aa-baa4d7bef88a`
- Worker: `0994ee34-a351-4736-b0c5-e4db53ec4803`
- Rollback: `1d3b2dd6-02f6-4732-8fc0-d9abdf534df7`

Live smoke passed 10/10 and isolated Firefox acceptance passed 65/65.
