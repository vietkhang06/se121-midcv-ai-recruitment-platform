# VK-DOC-02 — Chương Đánh giá Kỹ thuật (Technical Evaluation Chapter — DRAFT cho H4)

- **Trạng thái công bố:** **DRAFT / CHỜ MỞ KHÓA H4 & HOSTED LLM** — Không bịa hoặc công bố chỉ số Precision/Recall/F1/NDCG chính thức trên canonical dataset cho tới khi Gia Khang bàn giao raw samples & annotation guide (`VK-DATA-01`) và gateway `:20128` có API key hợp lệ (`VK-PROVIDER-01`).
- **Lưu ý diễn giải:** Điểm đối sánh (`S_overall`, `S_core`) phản ánh mức độ khớp có căn cứ giữa hồ sơ CV và mô tả công việc JD, **không phải xác suất ứng viên trúng tuyển hay thành công khi làm việc**. Độ trễ từng thành phần không đồng nghĩa độ trễ toàn pipeline end-to-end.

---

## 1. Phương pháp luận & Công thức Đánh giá Đã Đóng băng
- **Trích xuất thông tin (`VK-EVAL-03` — `compute_detailed_extraction_metrics`):**
  - Đo Precision, Recall, F1 theo Micro-average, Macro-average, từng trường (`skills`, `required_preferred`, `experience_units`, `education`, `projects`, `certifications`, `evidence_grounding`), từng ngành và từng ngôn ngữ.
  - Mọi ca lỗi định dạng / parse thất bại (`parse_failed=True`) **giữ nguyên trong mẫu số** (`tp=0, fp=0, fn=len(expected)`).
- **Xếp hạng ứng viên (`VK-EVAL-04` — `real_evaluator_adapter.py`):**
  - Ngưỡng liên quan: `ground_truth_relevance >= 2` (thang `0..3`).
  - Thứ tự Production Engine: `(pgvector_priority, required_skills_missing, -overall_score, -core_score, candidate_id)`.
  - Chính sách thiếu kết quả: `KEEP_IN_POOL_PENALIZED_LAST` (hoặc loại theo trạng thái `STALE_POLICY`/`INSUFFICIENT_DATA` được ghi rõ).
  - $\text{DCG}@K = \sum_{i=1}^{K} \frac{2^{\text{rel}_i} - 1}{\log_2(i+1)}$, $\text{NDCG}@K = \frac{\text{DCG}@K}{\text{IDCG}@K}$.
- **So sánh Baseline & GitHub Ablation (`VK-EVAL-05` — `compare_ranking_baselines`):**
  - So sánh 3 phương pháp (`exact_alias_matching`, `structured_only_matching`, `hybrid_semantic_matching`) + nhánh tách GitHub (`hybrid_without_github_ablation`) trên cùng tập đầu vào đóng băng.

---

## 2. Kết quả Tự kiểm thử & Đo đạc Thực tế Đã Xác minh
- **Evaluator Adapter Self-Tests (`pytest tests/test_real_evaluator_adapter.py tests/test_academic_evaluation.py -v`):** **9/9 PASS** (kiểm chứng tính tay DCG@3=`6.9165`, IDCG@3=`9.3928`, NDCG@3=`0.7364`; giữ ca malformed trong mẫu số; bounded polling + timeout).
- **Tính tất định 100 lần lặp (`VK-MATCH-02` — `MatchingDeterministicRepeatabilityTest`):** **100/100 runs** cho kết quả đồng nhất tuyệt đối (`S_core=86.86`, `S_github=100.00`, `S_overall=88.83`).
- **Pgvector Full Application Pipeline (`ApplicationAiHttpAcceptanceTest`):** **3/3 PASS** trên PostgreSQL 16.15 + `pgvector 0.8.6` với `bge-m3:latest` (1024d): đạt `PGVECTOR_READY`, `score=89.26`, đồng nhất giữa Candidate API và HR API.
- **Hiệu năng Thành phần (`VK-PERF-01` — `perf_measurements.csv`):**
  - `skill_normalization_batch8`: warm `p50=0.024 ms`, `p95=0.025 ms` (`41,365 req/s`).
  - `embedding_bge_m3_1024d` (live Ollama): cold `2,208.357 ms`; warm sequential (10 samples) `p50=75.628 ms`, `p95=105.420 ms` (`12.29 req/s`); concurrent (4 workers x 12) `p50=209.107 ms`, `p95=229.165 ms` (`18.11 req/s`, `0` lỗi).
  - `hosted_llm_structuring`: **BLOCKED** (`HTTP 401 invalid_api_key`).
- **Đồng thời & Phục hồi (`VK-PERF-02`, `VK-RECOVERY-01`):** `12` concurrent `MATCH` jobs + `4` duplicate enqueues -> `12/12` SUCCEEDED trong `880 ms`, `0` trùng; expired lease reclaim & fail-closed sau 3 attempts PASS.
- **Bảo mật (`VK-SEC-01..02`):** Backend `56/56` + `32/32` PASS; AI Worker `10/10` PASS.
- **Migration & Backup/Restore (`VK-DB-01..02`):** Flyway `V1..V51` (`FRESH` & `UPGRADE`) PASS; restore `pg_dump -Fc` + SHA-256 uploads khớp 100%.

---

## 3. Giới hạn & Phụ thuộc còn lại
1. Chưa công bố bảng F1/NDCG chính thức trên canonical dataset vì `VK-DATA-01` (`H4`) còn `BLOCKED`.
2. Chưa đo được latency thực của Hosted LLM gateway `:20128` vì `VK-PROVIDER-01` (`HTTP 401 invalid_api_key`).
3. `scripts/check_module_boundaries.py` còn báo `7` repo accesses + `3` cyclic edges trên base commit `dbcf6f7`.
