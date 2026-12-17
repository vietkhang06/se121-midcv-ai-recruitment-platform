# GK tiếp nhận H4 A/B từ Việt Khang — 16/12/2026

Áp dụng [prompt tiếp nhận](../PROMPT_TIEP_NHAN_VK_H4_A_B_GK_DATA_MATCH_20261216.md). Hai ZIP nguồn được lưu nguyên bytes tại [`docs/handoff/vk-h4-20261216/`](../docs/handoff/vk-h4-20261216/). Không sửa nhãn, per-case hay raw VK; script kiểm độc lập [verify_vk_h4_b_independent.py](verify_vk_h4_b_independent.py). Checkout GK hiện tại HEAD `6795e8ed27d1a7c8a52c54147e1d7fdda6a5c36f`, diff sẵn có không bị ghi đè.

## Gate A — GK-DATA-04

| Kiểm chứng | Kết quả |
|---|---|
| ZIP `VK_H4_A_DELIVERY.zip` | SHA-256 `A0B3242E62D278C35BDF2B8CAA48540131C617A6959B099750AD218D7629B1CC`; 12/12 mục SHA256SUMS khớp |
| ZIP nguồn GK | SHA-256 `AC5E8E6C47D5EA226ABADB19B4001F7AB0251AB2D99434C606D1904A99604F54`, khớp manifest A |
| `validate_review.py --packet-only` | exit 0 trên bản giải nén riêng |
| `python A/validate_provisional.py <source-root>` | exit 0: `PROVISIONAL_STRUCTURE_OK`, 42 nguồn, 120 cặp, schema/snippet/canonical/split/hash khớp |
| Cấu trúc | 30 CV, 12 JD, 42 extraction records, 120 cặp duy nhất; calibration 30/evaluation 90; relevant threshold ≥2; relevance 0=54, 1=41, 2=7, 3=18 |
| Canonical | `canonical_extraction.json` bằng `labels_vk.json`; `canonical_ranking.json` bằng `ranking_labels_vk.json` theo validator; dataset ID `91c39637c6a0150897c5a26caadefecab685342322723c81aba5654db6d9764f` |

**Trạng thái `GK-DATA-04`: `DONE_PROVISIONAL` cho tiếp nhận/nạp kỹ thuật; hết BLOCKED thiếu file. `DONE_OFFICIAL` vẫn OPEN.** Metadata ghi `VK_SINGLE_SOURCE_PROVISIONAL`, `VK_AGENT_ASSISTED`, không có người review độc lập hay attestation. Validator human review trả exit 2 với 8 lỗi attestation đã khai báo; đây là giới hạn nguồn, không phải lỗi thiếu artifact. Bộ nguồn là synthetic tiếng Anh; split theo JD và dùng lại CV giữa split, không gọi là human gold hay đánh giá CV-held-out. `VK_DIRECT_APPLY_DELIVERY.md` của A ghi B NOT_RUN là trạng thái lịch sử lúc A được tạo; gói B mới dưới đây thay thế trạng thái đó.

## Gate B — GK-MATCH-04

| Kiểm chứng | Kết quả |
|---|---|
| ZIP `VK_H4_B_DELIVERY.zip` | SHA-256 `993A7A52733C62BAF3D7A0E68C6833897323F05842F9D1E363E7DD741F2D73EF`; 65/65 mục SHA256SUMS khớp |
| Run | `VK-H4-B-20261216`, revision VK `6142985e2317abe69cd19d4fcda624d3d71aa298`, Flyway V57, DB QA `midcv_h4_test`, Backend :8098, Worker :8007, hosted model `ag/gemini-3.8-flash-tiered`, embedding `bge-m3:latest` |
| `recompute.py` | exit 0: `RECALC_OK 120 528 30` |
| `recompute_extraction.py` | exit 0: `EXTRACTION_RECALC_ALL_OK 70` |
| `validate_run.py` | exit 0 trên bản sao vì script ghi `DB_API_VALIDATION.json`: 120 submit HTTP 201, 120 score API/DB khớp, 120 inspection ghim CV/JD version khớp, mỗi đơn một snapshot; quyền ranking 401/403/200 đúng |
| Script GK độc lập | exit 0: raw API ranking ↔ `per_case.csv` ↔ DB snapshot ↔ inspection khớp 120/120 ID/score/version/status; 42/42 extraction HTTP 200, 120/120 PGVECTOR_READY theo manifest/raw |
| Extraction | TP=480, FP=0, FN=42; Micro F1 = `0.9580838323353293` |

