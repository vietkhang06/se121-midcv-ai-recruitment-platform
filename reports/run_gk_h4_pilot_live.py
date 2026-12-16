"""Run the six prespecified H4 pilot sources through the live AI Worker."""

import argparse
import json
import time
from datetime import datetime, timezone
from pathlib import Path

import requests


SOURCE = Path(r"C:\Users\khang\Downloads\SE121_REVIEW_DOC_LAP_20261208")
OUT = Path(__file__).resolve().parents[1] / "docs" / "handoff" / "gk-h4-provisional"
API = "http://127.0.0.1:8000/internal/ai"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--all", action="store_true", help="Run all 42 H4 sources instead of the frozen six-source pilot")
    args = parser.parse_args()
    manifest = {row["id"]: row for row in json.loads((SOURCE / "manifest.json").read_text(encoding="utf-8"))}
    pilot = json.loads((SOURCE / "pilot_plan.json").read_text(encoding="utf-8"))
    results = []
    source_ids = [row["id"] for row in json.loads((SOURCE / "manifest.json").read_text(encoding="utf-8"))] if args.all else pilot["sources"]
    for case_id in source_ids:
        item = manifest[case_id]
        raw = (SOURCE / item["path"]).read_text(encoding="utf-8")
        if item["kind"] == "CV":
            route = "/structure-cv"
            payload = {"rawText": raw, "correlationId": f"gk-h4-pilot-{case_id}"}
        else:
            route = "/extract-jd"
            payload = {"job_id": case_id, "title": raw.splitlines()[0], "industry": item["industry"],
                       "raw_description": raw, "correlation_id": f"gk-h4-pilot-{case_id}"}
        started = time.perf_counter()
        try:
            response = requests.post(API + route, json=payload, timeout=90)
            body = response.json()
            status = response.status_code
            error = None if status == 200 else str(body.get("detail", "HTTP failure"))[:200]
        except (requests.RequestException, ValueError) as exc:
            status, body, error = None, None, type(exc).__name__
        results.append({"case_id": case_id, "kind": item["kind"], "source_sha256": item["sha256"],
                        "route": route, "http_status": status, "latency_ms": round((time.perf_counter() - started) * 1000),
                        "response": body if status == 200 else None, "error": error})
        print(case_id, status, results[-1]["latency_ms"])
    OUT.mkdir(parents=True, exist_ok=True)
    result = {"mode": "LIVE_AI_WORKER_EXTRACTION_NOT_BACKEND_RANKING" if args.all else "LIVE_AI_WORKER_PILOT_NOT_FULL_H4_BENCHMARK",
              "recorded_at": datetime.now(timezone.utc).isoformat(),
              "sample_policy": "all 42 IDs in immutable source manifest" if args.all else "six source IDs frozen in original pilot_plan.json", "results": results}
    (OUT / ("full_worker_raw.json" if args.all else "pilot_worker_raw.json")).write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    ok = sum(row["http_status"] == 200 for row in results)
    print(f"PILOT_WORKER_RESULT {ok}/{len(results)} HTTP 200")
    return 0 if ok == len(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
