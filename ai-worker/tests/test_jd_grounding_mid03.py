"""Unit, adversarial, and route tests for JD grounding, priority, and experience normalization (stubs, not live hosted LLM)."""
from fastapi.testclient import TestClient

from app.main import app
from app.schemas.jd import JDExtractRequest
from app.services.jd_parser import JDParser


class Stub:
    def __init__(self, output):
        self.output = output

    def generate_json(self, *_):
        return self.output


def _req(text, industry="Technology"):
    return JDExtractRequest(job_id="jd-1", title="Engineer", industry=industry, raw_description=text)


def test_missing_mandatory_skill_reports_partial_without_inventing_requirements():
    text = "Responsibilities: Build APIs. Required: 2 years of Java and PostgreSQL. Preferred: Docker."
    model = {"required_skills": [{"skill_name": "Java", "snippet": "2 years of Java"}],
             "preferred_skills": [{"skill_name": "Docker", "snippet": "Docker"}]}
    result = JDParser(Stub(model)).parse_job_description(_req(text))
    assert result.status == "PARTIAL"
    assert [skill.normalized_name for skill in result.required_skills] == ["Java"]
    assert [skill.normalized_name for skill in result.preferred_skills] == ["Docker"]

    model["required_skills"].append({"skill_name": "PostgreSQL", "snippet": "PostgreSQL"})
    result = JDParser(Stub(model)).parse_job_description(_req(text))
    assert result.status == "SUCCESS"
    assert [skill.normalized_name for skill in result.required_skills] == ["Java", "PostgreSQL"]


def test_missing_optional_skill_does_not_make_extraction_partial():
    text = "Required: Java. Preferred: PostgreSQL."
    model = {"required_skills": [{"skill_name": "Java", "snippet": "Java"}]}
    result = JDParser(Stub(model)).parse_job_description(_req(text))
    assert result.status == "SUCCESS"


def test_one_line_mixed_language_quote_keeps_skill_priority_local():
    text = "Backend Engineer. Required skills: Java and PostgreSQL. Ưu tiên: Docker."
    items = [{"skill_name": skill, "snippet": text} for skill in ("Java", "PostgreSQL", "Docker")]
    result = JDParser(Stub({"preferred_skills": items})).parse_job_description(_req(text))
    assert result.status == "SUCCESS"
    assert [item.normalized_name for item in result.required_skills] == ["Java", "PostgreSQL"]
    assert [item.normalized_name for item in result.preferred_skills] == ["Docker"]
    assert all(item.snippet in text for item in result.required_skills + result.preferred_skills)


def test_reject_hallucinated_qualifications_and_default_seniority():
    text = "Job posting: Maintain reporting dashboards."
    model_output = {"seniority": "Senior", "required_skills": [
        {"skill_name": "Kubernetes", "snippet": "Kubernetes", "section": "Requirements", "min_years_exp": 5}
    ], "education_requirement": "PhD in AI", "spoken_languages": ["Japanese"]}
    result = JDParser(Stub(model_output)).parse_job_description(_req(text))
    assert result.required_skills == []
    assert result.seniority == "UNSPECIFIED"
    assert result.education_requirement is None
    assert result.spoken_languages == []


def test_reject_unsupported_skill_with_real_quote_kubernetes_with_java_quote():
    """Finding A: A real source quote for Java must NOT support hallucinated Kubernetes, and Java must not match JavaScript."""
    text_k8s = "Requirements:\n- 3 years of Java development\n"
    out_k8s = {
        "required_skills": [
            {"skill_name": "Kubernetes", "snippet": "3 years of Java development", "section": "Requirements:", "min_years_exp": 3},
        ]
    }
    assert JDParser(Stub(out_k8s)).parse_job_description(_req(text_k8s)).required_skills == []

    text_boundary = "Requirements:\n- JavaScript frontend\n- C++ systems\n"
    out_boundary = {
        "required_skills": [
            {"skill_name": "Java", "snippet": "JavaScript frontend"},
            {"skill_name": "C", "snippet": "C++ systems"},
        ]
    }
    assert JDParser(Stub(out_boundary)).parse_job_description(_req(text_boundary)).required_skills == []


def test_aliases_word_boundaries_vietnamese_and_non_it_skills():
    text = (
        "Yêu cầu:\n"
        "- Thành thạo K8s và Postgres\n"
        "- Sử dụng Excel nâng cao và Kế toán tổng hợp\n"
        "- Kỹ năng Giao tiếp tốt\n"
    )
    model_output = {
        "required_skills": [
            {"skill_name": "Kubernetes", "snippet": "Thành thạo K8s và Postgres", "min_years_exp": 0},
            {"skill_name": "PostgreSQL", "snippet": "Thành thạo K8s và Postgres", "min_years_exp": 0},
            {"skill_name": "Excel", "snippet": "Sử dụng Excel nâng cao", "min_years_exp": 0},
            {"skill_name": "Kế toán tổng hợp", "snippet": "Kế toán tổng hợp", "min_years_exp": 0},
            {"skill_name": "Giao tiếp", "snippet": "Kỹ năng Giao tiếp tốt", "min_years_exp": 0},
        ]
    }
    result = JDParser(Stub(model_output)).parse_job_description(_req(text, industry="Finance"))
    assert [s.normalized_name for s in result.required_skills] == [
        "Kubernetes",
        "PostgreSQL",
        "Excel",
        "Kế Toán Tổng Hợp",
        "Giao Tiếp",
    ]