Metric **evaluation split, locked score-only order** tính lại đúng VK: P@3 `0.6666666667`, P@5 `0.4444444444`, NDCG@3 `0.9926751612`, NDCG@5 `0.9931454182`. Đó là thứ tự benchmark tự sắp theo `score DESC, CV ID ASC`, **không phải thứ tự API sản phẩm**. Nếu tính theo `server_rank` API, P@3/5 không đổi và NDCG@3/5 đều `1.0` trên evaluation. Cả hai phải được giữ với tên rõ ràng, không thay số trong ZIP VK.

### Bốn vị trí lệch cần đính chính

| JD/CV | Score | API rank | Score-only rank | Required missing |
|---|---:|---:|---:|---:|
| JD-MARKETING-02 / CV-MARKETING-01 | 72.17 | 2 | 1 | 1 |
| JD-MARKETING-02 / CV-MARKETING-02 | 64.31 | 1 | 2 | 0 |
| JD-MARKETING-03 / CV-MARKETING-01 | 56.78 | 3 | 2 | 2 |
| JD-MARKETING-03 / CV-MARKETING-10 | 55.99 | 2 | 3 | 0 |

Không có nhóm score hòa cùng JD (`TIE_SCORE_GROUPS=0`). Đây là khác biệt **quy tắc sort**, không phải tie-break: Backend `CandidateRankingService`/`MatchResultRepository` ưu tiên `requiredSkillsMissing ASC`, rồi `overallScore DESC`. Raw API/DB và bản code GK hiện tại nhất quán điểm; diễn giải “4 tie-break” trong handoff VK cần sửa bằng addendum. Gói ghi 134 MATCH jobs thành công cho 120 đơn nhưng không có row-level processing-job export, nên chưa kết luận 14 job bổ sung là retry/rescore; 120 application ID và snapshot vẫn duy nhất. GitHub inactive 120/120, ablation không đo tác động GitHub có thật.

### Đối chiếu FE và trạng thái task

Run VK QA đã dừng; ZIP B không có DB dump. Một H4 application ID mẫu `085c9b8a-6bd7-464d-beb4-d9b12f9f09a7` có **0** dòng trong DB `airecruit_db` hiện chạy trên :8080. Revision engine/parser hiện tại cũng khác các hash trong RUN_MANIFEST, nên không được dùng FE :3000/:8080 để tuyên bố đã kiểm đúng 120 case H4. Trên pilot QA riêng của GK, `gk-h4-fe-current-pilot-live.spec.ts` PASS 1/1: FE ranking hiện đúng thứ tự và ID từ Backend live cho 4 application AI eligible. Đây là kiểm contract FE hiện tại, **không thay thế** đối chiếu FE cùng run H4.

**Trạng thái `GK-MATCH-04`: `PARTIAL/UNBLOCKED`, không còn BLOCKED do thiếu canonical/benchmark.** Đã đạt CSV↔raw API↔DB↔inspection offline 120/120 và kiểm FE pilot hiện tại. Chưa đạt cùng-case H4 CSV→API→DB→FE; cần hoặc mở lại đúng QA run/DB snapshot rồi chụp ranking/detail, hoặc chốt bằng văn bản rằng offline raw API+DB và FE pilot contract đủ thay thế. Đồng thời cần sửa mô tả score-only vs API-order và audit 134 MATCH nếu muốn khẳng định điều phối hàng đợi.

## Lệnh tái kiểm và giới hạn

```powershell
python docs/handoff/vk-h4-20261216/A/validate_provisional.py 'D:\Personal\Downloads\SE121_H4_INTAKE_20261216\source\SE121_REVIEW_DOC_LAP_20261208'
python docs/handoff/vk-h4-20261216/B/recompute.py docs/handoff/vk-h4-20261216/B
python docs/handoff/vk-h4-20261216/B/recompute_extraction.py docs/handoff/vk-h4-20261216/B
python reports/verify_vk_h4_b_independent.py docs/handoff/vk-h4-20261216/B
```

`validate_run.py` phải chạy trên **bản sao B** để không thay hash file `DB_API_VALIDATION.json` gốc. ZIP gốc và bản giải nén A/B trong project chỉ để tra cứu; mọi số liệu nghiên cứu phải ghi provisional và chỉ rõ 42/120 synthetic source, 30/90 split, 0 GitHub active, khác biệt API-order.
