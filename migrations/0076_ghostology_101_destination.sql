-- TPI-EDUCATION-001: place Ghostology 101 content on its own Education Center shelf.
-- This is a reversible classification update only. Article bodies, links,
-- ownership, publication state, and Nova/editorial history remain unchanged.
UPDATE articles
SET destination = 'ghostology-101.html',
    updated_at = CURRENT_TIMESTAMP
WHERE status != 'deleted'
  AND (
    id LIKE 'legacy-ghostology-101%'
    OR id = 'legacy-investigation-development-ghostology-101-academy-introduction'
    OR source LIKE 'ghostology-101%'
    OR source = 'investigation-development-ghostology-101-academy-introduction.html'
  );
