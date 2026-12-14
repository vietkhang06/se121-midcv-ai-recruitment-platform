"""Real production-engine evaluator & metric suite (VK-EVAL-01..05).

Consumes authoritative Backend ranking / MatchResult payloads produced by
MatchingEngineService + CandidateRankingService instead of the legacy 60/40 simulation.
"""
from __future__ import annotations

import json
import math
import time
import urllib.request
from dataclasses import dataclass
from typing import Any, Callable, Dict, Iterable, List, Optional, Sequence, Tuple


# Frozen ranking evaluation policy (VK-EVAL-04)
RELEVANCE_THRESHOLD = 2  # binary relevance >= 2 on 0..3 graded scale
MISSING_RESULT_POLICY = "KEEP_IN_POOL_PENALIZED_LAST"
TIE_BREAKING_POLICY = "(pgvector_priority, required_skills_missing, -overall_score, -core_score, candidate_id)"


@dataclass(frozen=True)
class RankedCandidateRecord:
    candidate_id: str
    application_id: Optional[str]
    overall_score: float
    core_score: float
    github_score: Optional[float]
    required_skills_missing: int
    status: str
    ground_truth_relevance: int
    case_id: Optional[str] = None
    cv_snapshot_id: Optional[str] = None
    jd_snapshot_id: Optional[str] = None
    engine_version: Optional[str] = None
    model_version: Optional[str] = None
    policy_version: Optional[int] = None
    evidence: Optional[List[Dict[str, Any]]] = None
    error_status: Optional[str] = None
    processing_time_ms: Optional[float] = None


def ranking_sort_key(record: RankedCandidateRecord) -> tuple:
    """Mirror MatchResultRepository.findRankedPage / CandidateRankingService order exactly."""
    pgvector_priority = 0 if record.status == "PGVECTOR_READY" else 1
    return (
        pgvector_priority,
        record.required_skills_missing,
        -record.overall_score,
        -record.core_score,
        record.candidate_id,
    )


def sort_by_production_engine_order(records: List[RankedCandidateRecord]) -> List[RankedCandidateRecord]:
    return sorted(records, key=ranking_sort_key)


def compute_dcg(relevances: List[int], k: int) -> float:
    dcg = 0.0
    for i in range(min(k, len(relevances))):
        rel = relevances[i]
        dcg += ((2.0 ** rel) - 1.0) / math.log2(i + 2)
    return dcg


def compute_ranking_metrics(
    records: List[RankedCandidateRecord],
    k: int,
    relevance_threshold: int = RELEVANCE_THRESHOLD,
) -> Dict[str, Any]:
    if k <= 0:
        raise ValueError("k must be positive")
    ordered = sort_by_production_engine_order(records)
    pred_rel = [r.ground_truth_relevance for r in ordered]
    ideal_rel = sorted((r.ground_truth_relevance for r in records), reverse=True)

    dcg_k = compute_dcg(pred_rel, k)
    idcg_k = compute_dcg(ideal_rel, k)
    ndcg = (dcg_k / idcg_k) if idcg_k > 0 else 1.0
    relevant_in_top_k = sum(1 for rel in pred_rel[:k] if rel >= relevance_threshold)
    precision_at_k = relevant_in_top_k / k

    return {
        "k": k,
        "dcg": round(dcg_k, 4),
        "idcg": round(idcg_k, 4),
        "ndcg": round(ndcg, 4),
        "precision_at_k": round(precision_at_k, 4),
        "ranked_candidate_ids": [r.candidate_id for r in ordered],
    }


