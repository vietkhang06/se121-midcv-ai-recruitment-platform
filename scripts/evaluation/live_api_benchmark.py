#!/usr/bin/env python3
"""MID-12: Real HTTP performance probe. No mock endpoints, no fabricated metrics.

Run only against a dedicated test deployment. An endpoint benchmark is NOT a
complete OCR/LLM/Pgvector pipeline benchmark; stage metrics must be added from
real tracing separately.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
import math
import os
from pathlib import Path
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit, urlunsplit
from urllib.request import Request, urlopen


def percentile(values: list[float], p: int) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    index = max(0, math.ceil(len(ordered) * p / 100) - 1)
    return round(ordered[index], 3)


def probe(url: str, timeout: float, auth_token: str | None) -> dict:
    headers = {"Accept": "application/json", "User-Agent": "MidCV-real-http-benchmark/1"}
    if auth_token:
        headers["Authorization"] = f"Bearer {auth_token}"
    request = Request(url, headers=headers, method="GET")
    start = time.perf_counter()
    try:
        with urlopen(request, timeout=timeout) as response:
            response.read()
            code = response.status
        return {"latency_ms": (time.perf_counter() - start) * 1000, "status": code, "timeout": False}
    except HTTPError as error:
        return {"latency_ms": (time.perf_counter() - start) * 1000, "status": error.code, "timeout": False}
    except (TimeoutError, URLError, OSError) as error:
        is_timeout = "timed out" in str(error).lower() or isinstance(error, TimeoutError)
        return {"latency_ms": (time.perf_counter() - start) * 1000, "status": None, "timeout": is_timeout}


def measure(url: str, concurrency: int, count: int, timeout: float, token: str | None) -> dict:
    start = time.perf_counter()
    with ThreadPoolExecutor(max_workers=concurrency) as pool:
        samples = list(pool.map(lambda _: probe(url, timeout, token), range(count)))
    elapsed = time.perf_counter() - start
    ok = [s["latency_ms"] for s in samples if s["status"] is not None and 200 <= s["status"] < 300]
    failures = sum(s["status"] is None or not (200 <= s["status"] < 300) for s in samples)
    return {
        "concurrency": concurrency, "requests": count, "successes": len(ok), "failures": failures,
        "timeouts": sum(s["timeout"] for s in samples),
        "p50_ms": percentile(ok, 50), "p95_ms": percentile(ok, 95), "p99_ms": percentile(ok, 99),
        "throughput_rps": round(count / elapsed, 3) if elapsed else None,
        "error_rate": round(failures / count, 4),
        "elapsed_seconds": round(elapsed, 3),
        "statuses": {str(status): sum(s["status"] == status for s in samples) for status in set(s["status"] for s in samples)},
    }


def meets_thresholds(result: dict, max_p95: float | None, max_error_rate: float) -> bool:
    p95 = result["p95_ms"]
    return (p95 is not None and result["failures"] / result["requests"] <= max_error_rate
            and (max_p95 is None or p95 <= max_p95))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", required=True, help="Real deployed GET endpoint")
    parser.add_argument("--token-env", default="MIDCV_BENCHMARK_TOKEN", help="Name of environment variable (never logged)")
    parser.add_argument("--concurrency", type=int, nargs="+", default=[5, 10, 20])
    parser.add_argument("--requests-per-level", type=int, default=40)
    parser.add_argument("--timeout", type=float, default=15.0)
    parser.add_argument("--warmup-requests", type=int, default=0, help="Unmeasured requests before each concurrency level")
    parser.add_argument("--trials", type=int, default=1, help="Measured repeats per concurrency level")
    parser.add_argument("--deployment-revision", help="Commit or image tag of the tested deployment")
    parser.add_argument("--max-p95-ms", type=float, help="Optional maximum p95 per measured trial")
    parser.add_argument("--max-error-rate", type=float, default=0, help="Maximum error rate per trial, from 0 to 1")
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    u = urlsplit(args.url)
    if u.scheme not in {"http", "https"} or not u.hostname or u.username or u.password:
        parser.error("--url must be an HTTP(S) endpoint without credentials")
    if args.requests_per_level < 1 or any(x < 1 or x > 100 for x in args.concurrency):
        parser.error("requests-per-level must be positive; concurrency must be 1..100")
    if not math.isfinite(args.timeout) or args.timeout <= 0:
        parser.error("timeout must be finite and positive")
    if not 0 <= args.warmup_requests <= 1000 or not 1 <= args.trials <= 20:
        parser.error("warmup-requests must be 0..1000 and trials must be 1..20")
    if args.max_p95_ms is not None and (not math.isfinite(args.max_p95_ms) or args.max_p95_ms <= 0):
        parser.error("max-p95-ms must be finite and positive")
    if not 0 <= args.max_error_rate <= 1:
        parser.error("max-error-rate must be between 0 and 1")
    token = os.environ.get(args.token_env)
    # Do not log the query string: it may contain sensitive tokens.
    safe_url = urlunsplit((u.scheme, u.netloc, u.path, "", ""))
    output = {
        "mode": "REAL_HTTP_NO_MOCK", "kind": "ENDPOINT_ONLY_NOT_FULL_PIPELINE",
        "recorded_at": datetime.now(timezone.utc).isoformat(), "endpoint": safe_url,
        "python_version": sys.version.split()[0], "deployment_revision": args.deployment_revision,
        "settings": {
            "concurrency": args.concurrency, "requests_per_level": args.requests_per_level,
            "warmup_requests": args.warmup_requests, "trials": args.trials, "timeout_seconds": args.timeout,
            "max_p95_ms": args.max_p95_ms, "max_error_rate": args.max_error_rate,
        },
        "warmup": [], "results": [],
    }
    for level in args.concurrency:
        if args.warmup_requests:
            output["warmup"].append(measure(args.url, level, args.warmup_requests, args.timeout, token))
        for trial in range(1, args.trials + 1):
            result = measure(args.url, level, args.requests_per_level, args.timeout, token)
            result["trial"] = trial
            result["passed"] = meets_thresholds(result, args.max_p95_ms, args.max_error_rate)
            output["results"].append(result)
            print(f"concurrency={level} trial={trial} success={result['successes']}/{result['requests']} "
                  f"p95_ms={result['p95_ms']} error_rate={result['error_rate']} passed={result['passed']}")
    target = Path(args.output)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0 if all(x["passed"] for x in output["results"]) else 1


if __name__ == "__main__":
    raise SystemExit(main())
