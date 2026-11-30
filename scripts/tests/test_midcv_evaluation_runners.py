import importlib.util
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[1]


def load(relative, name):
    spec = importlib.util.spec_from_file_location(name, ROOT / relative)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


benchmark = load('evaluation/live_api_benchmark.py', 'midcv_benchmark')
ranking = load('evaluation/production_ranking_metrics.py', 'midcv_ranking')


def test_latency_percentile_nearest_rank():
    assert benchmark.percentile([4, 1, 3, 2], 95) == 4
    assert benchmark.percentile([], 50) is None


def test_grades_and_ranking_are_computed_not_hardcoded():
    labels = [dict(case_id='jd1', candidate_id=x, relevance=y, dataset_version='v1', annotator='reviewer')
              for x, y in [('a', 3), ('b', 0), ('c', 2)]]
    preds = [dict(case_id='jd1', candidate_id=x, score=y, rank=rank, method='HYBRID',
                  source='BACKEND_API', policy_version='v2')
             for x, y, rank in [('a', 20.0, 1), ('b', 98.0, 3), ('c', 87.0, 2)]]
    result = ranking.evaluate(preds, labels, 2)['methods']['HYBRID']
    assert result['ndcg@2'] == 1.0
    assert result['precision@2'] == 1.0
    assert result['pairwise_accuracy'] == 1.0


def test_rejects_fabricated_prediction_source():
    labels = [dict(case_id='jd1', candidate_id='a', relevance=1, dataset_version='v1', annotator='reviewer')]
    preds = [dict(case_id='jd1', candidate_id='a', score=100, rank=1, method='HYBRID',
                  source='MOCK', policy_version='v2')]
    with pytest.raises(ValueError, match='production backend'):
        ranking.evaluate(preds, labels, 1)


def test_rejects_missing_or_mixed_ground_truth():
    preds = [dict(case_id='jd1', candidate_id='a', score=100, rank=1, method='HYBRID',
                  source='BACKEND_API', policy_version='v2')]
    labels = [dict(case_id='jd1', candidate_id='b', relevance=1, dataset_version='v1', annotator='reviewer')]
    with pytest.raises(ValueError, match='No independent label'):
        ranking.evaluate(preds, labels, 1)


def test_binary_metrics_use_declared_threshold_and_real_labels():
    labels = [dict(case_id='jd', candidate_id=x, relevance=y, dataset_version='v1', annotator='reviewer')
              for x, y in [('a', 3), ('b', 0), ('c', 2)]]
    preds = [dict(case_id='jd', candidate_id=x, score=y, rank=rank, method='HYBRID', source='BACKEND_API', policy_version='v2')
             for x, y, rank in [('a', 90, 1), ('b', 80, 2), ('c', 20, 3)]]
    values = ranking.evaluate(preds, labels, 2, 70)['methods']['HYBRID']['classification']
    assert (values['tp'], values['fp'], values['fn']) == (1, 1, 1)
    assert values['precision'] == values['recall'] == values['f1'] == 0.5
    assert 'classification' not in ranking.evaluate(preds, labels, 2)['methods']['HYBRID']


def test_invalid_k_rejected_at_library_boundary():
    with pytest.raises(ValueError, match='positive integer'):
        ranking.evaluate([], [], 0)


def test_benchmark_threshold_uses_actual_error_ratio_and_requires_success():
    values = {"p95_ms": 11.0, "failures": 1, "requests": 3}
    assert not benchmark.meets_thresholds(values, 12, 0.3333)
    assert not benchmark.meets_thresholds(values, 10, 0.34)
    assert benchmark.meets_thresholds(values, 11, 0.34)
    assert not benchmark.meets_thresholds({"p95_ms": None, "failures": 3, "requests": 3}, None, 1)


def test_rejects_mixed_policies_within_a_case():
    labels = [
        dict(case_id="jd", candidate_id=x, relevance=grade, dataset_version="v1", annotator="reviewer")
        for x, grade in [("a", 3), ("b", 0)]
    ]
    predictions = [
        dict(case_id="jd", candidate_id=x, score=80, rank=rank, method="HYBRID",
             source="BACKEND_API", policy_version=version)
        for x, rank, version in [("a", 1, "v1"), ("b", 2, "v2")]
    ]
    with pytest.raises(ValueError, match="Mixed scoring policy versions"):
        ranking.evaluate(predictions, labels, 2)
    predictions[1]["policy_version"] = "v1"
    assert ranking.evaluate(predictions, labels, 2)["methods"]["HYBRID"]["by_case"][0]["policy_version"] == "v1"
