# Community Link Preview Image Fallback

Date: 2026-12-21
Scope: Site-wide Community Feed external-link previews
Status: Source repair complete; guarded release verification required

## Reported behavior

Bill Heiland's ShadowNode Labs link produced a preview card with a large empty
media panel. The linked page returned title and description metadata but did
not publish `og:image` or `twitter:image`.

## Cause

The bounded link crawler only accepted Open Graph and Twitter image metadata.
ShadowNode Labs publishes a usable logo through `rel="icon"` and
`apple-touch-icon`, so the crawler had an image available but did not inspect
those standard page declarations.

## Repair

The preview parser now chooses images in this order:

1. `og:image` or `twitter:image`;
2. `image_src`, Apple touch icon, or favicon link declarations;
3. a meaningful page `<img>` source, preferring logo/brand/hero/cover/banner
   and other preview-oriented names while ignoring tiny tracking images.

The existing URL validation, redirect limits, bounded response size, timeout,
and direct external-image boundary remain unchanged. TPI does not proxy or
download arbitrary external media.

## Verification

- Link-preview regression: 20/20.
- Member interaction contracts: 45/45.
- `git diff --check`: passed.
- The repaired crawler resolved Bill's URL to
  `https://shadownodelabs.com/images/logo-128.png` in a read-only check.
