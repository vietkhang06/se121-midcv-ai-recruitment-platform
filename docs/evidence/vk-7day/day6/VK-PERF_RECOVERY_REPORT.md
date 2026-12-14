# VK-PERF-01, VK-PERF-02 & VK-RECOVERY-01 — Performance, Concurrency & Recovery Evidence

- **Ngày thực thi:** 2026-12-09 (Asia/Ho_Chi_Minh)
- **Môi trường:** Windows local, PostgreSQL 16.15 + pgvector 0.8.6 (`midcv_disposable_test`), Ollama `bge-m3:latest` (1024-dim) tại `http://localhost:11434/v1`.

## 1. `VK-PERF-01` — Đo hiệu năng thực tế (`perf_measurements.csv`)

| Stage | Mode | Samples | Concurrency | p50 (ms) | p95 (ms) | Throughput (req/s) | Errors | Ghi chú |
|---|---|---:|---:|---:|---:|---:|---:|---|
| `skill_normalization_batch8` | cold | 5 | 1 | 0.027 | 0.104 | 21,459.23 | 0 | `TaxonomyNormalizer` offline |
| `skill_normalization_batch8` | warm | 20 | 1 | 0.024 | 0.025 | 41,365.05 | 0 | `TaxonomyNormalizer` warm |
| `cache_lookup` | miss_50 | 50 | 1 | 0.002 | 0.002 | 401,606.42 | 0 | `cache_service` miss |
| `cache_lookup` | hit_50 | 50 | 1 | 0.002 | 0.004 | 501,504.51 | 0 | `cache_service` hit |
| `semantic_compare_service` | warm_15 | 15 | 1 | 0.007 | 0.018 | 114,242.19 | 0 | `SemanticMatchingService` |
| `embedding_bge_m3_1024d` | cold | 1 | 1 | 2,208.357 | 2,208.357 | 0.45 | 0 | Live `bge-m3:latest` 1024d |
| `embedding_bge_m3_1024d` | warm_seq_10 | 10 | 1 | 75.628 | 105.420 | 12.29 | 0 | Live `bge-m3:latest` warm |
| `embedding_bge_m3_1024d` | concurrent_4x12 | 12 | 4 | 209.107 | 229.165 | 18.11 | 0 | Wall time `0.663s` |
| `hosted_llm_structuring` | **BLOCKED** | 0 | 0 | **BLOCKED** | **BLOCKED** | **BLOCKED** | `HTTP_401` | Gateway `:20128` `invalid_api_key` |

## 2. `VK-PERF-02` — Kiểm thử đồng thời >= 10 jobs (`Day6ConcurrencyAndRecoveryPostgresTest`)
- Chạy **12 distinct `MATCH` jobs** đồng thời bằng `ExecutorService` + `CountDownLatch(1)`, kèm **4 concurrent duplicate enqueues** trên cùng `entity_id` đầu tiên, sau đó 4 worker claim & complete song song trên `midcv_disposable_test`:
  - `uniqueJobs=12`, `claimed=12`, `0` duplicate jobs, `0` lost jobs, `12/12` đạt `state='SUCCEEDED'`.
  - Tổng thời gian thực thi (enqueue + duplicate contention + 4-worker claim + complete): **`880 ms`**.

## 3. `VK-RECOVERY-01` — Phục hồi lỗi & Lease hết hạn
- `AsyncPipelineReliabilityTest`: **9/9 PASS** (transient retries, fail-fast HTTP 401/validation, idempotent dispatch).
- `Day6ConcurrencyAndRecoveryPostgresTest.expiredLeaseRecoveryAndBoundedRetries`: **PASS**:
  - Job kẹt `RUNNING` với `lease_until < now()` (`attempts=1`) được `JobQueue.claim()` thu hồi về `QUEUED/RETRY_BACKOFF` (`error_code='WORKER_LEASE_EXPIRED'`), sau đó worker mới claim và hoàn tất `SUCCEEDED`.
  - Job vượt ngưỡng (`attempts=3`, `lease_until < now()`) chuyển dứt khoát sang `FAILED` (`WORKER_LEASE_EXPIRED`), không lặp vô hạn.
- AI Worker `test_failure_resilience.py` + `test_idempotency_lifecycle.py`: **4/4 PASS**.
