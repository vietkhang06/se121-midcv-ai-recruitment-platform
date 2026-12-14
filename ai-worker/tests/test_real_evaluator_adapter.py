"""Tests for the production-engine evaluator & metrics (VK-EVAL-01..05)."""
from app.evaluation.real_evaluator_adapter import (
    compare_ranking_baselines,
    compute_detailed_extraction_metrics,
    evaluate_from_backend_ranking,
    evaluate_multi_jd_ranking,
    poll_backend_ranking_until_ready,
)


def test_real_evaluator_adapter_follows_production_ranking_priority_and_metrics():
    backend_items = [
        {
            "candidateId": "c-pending",
            "applicationId": "a-1",
            "calculationStatus": "PENDING_VECTOR",
            "requiredSkillsMissing": 0,
            "overallScore": 99.0,
            "coreScore": 99.0,
            "githubScore": None,
        },
        {
            "candidateId": "c-missing-req",
            "applicationId": "a-2",
            "calculationStatus": "PGVECTOR_READY",
            "requiredSkillsMissing": 1,
            "overallScore": 92.0,
            "coreScore": 90.0,
            "githubScore": None,
        },
        {
            "candidateId": "c-ready-high",
            "applicationId": "a-3",
            "calculationStatus": "PGVECTOR_READY",
            "requiredSkillsMissing": 0,
            "overallScore": 88.0,
            "coreScore": 86.0,
            "githubScore": 95.0,
        },
        {
            "candidateId": "c-stale",
            "applicationId": "a-4",
            "calculationStatus": "STALE_POLICY",
            "requiredSkillsMissing": 0,
            "overallScore": 100.0,
            "coreScore": 100.0,
        },
    ]
    labels = {
        "c-pending": 1,
        "c-missing-req": 2,
        "c-ready-high": 3,
        "c-stale": 3,
    }
    report = evaluate_from_backend_ranking(backend_items, labels)
    assert report["engine"] == "PRODUCTION_BACKEND_MATCHING_ENGINE"
    assert report["evaluated_count"] == 3
    # PGVECTOR_READY & 0 missing first, then PGVECTOR_READY & 1 missing, then PENDING_VECTOR
    assert [c["candidate_id"] for c in report["per_case_outputs"]] == [
        "c-ready-high",
        "c-missing-req",
        "c-pending",
    ]
    assert report["p_at_3"]["ndcg"] == 1.0
    assert report["p_at_3"]["precision_at_k"] == 0.6667


def test_bounded_polling_and_timeout_behavior():
    calls = 0

    def always_pending():
        nonlocal calls
        calls += 1
        return [{"candidateId": "c1", "calculationStatus": "PENDING_VECTOR"}]

    items, ready, _ = poll_backend_ranking_until_ready(
        always_pending, ["c1"], max_polls=3, interval_seconds=0.0
    )
    assert calls == 3
    assert ready is False
    assert items[0]["calculationStatus"] == "PENDING_VECTOR"

    calls = 0

    def ready_on_second():
        nonlocal calls
        calls += 1
        status = "PGVECTOR_READY" if calls >= 2 else "PENDING_VECTOR"
        return [{"candidateId": "c1", "calculationStatus": status, "overallScore": 85.0, "coreScore": 85.0}]

    items2, ready2, _ = poll_backend_ranking_until_ready(
        ready_on_second, ["c1"], max_polls=4, interval_seconds=0.0
    )
    assert calls == 2
    assert ready2 is True
    assert items2[0]["calculationStatus"] == "PGVECTOR_READY"


def test_detailed_extraction_metrics_keeps_malformed_in_denominator():
    cases = [
        {
            "case_id": "ex-1",
            "industry": "Technology",
            "language": "en",
            "expected": {
                "skills": ["Java", "Spring Boot"],
                "required_preferred": ["REQUIRED:Java"],
                "experience_units": ["3 years"],
                "education": ["BSc CS"],
                "projects": ["Payment API"],
                "certifications": ["AWS SAA"],
                "evidence_grounding": ["Java"],
            },
            "predicted": {
                "skills": ["Java", "Spring Boot"],
                "required_preferred": ["REQUIRED:Java"],
                "experience_units": ["3 years"],
                "education": ["BSc CS"],
                "projects": ["Payment API"],
                "certifications": ["AWS SAA"],
                "evidence_grounding": ["Java"],
            },
        },
        {
            "case_id": "ex-2-malformed",
            "industry": "Finance",
            "language": "vi",
            "parse_failed": True,
            "expected": {
                "skills": ["CPA", "Excel"],
                "certifications": ["CPA"],
            },
            "predicted": None,
        },
    ]
    res = compute_detailed_extraction_metrics(cases)
    assert res["total_cases"] == 2
    assert res["malformed_cases"] == 1
    # 8 TP from ex-1, 3 FN from ex-2-malformed -> P=1.0, R=8/11=0.7273
    assert res["micro_average"]["tp"] == 8
    assert res["micro_average"]["fn"] == 3
    assert res["micro_average"]["precision"] == 1.0
    assert res["micro_average"]["recall"] == 0.7273
    assert res["per_industry"]["Finance"]["f1"] == 0.0
    assert res["per_language"]["en"]["f1"] == 1.0


