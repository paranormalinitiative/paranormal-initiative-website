-- TPI-EDUCATION-002: make Ghostology 101 lesson cards self-describing.
-- Only the generic imported subtitles are replaced. Any subtitle already
-- customized in Nova is preserved.
UPDATE articles
SET subtitle = CASE id
  WHEN 'legacy-ghostology-101-lesson-01' THEN 'Explore the personal motivations, expectations, and questions that bring people into paranormal investigation.'
  WHEN 'legacy-ghostology-101-lesson-02' THEN 'Define ghost hunting, its history, and how it differs from entertainment-driven paranormal media.'
  WHEN 'legacy-ghostology-101-lesson-03' THEN 'Learn how paranormal investigation uses observation, documentation, and disciplined inquiry without promising proof.'
  WHEN 'legacy-ghostology-101-lesson-04' THEN 'Examine how experience, curiosity, belief, fear, grief, social media, and meaning shape interest in the paranormal.'
  WHEN 'legacy-ghostology-101-lesson-05' THEN 'Build a shared vocabulary for discussing evidence, experiences, claims, and investigation responsibly.'
  WHEN 'legacy-ghostology-101-lesson-06' THEN 'Trace ideas about hauntings from ancient beliefs and folklore through modern ghost hunting and psychical research.'
  WHEN 'legacy-ghostology-101-lesson-07' THEN 'Compare residual, intelligent, poltergeist, and other haunting claim categories while keeping classification separate from proof.'
  WHEN 'legacy-ghostology-101-lesson-08' THEN 'Learn how beginners choose a location, research its history, request permission, and prepare safely.'
  WHEN 'legacy-ghostology-101-lesson-09' THEN 'Use historical records, local legends, cemetery research, and oral history to understand a location before investigating.'
  WHEN 'legacy-ghostology-101-lesson-10' THEN 'Identify weather, airflow, temperature, building systems, and environmental conditions that can create unusual experiences.'
  WHEN 'legacy-ghostology-101-lesson-11' THEN 'Understand how perception, expectation, suggestion, pareidolia, memory, and emotion influence paranormal experiences.'
  WHEN 'legacy-ghostology-101-lesson-12' THEN 'Learn how spiritual, religious, and demonic-claim language shapes interpretation across cultures and belief systems.'
  WHEN 'legacy-ghostology-101-lesson-13' THEN 'Understand what common investigation tools measure, what they cannot measure, and how to avoid gadget-driven conclusions.'
  WHEN 'legacy-ghostology-101-lesson-14' THEN 'Practice separating observation from interpretation and keeping clear, useful investigation notes.'
  WHEN 'legacy-ghostology-101-lesson-15' THEN 'Learn why permission, client agreements, property respect, and preparation are essential to safe fieldwork.'
  WHEN 'legacy-ghostology-101-lesson-16' THEN 'Learn the fundamentals of audio, photo, and video review, including contamination, controls, and evidence limits.'
  WHEN 'legacy-ghostology-101-lesson-17' THEN 'Apply debunking, elimination, and natural-explanation methods before treating an observation as unexplained.'
  WHEN 'legacy-ghostology-101-lesson-18' THEN 'Explore ethical decision-making, professional conduct, client care, property respect, and responsible investigation.'
  WHEN 'legacy-ghostology-101-lesson-19' THEN 'Build objective investigation reports that distinguish facts, observations, interpretations, and supporting evidence.'
  WHEN 'legacy-ghostology-101-lesson-20' THEN 'Review the Ghostology 101 principles and identify responsible next steps for continued study and field practice.'
  WHEN 'legacy-investigation-development-ghostology-101-academy-introduction' THEN 'An introduction to ghost hunting and paranormal investigation through the Ghostology 101 course.'
END,
    updated_at = CURRENT_TIMESTAMP
WHERE status != 'deleted'
  AND subtitle IN ('The Paranormal Initiative Education Series', 'Investigation Development Series')
  AND id IN (
    'legacy-ghostology-101-lesson-01', 'legacy-ghostology-101-lesson-02',
    'legacy-ghostology-101-lesson-03', 'legacy-ghostology-101-lesson-04',
    'legacy-ghostology-101-lesson-05', 'legacy-ghostology-101-lesson-06',
    'legacy-ghostology-101-lesson-07', 'legacy-ghostology-101-lesson-08',
    'legacy-ghostology-101-lesson-09', 'legacy-ghostology-101-lesson-10',
    'legacy-ghostology-101-lesson-11', 'legacy-ghostology-101-lesson-12',
    'legacy-ghostology-101-lesson-13', 'legacy-ghostology-101-lesson-14',
    'legacy-ghostology-101-lesson-15', 'legacy-ghostology-101-lesson-16',
    'legacy-ghostology-101-lesson-17', 'legacy-ghostology-101-lesson-18',
    'legacy-ghostology-101-lesson-19', 'legacy-ghostology-101-lesson-20',
    'legacy-investigation-development-ghostology-101-academy-introduction'
  );
