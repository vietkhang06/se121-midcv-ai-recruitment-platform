import json
from pathlib import Path

import pytest

from app.services.jd_parser import _snippet_supports_skill
from app.services.taxonomy_normalizer import TaxonomyNormalizer


CASES = json.loads(
    (Path(__file__).resolve().parents[2] / "test-fixtures" / "skill-matching-golden.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["id"])
def test_golden_evidence(case):
    matched = _snippet_supports_skill(case["target"], case["source"])
    print(f"SKILL_GOLDEN {case['id']} {str(case['expected']).lower()} {str(matched).lower()}")
    assert matched is case["expected"]


def test_taxonomy_separates_related_tools_and_keeps_typo_as_suggestion():
    normalizer = TaxonomyNormalizer()
    for left, right in (
        ("Java", "JavaScript"),
        ("Spring Framework", "Spring Boot"),
        ("React.js", "React Native"),
        ("PostgreSQL", "pgvector"),
        ("RESTful API", "API"),
    ):
        assert normalizer._normalize_single_skill(left).canonical_id != normalizer._normalize_single_skill(right).canonical_id
    typo = normalizer._normalize_single_skill("Kubernets")
    assert typo.match_type == "FUZZY"
    assert not _snippet_supports_skill("Kubernetes", "Kubernets")


def test_short_term_suggestions_respect_given_context():
    normalizer = TaxonomyNormalizer()
    assert normalizer._normalize_single_skill("Go", "Go to meetings").match_type == "UNKNOWN"
    assert normalizer._normalize_single_skill("Go", "Lập trình Go").canonical_id == "SKILL_PROG_GOLANG"


def test_rest_api_clause_does_not_create_an_extra_generic_api_requirement():
    from app.services.jd_parser import _mandatory_catalog_skills

    source = "Required skills: RESTful API, PostgreSQL and Kubernetes. Preferred skills: JavaScript."
    assert _mandatory_catalog_skills(source) == {"restful api", "postgresql", "kubernetes"}
    assert not _snippet_supports_skill("API", "Built a RESTful API.")