def test_exact_quotes_and_years_not_in_quote_are_not_invented():
    text = "Requirements:\n- 3 years of Java development\nPreferred:\n- Docker\n"
    model_output = {"seniority": None, "required_skills": [
        {"skill_name": "Java", "snippet": "3 years of Java development", "section": "Requirements:", "min_years_exp": 3}
    ], "preferred_skills": [
        {"skill_name": "Docker", "snippet": "Docker", "section": "Preferred:", "min_years_exp": 5}
    ]}
    result = JDParser(Stub(model_output)).parse_job_description(_req(text))
    assert result.required_skills[0].snippet == "3 years of Java development"
    assert result.required_skills[0].min_years_exp == 3
    assert result.preferred_skills[0].min_years_exp == 0


def test_missing_model_quote_can_recover_only_exact_source_skill():
    model_output = {"required_skills": [{"skill_name": "Java"}]}
    result = JDParser(Stub(model_output)).parse_job_description(_req("Java is required."))
    assert result.required_skills[0].snippet == "Java"
    assert result.required_skills[0].snippet in "Java is required."


def test_required_preferred_headings_negation_and_ambiguity_en_vi_non_it():
    """Finding B: Validate priority using source headings, negation, ambiguity, EN/VI and non-IT."""
    text = (
        "Requirements:\n"
        "- Java\n"
        "- Familiarity with Redis is helpful\n"
        "- Kubernetes is not required\n"
        "Ưu tiên:\n"
        "- Docker\n"
        "- Giao tiếp tiếng Anh\n"
        "- Không yêu cầu SAP\n"
    )
    # Model intentionally misclassifies Preferred/Ambiguous/Negated items inside required_skills.
    model_output = {
        "required_skills": [
            {"skill_name": "Java", "snippet": "Java"},
            {"skill_name": "Docker", "snippet": "Docker"},
            {"skill_name": "Redis", "snippet": "Familiarity with Redis is helpful"},
            {"skill_name": "Kubernetes", "snippet": "Kubernetes is not required"},
            {"skill_name": "Giao tiếp tiếng Anh", "snippet": "Giao tiếp tiếng Anh"},
            {"skill_name": "SAP", "snippet": "Không yêu cầu SAP"},
        ]
    }
    result = JDParser(Stub(model_output)).parse_job_description(_req(text))
    assert [s.skill_name for s in result.required_skills] == ["Java"]
    assert [s.skill_name for s in result.preferred_skills] == ["Docker", "Redis", "Giao tiếp tiếng Anh"]


def test_experience_unit_normalization_preserves_partial_years_and_contract():
    """Finding C: Preserve partial-year precision while maintaining integer min_years_exp compatibility."""
    text = (
        "Requirements:\n"
        "- 6 tháng kinh nghiệm Java\n"
        "- 18 months Python\n"
        "- 2 năm Docker\n"
        "- SQL\n"
    )
    model_output = {
        "required_skills": [
            {"skill_name": "Java", "snippet": "6 tháng kinh nghiệm Java", "section": "Requirements:", "min_years_exp": 6},
            {"skill_name": "Python", "snippet": "18 months Python", "section": "Requirements:", "min_years_exp": 18},
            {"skill_name": "Docker", "snippet": "2 năm Docker", "section": "Requirements:", "min_years_exp": 2},
            {"skill_name": "SQL", "snippet": "SQL", "section": "Requirements:", "min_years_exp": 4},
        ]
    }
    result = JDParser(Stub(model_output)).parse_job_description(_req(text))
    by_skill = {item.skill_name: item for item in result.required_skills}

    assert by_skill["Java"].min_years_exp == 0
    assert by_skill["Java"].min_months_exp == 6
    assert by_skill["Java"].experience_years_decimal == 0.5
    assert by_skill["Java"].experience_unit_raw == "MONTHS"

    assert by_skill["Python"].min_years_exp == 1
    assert by_skill["Python"].min_months_exp == 18
    assert by_skill["Python"].experience_years_decimal == 1.5
    assert by_skill["Python"].experience_unit_raw == "MONTHS"

    assert by_skill["Docker"].min_years_exp == 2
    assert by_skill["Docker"].min_months_exp == 24
    assert by_skill["Docker"].experience_years_decimal == 2.0
    assert by_skill["Docker"].experience_unit_raw == "YEARS"

    assert by_skill["SQL"].min_years_exp == 0
    assert by_skill["SQL"].min_months_exp is None
    assert by_skill["SQL"].experience_years_decimal is None
    assert by_skill["SQL"].experience_unit_raw is None


def test_worker_jd_extract_route_enforces_grounding_and_priority(monkeypatch):
    """Test actual FastAPI route /internal/ai/extract-jd with stubbed LLM."""
    from app.api import endpoints

    stub_output = {
        "required_skills": [
            {"skill_name": "Kubernetes", "snippet": "3 years of Java"},
            {"skill_name": "Java", "snippet": "3 years of Java"},
            {"skill_name": "Docker", "snippet": "Docker"},
        ]
    }
    monkeypatch.setattr(endpoints, "jd_parser", JDParser(Stub(stub_output)))
    client = TestClient(app)
    resp = client.post(
        "/internal/ai/extract-jd",
        json={
            "job_id": "route-jd-1",
            "title": "Backend Engineer",
            "industry": "Technology",
            "raw_description": "Required:\n- 3 years of Java\nPreferred:\n- Docker\n",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert [s["skill_name"] for s in body["required_skills"]] == ["Java"]
    assert body["required_skills"][0]["min_years_exp"] == 3
    assert [s["skill_name"] for s in body["preferred_skills"]] == ["Docker"]
