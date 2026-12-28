# StudioFlow RTMP Destinations and Green Room

**Status:** Current operating guide  
**Scope:** StudioFlow destinations, reusable RTMP setup, and backstage/Green Room use  
**Updated:** 2026-12-27

This is the canonical member-facing and development reference for the current
destination workflow. Older destination and OAuth documents remain historical
records; they should not be used as current setup instructions.

## The short version

StudioFlow uses a destination's stream server and stream key. Set up a
destination once, save the values, and reuse that destination for future
episodes. A stream key is a password: keep it private and reset it immediately
if it is exposed.

StudioFlow's Green Room remains the place where invited guests join before the
show. Guests can be checked before they are placed on stage. The host then
controls the program and starts the external live stream from StudioFlow.

## Add a destination

1. Open StudioFlow and choose **Add destination**.
2. Select the platform card.
3. Open that card's **Setup guide** link and create or locate the platform's
   live-stream setup.
4. Copy the platform's server URL and reusable stream key.
5. Return to StudioFlow, enter the values, and choose **Save destination**.
6. Give the saved destination a recognizable name, such as `TPI YouTube` or
   `TPI Rumble`.

The setup guide is shown on every destination card. After a destination is
saved, its card shows a green check mark and `Configured`, the platform name,
and a masked server URL. This confirms that the reusable RTMP destination is
ready; it does not mean that the destination is currently live. The stream key
is never displayed. StudioFlow does not require an OAuth account connection
for this workflow.

## Platform setup guides

| Destination | Setup guide | Current StudioFlow use |
| --- | --- | --- |
| YouTube | [YouTube live-stream setup](https://support.google.com/youtube/answer/2907883) | Use a reusable custom stream key. |
| Facebook | [Facebook live video help](https://www.facebook.com/help/1534561009906955) | Manual RTMP values are entered in StudioFlow. |
| Rumble | [Rumble Direct RTMP](https://rumble.support/en/help/how-to-use-rumble-studios-direct-rtmp-feature) | Reuse the Direct RTMP server and key when Rumble permits it. |
| LinkedIn | [LinkedIn help](https://www.linkedin.com/help/linkedin) | Follow the provider's current live-access requirements. |
| X | [X Live help](https://help.x.com/en/using-x/x-live) | Follow the provider's current live-access requirements. |
| Twitch | [Twitch broadcasting guidelines](https://help.twitch.tv/s/article/broadcasting-guidelines) | Use the stream credentials supplied by Twitch. |
| Instagram Live | [Instagram Live help](https://help.instagram.com/292478487812558) | Follow the provider's current live-access requirements. |
| Kick | [Kick help](https://help.kick.com/en/) | Use the stream credentials supplied by Kick. |
| Odysee | [Odysee stream destination](https://help.odysee.tv/category-livestreaming/streamingdestination/) | Save the Odysee server and key and reuse them for later shows. |
| Vimeo | [Vimeo help](https://help.vimeo.com/hc/en-us) | Follow the provider's current live-access requirements. |
| Other Platforms | [OBS custom streaming guide](https://obsproject.com/kb/streaming-with-obs-studio) | Enter any provider's RTMP server and key. |

If a provider requires an account review, subscription, live eligibility, or a
new key, that requirement belongs to the provider. StudioFlow cannot bypass it.

## Green Room and backstage workflow

1. Open the StudioFlow room and share the guest invitation link.
2. A guest joins the **Green Room/backstage** area and checks their camera and
   microphone.
3. The host confirms the guest is ready. The guest is not on the program stage
   until the host admits them.
4. Choose **Add to stage** when the guest should appear in the program.
5. Select the saved destination, then use **Go live** when the program is ready.
6. When the episode is finished, end the external stream and close the room.

Backstage recording is a separate room feature. It may be enabled for a room,
but it does not mean every recording or every destination automatically creates
a second public broadcast. A Library item labeled as a studio broadcast and a
local program recording can represent different capture records.

## What is and is not automatic

- StudioFlow can reuse saved RTMP values; members should not need to paste a
  new key for every episode when the provider supports reusable keys.
- The platform still controls whether a key remains valid and whether the
  account is allowed to go live.
- Green Room/backstage is part of the StudioFlow room workflow and must remain
  available independently of destination setup.
- A provider's live URL or replay URL is not inferred from an RTMP key. The
  future TPI live/replay surface must receive that public URL from the provider
  or from an explicit StudioFlow publish step.

## Troubleshooting

**The destination cannot be saved.** Confirm that the server begins with
`rtmp://` or `rtmps://`, that the stream key is not blank, and that the
destination has a name.

**The provider says the stream key is invalid.** Reopen that provider's live
setup, confirm the key is still active, and replace the saved destination if
the provider rotated it. Never post the key in chat or a screenshot.

**A guest cannot be seen on stage.** Confirm the guest joined the same room,
has granted camera/microphone permission, and has been admitted with **Add to
stage**. Backstage presence alone does not place a guest on the program.

**The stream works externally but is not visible on TPI.** The external
provider's live or replay URL must be supplied to TPI. RTMP delivery itself
does not provide a watch URL that TPI can safely discover.

## Verification boundary

This change preserves the existing Green Room/backstage implementation and
updates the destination UI to an RTMP-first setup flow. It does not claim that
every provider accepts RTMP, that provider accounts are configured, or that a
live/replay URL has been published into the TPI video page. Those require
provider-specific and live acceptance checks.
