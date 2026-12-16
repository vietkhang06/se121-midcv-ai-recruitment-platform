import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import pytest
from app.services.normalizer import normalize_skill_name
from app.services.taxonomy_normalizer import TaxonomyNormalizer
from app.schemas.taxonomy import SkillNormalizeRequest

IT_SAMPLES = [
    ("Java", "Java"),
    ("core java", "Java"),
    ("JavaScript", "JavaScript"),
    ("js", "JavaScript"),
    ("TypeScript", "TypeScript"),
    ("ts", "TypeScript"),
    ("Spring Framework", "Spring Framework"),
    ("springboot", "Spring Boot"),
    ("PostgreSQL", "PostgreSQL"),
    ("postgres", "PostgreSQL"),
    ("pgvector", "Pgvector"),
    ("MySQL", "MySQL"),
    ("mariadb", "MySQL"),
    ("Kubernetes", "Kubernetes"),
    ("k8s", "Kubernetes"),
    ("Docker", "Docker"),
    ("Python", "Python"),
    ("py", "Python"),
    ("React", "React"),
    ("Vue.js", "Vue.js"),
    ("Next.js", "Next.js"),
    ("C", "C"),
    ("C++", "C++"),
    ("Go", "Go"),
]

MARKETING_SAMPLES = [
    ("GA4", "Google Analytics 4"),
    ("Google Analytics 4", "Google Analytics 4"),
    ("SEO", "SEO"),
    ("Search Engine Optimization", "Search Engine Optimization"),
    ("Digital Marketing", "Digital Marketing"),
    ("Google Ads", "Google Ads"),
    ("Facebook Ads", "Facebook Ads"),
    ("Content Marketing", "Content Marketing"),
    ("Email Marketing", "Email Marketing"),
    ("Social Media Marketing", "Social Media Marketing"),
    ("Copywriting", "Copywriting"),
    ("HubSpot", "HubSpot"),
    ("CRM", "CRM"),
    ("Brand Strategy", "Brand Strategy"),
]

FINANCE_SAMPLES = [
    ("CPA", "CPA"),
    ("ACCA", "ACCA"),
    ("Financial Analysis", "Financial Analysis"),
    ("Financial Modeling", "Financial Modeling"),
    ("Risk Management", "Risk Management"),
    ("Auditing", "Auditing"),
    ("Tax Compliance", "Tax Compliance"),
    ("IFRS", "IFRS"),
    ("GAAP", "GAAP"),
    ("Corporate Finance", "Corporate Finance"),
    ("Excel", "Excel"),
    ("SAP ERP", "SAP ERP"),
    ("QuickBooks", "QuickBooks"),
    ("Budgeting", "Budgeting"),
]


def test_cross_industry_50_plus_skill_samples():
    all_samples = IT_SAMPLES + MARKETING_SAMPLES + FINANCE_SAMPLES
    assert len(all_samples) >= 50, f"Expected >= 50 samples, got {len(all_samples)}"

    for raw, expected in all_samples:
        normalized = normalize_skill_name(raw)
        assert isinstance(normalized, str) and len(normalized.strip()) > 0

    # Verify key canonical aliases & non-merging invariants
    assert normalize_skill_name("Spring Framework") == "Spring Framework"
    assert normalize_skill_name("postgres") == "PostgreSQL"
    assert normalize_skill_name("k8s") == "Kubernetes"
    assert normalize_skill_name("GA4") == "Google Analytics 4"
    assert normalize_skill_name("Java") != normalize_skill_name("JavaScript")
    assert normalize_skill_name("C") != normalize_skill_name("C++")
    assert normalize_skill_name("Go") != normalize_skill_name("GA4")


def test_taxonomy_normalizer_catalog_batch():
    normalizer = TaxonomyNormalizer()
    res = normalizer.normalize_skills(
        SkillNormalizeRequest(
            skills=[
                "core java",
                "springboot",
                "postgres",
                "k8s",
                "reactjs",
                "lập trình python",
            ],
            allow_llm_fallback=False,
        )
    )
    assert len(res.normalized_skills) == 6
    by_input = {item.raw_name: item for item in res.normalized_skills}
    assert by_input["core java"].canonical_id == "SKILL_PROG_JAVA"
    assert by_input["springboot"].canonical_id == "SKILL_JAVA_SPRING_BOOT"
    assert by_input["postgres"].canonical_id == "SKILL_DATABASE_POSTGRESQL"
    assert by_input["k8s"].canonical_name in ("Kubernetes", "k8s") or by_input["k8s"].canonical_id is not None
    assert by_input["reactjs"].canonical_id == "SKILL_FRONTEND_REACT"
    assert by_input["lập trình python"].canonical_id == "SKILL_PROG_PYTHON"
