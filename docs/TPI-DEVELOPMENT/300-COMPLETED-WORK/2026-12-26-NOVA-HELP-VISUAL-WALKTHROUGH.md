# Nova Help Center visual walkthrough

Date: 2026-12-26

## Outcome

The public Help Center article `Use the Nova Editorial Workspace` now shows a
small, focused walkthrough with screenshots for:

1. Finding `Content Tools → Nova Editorial Workspace` in Member Home.
2. Recognizing the Nova Editorial Workspace after it opens.
3. Understanding the contributor-access gate when the current account is not
   authorized.

Each screenshot has an accessible alt description and a caption explaining
where to go, what happens next, or how to diagnose the common problem. The
article still contains the direct links and exact navigation path from the
previous help update. No StudioFlow, Nova application, authentication, or
navigation code was changed.

## Verification

- Local Firefox Developer Edition: all 3 walkthrough images loaded after the
  article was scrolled, including the lazy-loaded access-gate image.
- `TPI-HELP-CENTER-SEPARATION`: 37/37 passed.
- `TPI-NOVA-HELP-NAVIGATION-FIREFOX`: 7/7 passed.
- Website release preflight: certified candidate
  `rel-c7bc12f7edd5-c369331a09f8`.
- Live anonymous production smoke: 10/10 passed.
- Live production Firefox: article heading and all 3 images loaded at
  `https://paranormalinitiative.com/help-center-article.html?id=nova-editorial-workspace`.

## Release

- Source commit: `c7bc12f7edd507974451dce05f17db0fa7bcc8b2`
- Release ID: `rel-c7bc12f7edd5-c369331a09f8`
- Website Worker: `4f0bf1fa-e34e-4d1a-abec-68b5d9c31d53`
- StudioFlow service Worker: `31ec4f25-d4e0-44ca-a81a-9fe468fc2066`
- Nova service Worker: `53e0caa8-6877-4d4d-ac5d-12205252d071`
- Rollback Worker: `de2704df-9d8d-4309-9cbf-a2d3dba8d7b3`
