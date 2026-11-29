# Durability priorities implementation

Date: 2026-11-29  
Status: **DEPLOYED AND LIVE VERIFIED**

This change implements the six durability priorities for the site-wide
application boundary. It preserves Studios, recordings, member permissions,
Groups, Nova, and owner data.

## Production verification

The guarded production release completed successfully after full
certification.

- Release: `rel-610acce1532b-6b8d1b7471fb`
- Worker version: `4ae3b0f0-b802-4e8c-b94c-80efc3efe70a`
- Source commit: `610acce1532bb6156e9b8bfb466e20d163b3f29e`
- Traffic: 100% on the new Worker
- Anonymous production smoke: 10/10
- Isolated Firefox Developer Edition production acceptance: 65/65
- Rollback version: `04f201cd-855f-46a2-b4ca-a82611d2c9c7`

The release workflow now carries the migration-ledger, build-isolation,
Administration Center, visual/responsive, Groups-policy, and Creator
Incentive-policy checks as durable release gates. No production data, D1
rows, R2 objects, Studios, recordings, Groups, permissions, or Nova documents
were changed by this release.

## 1. Production database durability

`npm run verify:production-d1-ledger` now performs a read-only production check
that every repository migration name is recorded in `d1_migrations`. The
release workflow runs this check in the full profile. It never applies schema
SQL. Schema changes remain explicit, reviewed operations with a protected
export and the maintained Wrangler migration command.

## 2. StudioFlow and Nova build isolation

The new `tpi-arch-003-build-isolation` gate verifies the approved StudioFlow
source commit, deterministic build comparison, maintained bridge preservation,
protected application byte hashing, and the immutable candidate deployment
path. Website-only changes remain under the application maintenance lock.

## 3. Administration Center acceptance

The new Firefox Developer Edition acceptance opens the authenticated local
Administration Center, visits every authorized navigation item, checks content
and active state, checks desktop/tablet/phone layout, blocks external requests,
and refuses unexpected server or page errors. It performs no mutations.

## 4. Site-wide visual and responsive audit

The new audit covers all 234 in-scope HTML documents at desktop, tablet, and
phone sizes in isolated local Firefox contexts. It checks response handling,
nonblank content, horizontal overflow, local image integrity, and page errors.
The existing six-theme visual-family audit remains the theme-specific review.

Local Firefox results: **1,340/1,340** structural checks passed across all 234
routes, with the responsive family checked at desktop/tablet/phone sizes.
The six-theme visual-family sweep passed **204/204** with zero overflow, blank
route, wrong-theme, broken-image, or page-error findings. External requests
were blocked before dispatch in both sweeps.

## 5. Groups policy

Groups remain owner-only exactly as deployed. The new policy gate asserts that
Team membership writes create only the owner row during claim approval, that
no product API promotes Team roles, and that Team membership cannot grant
StudioFlow, Nova, or member capabilities. No migration or role API was added.

## 6. Creator Incentive policy

Creator eligibility and participation tracking remain available. Payouts are
explicitly disabled until the owner approves the financial policy. The API now
reports the disabled state from shared constants, and the policy gate blocks
accidental amount, payment, payout, schedule, or revenue logic.

## Release boundary

The API response contract changed only by adding explicit fail-closed policy
fields. The change requires the normal full preflight and guarded production
deployment before it is considered live. No production data, D1 rows, R2
objects, Studios, recordings, Groups, permissions, or Nova documents were
changed by the implementation itself.