def adapt_backend_ranking_payload(
    ranking_items: List[Dict[str, Any]],
    relevance_by_candidate_id: Dict[str, int],
    *,
    include_missing_or_pending: bool = False,
) -> List[RankedCandidateRecord]:
    """Convert Backend CandidateRankingResponse items + canonical relevance labels into records."""
    records: List[RankedCandidateRecord] = []
    seen_candidates: set[str] = set()
    for item in ranking_items:
        cand_id = str(item.get("candidateId") or item.get("candidate_id") or "")
        if not cand_id or cand_id not in relevance_by_candidate_id:
            continue
        status = str(item.get("calculationStatus") or item.get("status") or "")
        if not include_missing_or_pending and status in ("STALE_POLICY", "INSUFFICIENT_DATA"):
            continue
        overall = item.get("overallScore")
        core = item.get("coreScore")
        if overall is None or core is None:
            if not include_missing_or_pending:
                continue
            overall = 0.0
            core = 0.0
        seen_candidates.add(cand_id)
        github = item.get("githubScore")
        req_missing = item.get("requiredSkillsMissing")
        records.append(
            RankedCandidateRecord(
                candidate_id=cand_id,
                application_id=str(item.get("applicationId")) if item.get("applicationId") else None,
                overall_score=float(overall),
                core_score=float(core),
                github_score=float(github) if github is not None else None,
                required_skills_missing=int(req_missing) if req_missing is not None else 0,
                status=status or "PENDING_VECTOR",
                ground_truth_relevance=int(relevance_by_candidate_id[cand_id]),
                case_id=item.get("caseId"),
                cv_snapshot_id=str(item.get("cvSnapshotId")) if item.get("cvSnapshotId") else None,
                jd_snapshot_id=str(item.get("jdSnapshotId")) if item.get("jdSnapshotId") else None,
                engine_version=item.get("engineVersion"),
                model_version=item.get("embeddingModel") or item.get("modelVersion"),
                policy_version=int(item["policyVersion"]) if item.get("policyVersion") is not None else None,
                evidence=item.get("evidence") or item.get("evidences"),
                error_status=item.get("errorCode") or item.get("errorStatus"),
                processing_time_ms=float(item["processingTimeMs"]) if item.get("processingTimeMs") is not None else None,
            )
        )

    if include_missing_or_pending:
        for cand_id, rel in relevance_by_candidate_id.items():
            if cand_id not in seen_candidates:
                records.append(
                    RankedCandidateRecord(
                        candidate_id=cand_id,
                        application_id=None,
                        overall_score=0.0,
                        core_score=0.0,
                        github_score=None,
                        required_skills_missing=999,
                        status="MISSING_RESULT",
                        ground_truth_relevance=int(rel),
                        error_status="MISSING_RESULT",
                    )
                )
    return records


