# Events Feed and Featured Event Refresh

Date: 2026-12-22
Scope: Public Events directory and featured event panel
Status: Source repair complete; guarded release verification required

## Reported behavior

The Events page showed past Eventbrite listings and a hard-coded Paranormal
Research Symposium 2026 featured panel after the event had passed.

## Cause

The public events query returned approved rows without requiring a future
`start_date`, so legacy blank-date rows and past events were included. The
featured panel was static HTML and did not use the events feed at all.

## Repair

- The public events API now returns only rows with a valid future timestamp,
  ordered by the actual event time.
- The page defensively filters fallback data to upcoming dated events.
- The featured panel now selects an explicitly featured upcoming event, or the
  nearest upcoming event when no explicit featured row exists.
- Featured title, description, date, location, source, image, and links are
  populated from the same current event feed as the directory cards.

## Verification

- Events date regression: 12/12.
- Member interaction verification: 45/45.
- `git diff --check`: passed.
