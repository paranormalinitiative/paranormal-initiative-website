# Public Help Center Feature Walkthroughs

Date: 2026-12-26

## Outcome

Added a public-facing `Public TPI feature walkthroughs` guide to the member
Help Center. It explains where to go, what to click, what happens next, and
what to do when a control is missing or fails.

The guide covers:

- Member Home and the public member navigation
- Profile and account settings
- Community Feed posts, comments, reactions, and media attachments
- Messenger, Friends, notifications, blocks, and reporting boundaries
- Photos, videos, Reels, ParaTube, Saved Items, Watch History, and Shared Files
- Events and live-video pages
- Education Center, Ghostology, Repository, Haunted Locations, Search, Teams,
  and Standards & Ethics
- StudioFlow Creator Studio scenes, layouts, media, Voice FX, recordings, and
  access boundaries
- Nova Editorial Workspace navigation, Documents, Slides, and editorial flow

Pages and Groups are explicitly described as not having a live public creation
workflow yet. The guide does not invent instructions for an unavailable
feature or expose protected Help Desk procedures.

## Implementation

- Added a reusable `walkthrough` Help Center content block with numbered steps
  and `Where`, `What happens`, and `If it does not work` guidance.
- Added the public walkthrough hub to the Getting started category and popular
  guides.
- Kept member Help Center content separate from the protected Internal Help
  Desk.

## Verification

- JavaScript syntax checks passed.
- `TPI-HELP-CENTER-SEPARATION`: 37/37 passed.
- `TPI-NOVA-HELP-NAVIGATION-FIREFOX`: 7/7 passed.
- Official local Worker rendered all 10 walkthrough sections and 26 steps.
