"""Package the existing GK agent draft as a traceable provisional H4 input."""

import hashlib
import json
from pathlib import Path


SOURCE = Path(r"C:\Users\khang\Downloads\SE121_REVIEW_DOC_LAP_20261208")
DRAFT = Path(r"D:\Personal\Downloads\SE121_FIX_STABILITY_RUNS\20261208_184116_FIX\dataset")
OUT = Path(__file__).resolve().parents[1] / "docs" / "handoff" / "gk-h4-provisional"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest().upper()


def check_snippets(value, raw, record_id):
    if isinstance(value, dict):
        snippet = value.get("snippet")
        if isinstance(snippet, str) and snippet and snippet not in raw:
            raise ValueError(f"Snippet absent from source: {record_id}")
        for child in value.values():
            check_snippets(child, raw, record_id)
    elif isinstance(value, list):
        for child in value:
            check_snippets(child, raw, record_id)


def main():
    sources = {row["id"]: row for row in json.loads((SOURCE / "manifest.json").read_text(encoding="utf-8"))}
    labels = json.loads((DRAFT / "labels_gk.json").read_text(encoding="utf-8"))
    ranking = json.loads((DRAFT / "ranking_labels_gk.json").read_text(encoding="utf-8"))
    pool = {(row["jd_id"], row["cv_id"]) for row in json.loads((SOURCE / "ranking_pool.json").read_text(encoding="utf-8"))}
    assert len(sources) == len(labels) == 42 and len(ranking) == len(pool) == 120
    assert {row["id"] for row in labels} == set(sources)
    assert {(row["jd_id"], row["cv_id"]) for row in ranking} == pool
    for record_id, item in sources.items():
        assert digest(SOURCE / item["path"]).lower() == item["sha256"], record_id
    for row in labels:
        item = sources[row["id"]]
        assert row["source_sha256"] == item["sha256"] and row["annotator"] == "GK_AGENT_INITIAL"
        check_snippets(row["fields"], (SOURCE / item["path"]).read_text(encoding="utf-8"), row["id"])
    for row in ranking:
        assert isinstance(row["relevance"], int) and 0 <= row["relevance"] <= 3
        assert row["annotator"] == "GK_AGENT_INITIAL" and row["rationale"]
        for prefix in ("cv_", "jd_"):
            record_id = row["cv_id"] if prefix == "cv_" else row["jd_id"]
            raw = (SOURCE / sources[record_id]["path"]).read_text(encoding="utf-8")
            for key, snippet in row["source_snippets"].items():
                if key.startswith(prefix) and snippet and snippet not in raw:
                    raise ValueError(f"Ranking snippet absent: {record_id} {key}")
    pilot = json.loads((SOURCE / "pilot_plan.json").read_text(encoding="utf-8"))
    calibration = sorted({row["jd_id"] for row in pilot["pairs"]})
    evaluation = sorted(item for item in sources if item.startswith("JD-") and item not in calibration)
    assert len(calibration) == 3 and len(evaluation) == 9 and not set(calibration) & set(evaluation)
    OUT.mkdir(parents=True, exist_ok=True)
    files = {"canonical_extraction.json": DRAFT / "labels_gk.json", "canonical_ranking.json": DRAFT / "ranking_labels_gk.json"}
    for name, path in files.items():
        (OUT / name).write_bytes(path.read_bytes())
    manifest = {
        "status": "GK_AGENT_ASSISTED_PROVISIONAL",
        "dataset_id": json.loads((SOURCE / "PACKAGE_MANIFEST.json").read_text(encoding="utf-8"))["dataset_id"],
        "source_manifest_sha256": digest(SOURCE / "manifest.json"),
        "guide_version": "independent-review-v1 (draft; no human approval)",
        "provenance": "GK_AGENT_INITIAL drafts from 2026-12-08; no VK or independent human annotation",
        "source_count": 42, "pair_count": 120, "relevance_threshold": 2,
        "threshold_status": "GK provisional choice before this package's live evaluation; not human-approved",
        "calibration_jd_ids": calibration, "evaluation_jd_ids": evaluation,
        "split_policy": "JD-disjoint; pilot JDs excluded from evaluation",
        "files_sha256": {name: digest(OUT / name) for name in files},
        "limitations": "Synthetic English template corpus. Agent labels are not independent human gold; no official metric claim.",
    }
    (OUT / "H4_MANIFEST_GK_PROVISIONAL.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (OUT / "H4_VALIDATION_GK.log").write_text("PASS 42 source IDs/hashes/snippets; 120 unique pool pairs/relevance/snippets; JD split 3 calibration/9 evaluation; agent-assisted provisional only.\n", encoding="utf-8")
    print("PASS provisional H4: 42 sources, 120 pairs, 3/9 JD split")


if __name__ == "__main__":
    main()