def test_manual_ndcg_and_multi_jd_aggregation():
    # Manual check: predicted order c1 (rel=1), c2 (rel=3), c3 (rel=2)
    # DCG@3 = (2^1-1)/log2(2) + (2^3-1)/log2(3) + (2^2-1)/log2(4) = 1 + 7/1.5849625 + 3/2 = 6.9165
    # IDCG@3 (3,2,1) = 7/1 + 3/1.5849625 + 1/2 = 9.3928
    # NDCG@3 = 6.9165 / 9.3928 = 0.7364
    items = [
        {"candidateId": "c1", "calculationStatus": "PGVECTOR_READY", "requiredSkillsMissing": 0, "overallScore": 95, "coreScore": 95},
        {"candidateId": "c2", "calculationStatus": "PGVECTOR_READY", "requiredSkillsMissing": 0, "overallScore": 85, "coreScore": 85},
        {"candidateId": "c3", "calculationStatus": "PGVECTOR_READY", "requiredSkillsMissing": 0, "overallScore": 75, "coreScore": 75},
    ]
    labels = {"c1": 1, "c2": 3, "c3": 2}
    agg = evaluate_multi_jd_ranking([
        {"job_id": "jd-1", "industry": "IT", "ranking_items": items, "relevance_by_candidate_id": labels},
        {"job_id": "jd-2", "industry": "Marketing", "ranking_items": items, "relevance_by_candidate_id": {"c1": 3, "c2": 2, "c3": 1}},
    ])
    assert agg["per_jd"][0]["ndcg_at_3"] == 0.7364
    assert agg["per_jd"][1]["ndcg_at_3"] == 1.0
    assert agg["aggregate"]["jd_count"] == 2
    assert agg["aggregate"]["mean_ndcg_at_3"] == round((0.7364 + 1.0) / 2, 4)


def test_baseline_comparison_and_github_ablation():
    labels = {"c1": 3, "c2": 2, "c3": 1}
    exact = [
        {"candidateId": "c3", "calculationStatus": "PGVECTOR_READY", "requiredSkillsMissing": 0, "overallScore": 90, "coreScore": 90},
        {"candidateId": "c1", "calculationStatus": "PGVECTOR_READY", "requiredSkillsMissing": 0, "overallScore": 70, "coreScore": 70},
        {"candidateId": "c2", "calculationStatus": "PGVECTOR_READY", "requiredSkillsMissing": 0, "overallScore": 60, "coreScore": 60},
    ]
    structured = [
        {"candidateId": "c1", "calculationStatus": "PGVECTOR_READY", "requiredSkillsMissing": 0, "overallScore": 85, "coreScore": 85},
        {"candidateId": "c3", "calculationStatus": "PGVECTOR_READY", "requiredSkillsMissing": 0, "overallScore": 80, "coreScore": 80},
        {"candidateId": "c2", "calculationStatus": "PGVECTOR_READY", "requiredSkillsMissing": 0, "overallScore": 75, "coreScore": 75},
    ]
    hybrid = [
        {"candidateId": "c1", "calculationStatus": "PGVECTOR_READY", "requiredSkillsMissing": 0, "overallScore": 92, "coreScore": 88, "githubScore": 95},
        {"candidateId": "c2", "calculationStatus": "PGVECTOR_READY", "requiredSkillsMissing": 0, "overallScore": 86, "coreScore": 84, "githubScore": 90},
        {"candidateId": "c3", "calculationStatus": "PGVECTOR_READY", "requiredSkillsMissing": 0, "overallScore": 70, "coreScore": 70, "githubScore": 40},
    ]
    comp = compare_ranking_baselines(
        dataset_revision="fixture-v1",
        engine_revision="dbcf6f7",
        model_version="bge-m3:latest",
        policy_version=1,
        relevance_by_candidate_id=labels,
        exact_alias_items=exact,
        structured_only_items=structured,
        hybrid_semantic_items=hybrid,
        hybrid_without_github_items=structured,
    )
    assert comp["methods"]["hybrid_semantic_matching"]["ndcg_at_3"] == 1.0
    assert comp["methods"]["exact_alias_matching"]["ndcg_at_3"] < 1.0
    assert "hybrid_without_github_ablation" in comp["methods"]
