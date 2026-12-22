# Events Page Date Rendering Repair

Date: 2026-12-21
Scope: Site-wide Events page date loading and rendering
Status: Source repair complete; guarded release verification required

## Reported behavior

Event cards displayed `Invalid Date` and `NaN` even though the events API had
valid event timestamps.

## Cause

The page selected `date_display` before `start_date`. Eventbrite's display
label is intentionally relative text such as `Today at 8:45 AM MST`, which is
not a portable JavaScript `Date` input. The API's `start_date` was already a
valid ISO timestamp.

## Repair

- Use the canonical `start_date` timestamp before the human-readable label.
- Validate parsed dates before rendering month, day, or time values.
- Exclude invalid dates from the dated-event sort bucket instead of allowing
  them to render as `Invalid Date` or `NaN`.
- Request API and JSON event data with `no-store` so each page refresh reads
  the current event data rather than a browser-cached response.

## Verification

- Events date regression: 7/7.
- `git diff --check`: passed.
- Live API inspection confirmed affected events expose valid ISO `start_date`
  values alongside the non-parseable relative `date_display` labels.
