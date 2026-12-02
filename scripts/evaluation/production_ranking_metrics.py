#!/usr/bin/env python3
"""MID-07 metric calculator; consumes EXPORTED PRODUCTION SCORES and independent graded labels.

It never reimplements scoring. Missing ground truth or mismatched datasets causes failure.
JSONL prediction: case_id,candidate_id,method,rank,score,policy_version,source='BACKEND_API'
Use the backend rank of eligible rows. Rows excluded from final ranking use rank=null.
JSONL label: case_id,candidate_id,relevance(0..3),dataset_version,annotator
"""
from __future__ import annotations

import argparse
from collections import defaultdict
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path


def read_jsonl(path: str) -> list[dict]:
    return parse_jsonl(Path(path).read_bytes(), path)


def parse_jsonl(content: bytes, path: str) -> list[dict]:
    result = []
    for number, line in enumerate(content.decode("utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            data = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"Malformed JSON line {number} in {path}: {exc}") from exc
        if not isinstance(data, dict):
            raise ValueError(f"Expected JSON object at line {number} in {path}")
        result.append(data)
    if not result:
        raise ValueError(f"Empty dataset: {path}")
    return result


def dcg(values: list[int], k: int) -> float:
    return sum((2**v - 1) / math.log2(i + 2) for i, v in enumerate(values[:k]))


def eval_case(predictions: list[tuple[str, float | None, int | None]], relevance: dict[str, int], k: int) -> dict:
    ranked = sorted((item for item in predictions if item[2] is not None), key=lambda item: item[2])
    ranks = [rank for _, _, rank in ranked]
    if len(set(ranks)) != len(ranks):
        raise ValueError("Duplicate backend rank within one JD and method")
    if len(ranked) < k:
        return {"ranked_count": len(ranked), "evaluated": False}
    rels = [relevance[candidate] for candidate, _, _ in ranked]
    positives = sum(v > 0 for v in relevance.values())
    p = sum(v > 0 for v in rels[:k]) / k
    r = (sum(v > 0 for v in rels[:k]) / positives) if positives else 0.0
    best = dcg(sorted(relevance.values(), reverse=True), k)
    ndcg = dcg(rels, k) / best if best else 0.0
    official_rank = {candidate: rank for candidate, _, rank in ranked}
    comparable = correct = 0
    ids = sorted(official_rank)
    for i, a in enumerate(ids):
        for b in ids[i + 1:]:
            if relevance[a] == relevance[b]:
                continue
            comparable += 1
            if (relevance[a] - relevance[b]) * (official_rank[b] - official_rank[a]) > 0:
                correct += 1
    return {f"precision@{k}": p, f"recall@{k}": r, f"ndcg@{k}": ndcg,
            "pairwise_accuracy": correct / comparable if comparable else None,
            "pairwise_comparisons": comparable, "ranked_count": len(ranked), "evaluated": True}


def evaluate(predicted: list[dict], labels: list[dict], k: int, score_threshold: float | None = None) -> dict:
    if isinstance(k, bool) or not isinstance(k, int) or k < 1:
        raise ValueError("k must be a positive integer")
    if score_threshold is not None and (not math.isfinite(score_threshold) or not 0 <= score_threshold <= 100):
        raise ValueError("score_threshold must be finite and between 0 and 100")
    truth: dict[str, dict[str, int]] = defaultdict(dict)
    versions: set[str] = set()
    for row in labels:
        case, cand = str(row["case_id"]), str(row["candidate_id"])
        grade = row["relevance"]
        if not isinstance(grade, int) or isinstance(grade, bool) or grade not in range(4):
            raise ValueError(f"Invalid relevance grade for {case}/{cand}")
        if not row.get("dataset_version") or not row.get("annotator"):
            raise ValueError("Every ground-truth label requires dataset_version and annotator")
        if cand in truth[case]:
            raise ValueError(f"Duplicate label {case}/{cand}")
        truth[case][cand] = grade
        versions.add(str(row["dataset_version"]))
    if len(versions) != 1:
        raise ValueError("Mixed ground-truth dataset versions are not comparable")
    groups: dict[str, dict[str, list[tuple[str, float | None, int | None]]]] = defaultdict(lambda: defaultdict(list))
    policies: dict[tuple[str, str], str] = {}
    for row in predicted:
        if row.get("source") != "BACKEND_API":
            raise ValueError("Predictions must be exported from actual production backend APIs")
        if not row.get("policy_version"):
            raise ValueError("Missing scoring policy version")
        case, cand, method = (str(row[k]) for k in ("case_id", "candidate_id", "method"))
        key = (method, case)
        policy = str(row["policy_version"])
        if policies.setdefault(key, policy) != policy:
            raise ValueError(f"Mixed scoring policy versions for {method}/{case}")
        score = row["score"]
        if "rank" not in row:
            raise ValueError("Prediction is missing backend rank")
        rank = row["rank"]
        if rank is not None and (type(rank) is not int or rank < 1):
            raise ValueError("Backend rank must be a positive integer or null")
        if (rank is not None or score is not None) and (
            isinstance(score, bool) or not isinstance(score, (int, float))
            or not math.isfinite(score) or not 0 <= score <= 100
        ):
            raise ValueError("Non-finite or nonnumeric score")
        if cand not in truth.get(case, {}):
            raise ValueError(f"No independent label for {case}/{cand}")
        if any(c == cand for c, _, _ in groups[method][case]):
            raise ValueError(f"Duplicate prediction {method}/{case}/{cand}")
        groups[method][case].append((cand, score, rank))
    if not groups:
        raise ValueError("No production ranking predictions")
    report = {"type": "OFFLINE_METRICS_FROM_PRODUCTION_EXPORT", "dataset_version": next(iter(versions)),
              "created_at": datetime.now(timezone.utc).isoformat(), "k": k, "methods": {}}
    required_cases = set(truth)
    for method, cases in groups.items():
        if set(cases) != required_cases:
            raise ValueError(f"Method {method} does not cover the complete labeled case set")
        rows = []
        for case in sorted(truth):
            if {c for c, _, _ in cases[case]} != set(truth[case]):
                raise ValueError(f"Method {method} candidate set differs from ground truth in case {case}")
            rows.append({"case_id": case, "policy_version": policies[method, case], "labeled_candidates": len(truth[case]),
                         **eval_case(cases[case], truth[case], k)})
        keys = [f"precision@{k}", f"recall@{k}", f"ndcg@{k}", "pairwise_accuracy"]
        evaluated = [row for row in rows if row["evaluated"]]
        metrics = {}
        for key in keys:
            values = [row[key] for row in evaluated if row[key] is not None]
            metrics[key] = round(sum(values) / len(values), 6) if values else None
        report["methods"][method] = {
            **metrics,
            "cases": len(rows),
            "evaluated_cases": len(evaluated),
            "by_case": rows,
            "ranked_candidates": sum(row["ranked_count"] for row in rows),
            "unranked_candidates": sum(len(item) for item in cases.values()) - sum(row["ranked_count"] for row in rows),
        }
        if score_threshold is not None:
            tp = fp = fn = tn = 0
            for case, candidates in cases.items():
                for candidate, score, rank in candidates:
                    if rank is None:
                        continue
                    positive = truth[case][candidate] > 0
                    selected = score >= score_threshold
                    tp += int(selected and positive)
                    fp += int(selected and not positive)
                    fn += int(not selected and positive)
                    tn += int(not selected and not positive)
            precision = tp / (tp + fp) if tp + fp else 0.0
            recall = tp / (tp + fn) if tp + fn else 0.0
            report["methods"][method]["classification"] = {
                "aggregation": "micro", "positive_label": "relevance > 0",
                "score_threshold": score_threshold, "tp": tp, "fp": fp, "fn": fn, "tn": tn,
                "precision": precision, "recall": recall,
                "f1": 2 * precision * recall / (precision + recall) if precision + recall else 0.0}

    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--predictions", required=True)
    parser.add_argument("--ground-truth", required=True)
    parser.add_argument("--k", type=int, default=5)
    parser.add_argument("--output", required=True)
    parser.add_argument("--deployment-revision", help="Commit or image tag that produced the exported scores")
    parser.add_argument("--score-threshold", type=float, help="Predeclared binary decision threshold; omit to report only ranking metrics")
    args = parser.parse_args()
    if args.k < 1:
        parser.error("--k must be positive")
    predictions = Path(args.predictions).read_bytes()
    ground_truth = Path(args.ground_truth).read_bytes()
    result = evaluate(parse_jsonl(predictions, args.predictions), parse_jsonl(ground_truth, args.ground_truth),
                      args.k, args.score_threshold)
    result["deployment_revision"] = args.deployment_revision
    result["input_sha256"] = {
        "predictions": hashlib.sha256(predictions).hexdigest(),
        "ground_truth": hashlib.sha256(ground_truth).hexdigest(),
    }
    target = Path(args.output)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Produced ranking metrics for {len(result['methods'])} REAL scoring methods.")


if __name__ == "__main__":
    main()
