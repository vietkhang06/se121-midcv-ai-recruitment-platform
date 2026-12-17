"""Score only exact skill extraction on the prespecified six-source live pilot."""

import argparse
import csv
import json
from pathlib import Path


OUT = Path(__file__).resolve().parents[1] / "docs" / "handoff" / "gk-h4-provisional"


def names(items, key="value"):
    return {str(item[key]).strip().casefold() for item in items if item.get(key)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--all", action="store_true")
    args = parser.parse_args()
    labels = {row["id"]: row for row in json.loads((OUT / "canonical_extraction.json").read_text(encoding="utf-8"))}
    prefix = "full" if args.all else "pilot"
    raw = json.loads((OUT / f"{prefix}_worker_raw.json").read_text(encoding="utf-8"))["results"]
    rows = []
    for result in raw:
        source_id = result["case_id"]
        fields = labels[source_id]["fields"]
        if result["kind"] == "CV":
            groups = [("skills", names(fields["skills"]), names(((result["response"] or {}).get("data") or {}).get("skills", []), "name"))]
        else:
            response = result["response"] or {}
            groups = [(key, names(fields[key]), names(response.get(key, []), "skill_name"))
                      for key in ("required_skills", "preferred_skills")]
        for field, expected, predicted in groups:
            tp, fp, fn = len(expected & predicted), len(predicted - expected), len(expected - predicted)
            rows.append({"case_id": source_id, "field": field, "http_status": result["http_status"],
                         "expected": "|".join(sorted(expected)), "predicted": "|".join(sorted(predicted)),
                         "tp": tp, "fp": fp, "fn": fn,
                         "precision": round(tp / (tp + fp), 4) if tp + fp else (1.0 if not expected else 0.0),
                         "recall": round(tp / (tp + fn), 4) if tp + fn else 1.0})
    with (OUT / f"{prefix}_extraction_per_field.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    tp, fp, fn = (sum(row[key] for row in rows) for key in ("tp", "fp", "fn"))
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    summary = {"status": "GK_AGENT_ASSISTED_PROVISIONAL_LIVE_WORKER_EXTRACTION", "sample_sources": len(raw),
               "http_200_sources": sum(result["http_status"] == 200 for result in raw),
               "fields": len(rows), "method": "case-insensitive exact skill name, required/preferred distinct",
               "tp": tp, "fp": fp, "fn": fn, "micro_precision": round(precision, 4),
               "micro_recall": round(recall, 4), "micro_f1": round(2 * precision * recall / (precision + recall), 4) if precision + recall else 0.0,
               "limitations": "GK agent draft labels; Worker only; no Backend ranking or independent human gold."}
    (OUT / f"{prefix}_extraction_metrics.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(summary)


if __name__ == "__main__":
    main()
