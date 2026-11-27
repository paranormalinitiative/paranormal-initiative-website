# Community Feed Formatting and Site-Wide Compatibility Audit

Date: 2026-11-27

Status: **IMPLEMENTED — GUARDED RELEASE PENDING**

## Scope

This repair covers the shared Community Feed, member profile feeds, post editing,
and comments. It also records the current site-wide compatibility audit so the
word “legacy” is not treated as an active access gate for normal members or
contributors.

## Formatting repair

- Community post and comment text is stored as safe normalized plain text.
- Rich clipboard pastes from Word, web pages, and similar sources preserve block
  paragraphs, headings, lists, and line breaks when inserted into the composer.
- Feed cards and comments render paragraph spacing and intentional line breaks
  consistently while still escaping author text and linkifying only approved
  URL forms.
- Existing stored posts receive the improved rendering immediately. Their text
  is not rewritten or guessed at; content that was already pasted as one flat
  paragraph cannot be safely divided into new paragraphs without the author's
  source formatting.
- The same normalization is applied on create and edit for posts and comments,
  including line-ending, non-breaking-space, zero-width-character, tab, and
  excessive-blank-line cleanup.

## Compatibility audit result

The active normal-member and normal-contributor paths do not use a legacy state
as an access or publication blocker. The current Nova policy remains direct
contributor publishing with owner/administrator moderation after publication.
Older database rows, password hashes, route aliases, imported content, and
historical editorial records retain compatibility-only handling so access and
audit history are not damaged. Those internal identifiers must not be deleted
blindly, but they do not hold back current members or new contributors.

## Verification

- Community formatter checks passed.
- Existing Community Feed interaction checks passed **43/43**.
- Shared Files checks passed **7/7**.
- Full guarded preflight and live Firefox acceptance remain required before
  this Worker/API change is called deployed.
