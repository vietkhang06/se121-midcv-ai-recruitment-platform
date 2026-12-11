# H4 Request & H6 Integration Readiness Handoff (Cho Gia Khang)

- **Ngày cập nhật:** 2026-12-09 (Asia/Ho_Chi_Minh)
- **Người bàn giao:** Việt Khang

## 1. Yêu cầu mở khóa H4 (`VK-DATA-01`)
Hiện `VK-DATA-01` và chỉ số AI chính thức (`VK-EVAL-03..06`) đang **`BLOCKED`** do thiếu dữ liệu đầu vào từ Gia Khang. Để Việt Khang gán nhãn độc lập `labels_vk.json` và đối soát:
1. **Raw sample format:** File JSON/JSONL chứa `case_id`, `type` (`JD` | `CV`), `industry`, `language`, `raw_text` (chưa kèm đáp án).
2. **Annotation fields:** `skills`, `required_preferred`, `experience_units`, `education`, `projects`, `certifications`, `evidence_grounding`.
3. **Relevance scale cho Ranking:** Thang `0..3` (`0`: không liên quan, `1`: liên quan thấp, `2`: phù hợp / relevant threshold, `3`: rất phù hợp).
4. **Data version & hash:** Yêu cầu đóng băng phiên bản split và SHA-256 sau khi Gia Khang đối soát xong `labels_vk.json` vs `labels_gk.json`.

## 2. H6 — Integration Readiness Checklist (`NOT_READY`)
- **Current Git revision:** `feat/midcv-hr-demo-ai-rescore-admin-ui` @ `dbcf6f74963d4bd20bee53ac864ce6a3905c7391` (+ local changes đã kiểm chứng).
- **Database / Pgvector:** PostgreSQL 16.15 + pgvector 0.8.6 UP, Flyway V1..V51 hợp lệ. Full pipeline `ApplicationAiHttpAcceptanceTest` **3/3 PASS** (`PGVECTOR_READY`, `bge-m3:latest` 1024d).
- **Backend Security & Session:** `VK-SEC-01` (**56/56 PASS**), `VK-SEC-02` (**32/32 PASS**), AI Worker security (**10/10 PASS**).
- **Scoring Version:** `PRODUCTION_BACKEND_MATCHING_ENGINE` (`PGVECTOR_COSINE_SIMILARITY`, `bge-m3:latest`, 1024-dim).
- **Blockers chặn H6 `READY`:**
  1. Hosted LLM gateway `http://localhost:20128/v1` (`ag/gemini-3.8-flash-tiered`) trả `HTTP 401 invalid_api_key` (`VK-PROVIDER-01`, `VK-JD-04`).
  2. Thiếu canonical dataset đã đối soát (`H4` / `VK-DATA-01`).
  3. Module boundary checker (`scripts/check_module_boundaries.py`) vẫn báo `7` repo accesses + `3` cyclic edges trên base commit.
