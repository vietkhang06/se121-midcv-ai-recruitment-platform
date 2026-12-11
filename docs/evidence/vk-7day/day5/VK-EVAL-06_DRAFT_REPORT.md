# VK-EVAL-06 — Reproducible AI Evaluation Technical Report (DRAFT / BLOCKED FOR OFFICIAL BENCHMARK)

- **Trạng thái:** **DRAFT** — Chưa công bố chỉ số chính thức vì:
  1. `VK-DATA-01` (**`BLOCKED`**): Chưa có canonical dataset đã đối soát & đóng băng hash từ Gia Khang (`H4`).
  2. `VK-PROVIDER-01` (**`BLOCKED`**): Hosted LLM gateway `http://localhost:20128/v1` (`ag/gemini-3.8-flash-tiered`) trả `HTTP 401 invalid_api_key`.
- **Revision:** `dbcf6f74963d4bd20bee53ac864ce6a3905c7391` (`feat/midcv-hr-demo-ai-rescore-admin-ui`)
- **Embedding Model đã xác minh:** `bge-m3:latest` (1024 chiều) trên Pgvector 0.8.6 / PostgreSQL 16.15.

## 1. Mục tiêu & Phạm vi
Đánh giá chất lượng trích xuất thông tin (JD/CV), khả năng xếp hạng ứng viên theo thứ tự thực tế của Production Matching Engine (`MatchingEngineService` + `CandidateRankingService`) và so sánh baseline trên cùng tập đầu vào đóng băng.

## 2. Định nghĩa Metric đã đóng băng (`VK-EVAL-03`, `VK-EVAL-04`)
- **Extraction (`compute_detailed_extraction_metrics`):**
  - Precision, Recall, F1 cho từng trường (`skills`, `required_preferred`, `experience_units`, `education`, `projects`, `certifications`, `evidence_grounding`), theo ngành (`per_industry`) và theo ngôn ngữ (`per_language`), cùng Micro-average và Macro-average.
  - **Quy tắc mẫu số:** Toàn bộ output lỗi format / parse thất bại (`parse_failed=True`) **được giữ nguyên trong mẫu số** (`tp=0, fp=0, fn=len(expected)`), không loại bỏ ca khó.
- **Ranking (`real_evaluator_adapter.py`):**
  - **Relevance threshold:** `ground_truth_relevance >= 2` (trên thang `0..3`).
  - **Tie-breaking & thứ tự Production:** `(pgvector_priority, required_skills_missing, -overall_score, -core_score, candidate_id)`.
  - **Missing-result policy:** `KEEP_IN_POOL_PENALIZED_LAST` (hoặc loại `STALE_POLICY`/`INSUFFICIENT_DATA` theo cấu hình từng bài kiểm tra).
  - Công thức: $\text{DCG}@K = \sum_{i=1}^{K} \frac{2^{\text{rel}_i} - 1}{\log_2(i+1)}$, $\text{NDCG}@K = \frac{\text{DCG}@K}{\text{IDCG}@K}$.

## 3. Loại bỏ mô phỏng giả lập (`VK-EVAL-02`)
- Đã xóa bỏ logic xếp hạng giả lập `0.60 * skill + 0.40 * exp`, `github_score = 88.0`, và `overall_score - (req_missing * 30.0)` khỏi `ai-worker/app/evaluation/eval_runner.py`.
- `eval_runner.py` và `real_evaluator_adapter.py` sử dụng `evaluate_from_backend_ranking` + `poll_backend_ranking_until_ready` (bounded polling, stable IDs, explicit timeout).

## 4. Kết quả tự kiểm thử công thức & Adapter (Fixture-based Self-Tests)
- `pytest tests/test_real_evaluator_adapter.py tests/test_academic_evaluation.py -v`: **9/9 PASS**
  - Xác minh thủ công DCG@3 = `6.9165`, IDCG@3 = `9.3928`, NDCG@3 = `0.7364`.
  - Xác minh giữ ca `parse_failed=True` trong mẫu số (`tp=8, fn=3 -> P=1.0, R=0.7273`).
  - Xác minh bounded polling dừng đúng số lần thử khi timeout hoặc khi đủ `PGVECTOR_READY`.
  - Xác minh `compare_ranking_baselines` cho 3 phương pháp (`exact_alias_matching`, `structured_only_matching`, `hybrid_semantic_matching`) + `hybrid_without_github_ablation`.
- **Live Pgvector Full Application Pipeline (`ApplicationAiHttpAcceptanceTest`):**
  - `3/3 PASS` trên PostgreSQL thật (`bge-m3:latest` 1024d): `PGVECTOR_READY`, `score=89.26`, đồng nhất giữa HR và Candidate API.

## 5. Lệnh tái lập
```powershell
cd ai-worker
.\.venv\Scripts\python.exe -m pytest tests/test_real_evaluator_adapter.py tests/test_academic_evaluation.py -v
```
*(Chưa công bố bảng điểm F1/NDCG chính thức trên canonical dataset cho tới khi mở khóa `H4` và `VK-PROVIDER-01`.)*
