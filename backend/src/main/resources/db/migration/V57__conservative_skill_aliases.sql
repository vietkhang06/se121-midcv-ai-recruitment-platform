-- Reclassify erroneous seed aliases without changing historical application snapshots.
UPDATE taxonomy_aliases a
SET active = false
FROM taxonomy_skills s
WHERE a.skill_id = s.id AND a.source = 'SYSTEM'
  AND ((a.normalized_alias = 'springframework' AND s.normalized_name = 'springboot')
    OR (a.normalized_alias = 'pgvector' AND s.normalized_name = 'postgresql'));

INSERT INTO taxonomy_skills (canonical_name, normalized_name, category)
VALUES ('Spring Framework', 'springframework', 'BACKEND'),
       ('React Native', 'reactnative', 'FRONTEND'),
       ('Pgvector', 'pgvector', 'DATABASE'),
       ('RESTful API', 'restfulapi', 'BACKEND'),
       ('API', 'api', 'BACKEND'),
       ('Kubernetes', 'kubernetes', 'DEVOPS')
ON CONFLICT DO NOTHING;

INSERT INTO taxonomy_aliases (skill_id, alias, normalized_alias)
SELECT s.id, v.alias, v.normalized_alias
FROM (VALUES ('restfulapi', 'REST API', 'restapi'),
             ('restfulapi', 'REST APIs', 'restapis'),
             ('restfulapi', 'RESTful', 'restful'),
             ('restfulapi', 'RESTful APIs', 'restfulapis'),
             ('kubernetes', 'K8s', 'k8s'),
             ('api', 'Web API', 'webapi'),
             ('api', 'Web APIs', 'webapis'))
  AS v(canonical, alias, normalized_alias)
JOIN taxonomy_skills s ON s.normalized_name = v.canonical
WHERE NOT EXISTS (
  SELECT 1 FROM taxonomy_aliases a
  WHERE a.active AND a.normalized_alias = v.normalized_alias AND a.skill_id <> s.id
)
ON CONFLICT (alias) DO NOTHING;