def fetch_backend_ranking_page(
    backend_base_url: str,
    job_id: str,
    bearer_token: str,
    page: int = 0,
    size: int = 100,
) -> List[Dict[str, Any]]:
    """Fetch real ranking DTOs from Spring Boot GET /api/v1/jobs/{jobId}/ranking."""
    url = f"{backend_base_url.rstrip('/')}/api/v1/jobs/{job_id}/ranking?page={page}&size={size}"
    req = urllib.request.Request(
        url,
        headers={"Authorization": f"Bearer {bearer_token}", "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        envelope = json.loads(resp.read().decode("utf-8"))
    data = envelope.get("data") or {}
    return list(data.get("content") or [])


def poll_backend_ranking_until_ready(
    fetcher: Callable[[], List[Dict[str, Any]]],
    expected_candidate_ids: Sequence[str],
    *,
    max_polls: int = 10,
    interval_seconds: float = 1.0,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> Tuple[List[Dict[str, Any]], bool, float]:
    """Bounded polling for Backend ranking readiness without infinite loops."""
    if max_polls <= 0:
        raise ValueError("max_polls must be positive")
    start = time.perf_counter()
    expected_set = set(expected_candidate_ids)
    last_items: List[Dict[str, Any]] = []
    for attempt in range(max_polls):
        last_items = fetcher()
        ready_ids = {
            str(it.get("candidateId") or it.get("candidate_id") or "")
            for it in last_items
            if str(it.get("calculationStatus") or it.get("status") or "") == "PGVECTOR_READY"
        }
        if expected_set.issubset(ready_ids):
            elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
            return last_items, True, elapsed_ms
        if attempt + 1 < max_polls and interval_seconds > 0:
            sleep_fn(interval_seconds)
    elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
    return last_items, False, elapsed_ms


def evaluate_from_backend_ranking(
    ranking_items: List[Dict[str, Any]],
    relevance_by_candidate_id: Dict[str, int],
    *,
    include_missing_or_pending: bool = False,
) -> Dict[str, Any]:
    records = adapt_backend_ranking_payload(
        ranking_items,
        relevance_by_candidate_id,
        include_missing_or_pending=include_missing_or_pending,
    )
    ordered = sort_by_production_engine_order(records)
    return {
        "engine": "PRODUCTION_BACKEND_MATCHING_ENGINE",
        "policy": {
            "relevance_threshold": RELEVANCE_THRESHOLD,
            "tie_breaking": TIE_BREAKING_POLICY,
            "missing_result_policy": MISSING_RESULT_POLICY,
        },
        "evaluated_count": len(ordered),
        "p_at_3": compute_ranking_metrics(ordered, 3),
        "p_at_5": compute_ranking_metrics(ordered, 5),
        "per_case_outputs": [
            {
                "rank": idx + 1,
                "case_id": r.case_id or r.candidate_id,
                "candidate_id": r.candidate_id,
                "application_id": r.application_id,
                "cv_snapshot_id": r.cv_snapshot_id,
                "jd_snapshot_id": r.jd_snapshot_id,
                "engine_version": r.engine_version,
                "model_version": r.model_version,
                "policy_version": r.policy_version,
                "status": r.status,
                "error_status": r.error_status,
                "required_skills_missing": r.required_skills_missing,
                "overall_score": r.overall_score,
                "core_score": r.core_score,
                "github_score": r.github_score,
                "evidence": r.evidence,
                "processing_time_ms": r.processing_time_ms,
                "ground_truth_relevance": r.ground_truth_relevance,
            }
            for idx, r in enumerate(ordered)
        ],
    }


def evaluate_multi_jd_ranking(
    jd_evaluations: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Aggregate P@3, P@5, NDCG@3, NDCG@5 across multiple JDs (VK-EVAL-04)."""
    per_jd: List[Dict[str, Any]] = []
    for jd in jd_evaluations:
        res = evaluate_from_backend_ranking(
            jd["ranking_items"],
            jd["relevance_by_candidate_id"],
            include_missing_or_pending=bool(jd.get("include_missing_or_pending", False)),
        )
        per_jd.append(
            {
                "job_id": jd["job_id"],
                "industry": jd.get("industry", "UNKNOWN"),
                "p_at_3": res["p_at_3"]["precision_at_k"],
                "ndcg_at_3": res["p_at_3"]["ndcg"],
                "p_at_5": res["p_at_5"]["precision_at_k"],
                "ndcg_at_5": res["p_at_5"]["ndcg"],
                "evaluated_count": res["evaluated_count"],
                "per_case_outputs": res["per_case_outputs"],
            }
        )
    n = len(per_jd)
    agg = {
        "jd_count": n,
        "mean_p_at_3": round(sum(x["p_at_3"] for x in per_jd) / n, 4) if n else 0.0,
        "mean_ndcg_at_3": round(sum(x["ndcg_at_3"] for x in per_jd) / n, 4) if n else 0.0,
        "mean_p_at_5": round(sum(x["p_at_5"] for x in per_jd) / n, 4) if n else 0.0,
        "mean_ndcg_at_5": round(sum(x["ndcg_at_5"] for x in per_jd) / n, 4) if n else 0.0,
    }
    return {"aggregate": agg, "per_jd": per_jd}


# ---------------------------------------------------------------------------
# VK-EVAL-03: Detailed Extraction Metrics (micro/macro, per-field/industry/lang)
# ---------------------------------------------------------------------------

def _prf_from_counts(tp: int, fp: int, fn: int) -> Dict[str, float]:
    precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = (2.0 * precision * recall) / (precision + recall) if (precision + recall) > 0 else 0.0
    return {
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1": round(f1, 4),
    }


def _to_norm_set(values: Optional[Iterable[Any]]) -> set[str]:
    if not values or not isinstance(values, (list, tuple, set)):
        return set()
    return {str(v).strip().lower() for v in values if str(v).strip()}


def compute_detailed_extraction_metrics(cases: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Compute micro/macro P/R/F1 across fields, industries, and languages.

    Malformed outputs (`parse_failed=True` or non-dict `predicted`) remain in the
    denominator (`tp=0, fp=0, fn=len(expected)`), never silently dropped.
    """
    fields = (
        "skills",
        "required_preferred",
        "experience_units",
        "education",
        "projects",
        "certifications",
        "evidence_grounding",
    )
    field_counts: Dict[str, Dict[str, int]] = {f: {"tp": 0, "fp": 0, "fn": 0} for f in fields}
    industry_counts: Dict[str, Dict[str, int]] = {}
    language_counts: Dict[str, Dict[str, int]] = {}
    case_f1s: List[float] = []
    malformed_cases = 0

    for case in cases:
        industry = str(case.get("industry") or "UNKNOWN")
        language = str(case.get("language") or "UNKNOWN")
        industry_counts.setdefault(industry, {"tp": 0, "fp": 0, "fn": 0})
        language_counts.setdefault(language, {"tp": 0, "fp": 0, "fn": 0})

        expected = case.get("expected") if isinstance(case.get("expected"), dict) else {}
        is_malformed = bool(case.get("parse_failed")) or not isinstance(case.get("predicted"), dict)
        predicted = {} if is_malformed else case["predicted"]
        if is_malformed:
            malformed_cases += 1

        c_tp = c_fp = c_fn = 0
        for f in fields:
            exp_set = _to_norm_set(expected.get(f))
            pred_set = _to_norm_set(predicted.get(f)) if not is_malformed else set()
            tp = len(pred_set & exp_set)
            fp = len(pred_set - exp_set)
            fn = len(exp_set - pred_set)
            field_counts[f]["tp"] += tp
            field_counts[f]["fp"] += fp
            field_counts[f]["fn"] += fn
            industry_counts[industry]["tp"] += tp
            industry_counts[industry]["fp"] += fp
            industry_counts[industry]["fn"] += fn
            language_counts[language]["tp"] += tp
            language_counts[language]["fp"] += fp
            language_counts[language]["fn"] += fn
            c_tp += tp
            c_fp += fp
            c_fn += fn

        case_f1s.append(_prf_from_counts(c_tp, c_fp, c_fn)["f1"])

    total_tp = sum(v["tp"] for v in field_counts.values())
    total_fp = sum(v["fp"] for v in field_counts.values())
    total_fn = sum(v["fn"] for v in field_counts.values())
    micro = _prf_from_counts(total_tp, total_fp, total_fn)

    per_field = {f: _prf_from_counts(c["tp"], c["fp"], c["fn"]) for f, c in field_counts.items()}
    active_fields = [m for m in per_field.values() if (m["tp"] + m["fp"] + m["fn"]) > 0]
    macro_p = round(sum(m["precision"] for m in active_fields) / len(active_fields), 4) if active_fields else 0.0
    macro_r = round(sum(m["recall"] for m in active_fields) / len(active_fields), 4) if active_fields else 0.0
    macro_f1 = round(sum(m["f1"] for m in active_fields) / len(active_fields), 4) if active_fields else 0.0

    return {
        "total_cases": len(cases),
        "malformed_cases": malformed_cases,
        "micro_average": micro,
        "macro_average": {
            "precision": macro_p,
            "recall": macro_r,
            "f1": macro_f1,
            "mean_case_f1": round(sum(case_f1s) / len(case_f1s), 4) if case_f1s else 0.0,
        },
        "per_field": per_field,
        "per_industry": {k: _prf_from_counts(v["tp"], v["fp"], v["fn"]) for k, v in industry_counts.items()},
        "per_language": {k: _prf_from_counts(v["tp"], v["fp"], v["fn"]) for k, v in language_counts.items()},
    }


# ---------------------------------------------------------------------------
# VK-EVAL-05: Baseline Comparison & GitHub Ablation on Frozen Inputs
# ---------------------------------------------------------------------------

def compare_ranking_baselines(
    *,
    dataset_revision: str,
    engine_revision: str,
    model_version: str,
    policy_version: int,
    relevance_by_candidate_id: Dict[str, int],
    exact_alias_items: List[Dict[str, Any]],
    structured_only_items: List[Dict[str, Any]],
    hybrid_semantic_items: List[Dict[str, Any]],
    hybrid_without_github_items: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Compare exact/alias, structured-only, hybrid semantic, and GitHub ablation on frozen inputs."""
    methods = {
        "exact_alias_matching": evaluate_from_backend_ranking(exact_alias_items, relevance_by_candidate_id),
        "structured_only_matching": evaluate_from_backend_ranking(structured_only_items, relevance_by_candidate_id),
        "hybrid_semantic_matching": evaluate_from_backend_ranking(hybrid_semantic_items, relevance_by_candidate_id),
    }
    if hybrid_without_github_items is not None:
        methods["hybrid_without_github_ablation"] = evaluate_from_backend_ranking(
            hybrid_without_github_items, relevance_by_candidate_id
        )

    return {
        "metadata": {
            "dataset_revision": dataset_revision,
            "engine_revision": engine_revision,
            "model_version": model_version,
            "policy_version": policy_version,
        },
        "methods": {
            name: {
                "p_at_3": res["p_at_3"]["precision_at_k"],
                "ndcg_at_3": res["p_at_3"]["ndcg"],
                "p_at_5": res["p_at_5"]["precision_at_k"],
                "ndcg_at_5": res["p_at_5"]["ndcg"],
                "per_case_outputs": res["per_case_outputs"],
            }
            for name, res in methods.items()
        },
    }
