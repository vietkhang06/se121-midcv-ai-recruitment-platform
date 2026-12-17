"""Build one local, self-contained GK QA report with original screenshots embedded."""

from __future__ import annotations

import base64
import html
import json
import re
from datetime import datetime, timezone
from pathlib import Path


PROJECT = Path(__file__).resolve().parents[1]
ROOT = Path(r"D:\Personal\Downloads\SE121_GK_FULL_QA_20261216")
OUTPUT = ROOT / "SE121_GK_QA_42_TASKS_WITH_SCREENSHOTS_20261216.html"
MATRIX = PROJECT / "reports" / "GK_QA_TOAN_BO_08_14_20261216.md"
GUIDE = PROJECT / "docs" / "GK_QA_THU_CONG_VA_TU_DONG_08_14_20261216.md"

# Map every task to the fresh evidence section. A task may still be open when its
# sampled journey passes; the acceptance state is kept separate from test status.
TASK_GROUP = {
    "GK-FE-01":"EARLY", "GK-AI-01":"C", "GK-AI-02":"C", "GK-DATA-01":"H4", "GK-DATA-02":"H4",
    "GK-CV-01":"C_OCR", "GK-CV-02":"C", "GK-CV-03":"EARLY", "GK-CV-04":"EARLY", "GK-CV-05":"D", "GK-DATA-03":"H4",
    "GK-APPLY-01":"D", "GK-APPLY-02":"D", "GK-APPLY-03":"D", "GK-MATCH-01":"E", "GK-MATCH-02":"E", "GK-E2E-01":"C",
    "GK-AUTH-01":"A", "GK-HR-01":"A", "GK-JOB-01":"B", "GK-HR-02":"E", "GK-HR-03":"E", "GK-MATCH-03":"E", "GK-DATA-04":"H4",
    "GK-E2E-02":"C", "GK-E2E-03":"C_OCR", "GK-E2E-04":"D", "GK-SEC-01":"F", "GK-UI-01":"F", "GK-MATCH-04":"H4",
    "GK-FE-02":"EARLY", "GK-E2E-05":"D", "GK-UI-02":"F", "GK-DEMO-01":"G", "GK-DOC-01":"G", "GK-DOC-02":"G",
    "GK-REL-01":"G", "GK-DEMO-02":"G", "GK-DOC-03":"G", "GK-DEMO-03":"G", "GK-REL-02":"G", "GK-REL-03":"G",
}

GROUPS = {
    "BADGE": ("Kiểm thử 17 ca sau sửa GK-JOB-01", "01–03 tìm việc và JD, 04–08 ứng tuyển và CV, 09–15 HR và điểm, 16 GitHub PUBLIC_ONLY, 17 so sánh hai ứng viên."),
    "LIVE3": ("03, 16, 17 trên Chrome với API thật", "03 · GK-JOB-01 mở JD d47e36ba-a84a-41f2-b986-b1de94780699. Công ty trong DB VERIFIED nhưng JobResponse thiếu companyVerified nên FE thiếu huy hiệu. Test dừng tại đây trước bước kiểm yêu cầu. 16 · GK-MATCH-03 đăng nhập HR demo và mở đơn 84e02dbb-a09d-4d86-bc77-0ab9db50d7cb. Đối chiếu URL GitHub, ba ngôn ngữ và ba kho với inspection PUBLIC_ONLY. Đây là dữ liệu công khai đã lưu, chưa xác minh OAuth hay quét lại GitHub. 17 · GK-MATCH-01 mở ranking, chọn hai dòng khác tên rồi kiểm cả hai tên trong hộp so sánh. Không can thiệp phản hồi API."),
    "STABLE": ("Kiểm tra lại 01–17", "01–03 trang chủ, lọc tin và chi tiết JD. 04–08 đăng nhập Candidate, mở Apply, hồ sơ, CV và lịch sử đơn. 09–15 đăng nhập HR, kiểm công ty, JD, đơn, điểm từ API và giải thích. 03, 16 và 17 có dùng dữ liệu mô phỏng cho huy hiệu công ty, GitHub và so sánh."),
    "A": ("Account và HR onboarding", "Đăng ký/xác minh HR qua Mailpit, kiểm công ty PENDING/VERIFIED, publish JD; reset Candidate; Google/GitHub start và cancel. Gia Khang xác nhận PASS thủ công cả 4 bước gồm đăng nhập Google, đăng nhập GitHub, kiểm tra callback/role/dữ liệu tài khoản và đăng xuất rồi đăng nhập lại."),
    "B": ("JD và catalog", "Tạo/sửa/publish/đóng JD, kiểm dữ liệu public, tìm kiếm và các trường hợp bị chặn. Deadline quá khứ đã thử; ca hết hạn theo thời gian thật còn mở."),
    "C": ("CV, PDF pipeline và editor", "Upload PDF thật qua Worker tới confirm/matching. Rà thao tác editor và Quick Apply bằng fixture. Lượt đầu OCR bị SKIP do thiếu cờ, ca mở OCR FE FAIL vì account chưa có OCR CV."),
    "C_OCR": ("OCR thực tế và review FE", "Bật cờ OCR, upload ảnh tiếng Việt qua Worker, kiểm metadata và mở cùng CV trong Candidate editor. Đây là lượt sửa tiền điều kiện và chạy lại nhóm C."),
    "D": ("Apply, snapshot và phục hồi", "Kiểm file sai loại, duplicate, phiên cũ, retry mạng; version mới không đổi snapshot đã nộp; browser B thấy dữ liệu browser A."),
    "E": ("HR workspace, ranking và evidence", "Kiểm 101 đơn trên API/FE, HR decision/concurrent conflict, H4 pilot FE theo Backend hiện tại và inspection không bịa GitHub evidence."),
    "F": ("Bảo mật và responsive", "Kiểm role/tenant/direct object access, Admin reports và sáu màn ở 390/768/1440. Ảnh là dữ liệu QA thật; state matrix loading/empty/error/success toàn màn vẫn chưa đầy đủ."),
    "EARLY": ("Regression FE ngày 8–10", "Kiểm editor/upload lỗi/version/Quick Apply/application/recruiter bằng browser tests. Phần lớn dùng API fixture; không thay cho pipeline live."),
}


def esc(value: object) -> str:
    return html.escape(str(value), quote=True)


def flatten_suite(suite: dict):
    for spec in suite.get("specs", []):
        yield spec
    for child in suite.get("suites", []):
        yield from flatten_suite(child)


def image_html(path: Path, caption: str) -> str:
    encoded = base64.b64encode(path.read_bytes()).decode("ascii")
    uri = "data:image/png;base64," + encoded
    return (
        f'<figure><a href="{uri}" target="_blank" rel="noopener">'
        f'<img loading="lazy" src="{uri}" alt="{esc(caption)}"></a>'
        f'<figcaption>{esc(caption)}</figcaption></figure>'
    )


def group_html(name: str, directory: Path) -> tuple[str, dict]:
    result_file = directory / "results.json"
    if not result_file.exists():
        return f"<section><h2>{esc(name)}</h2><p>NOT_RUN: không có results.json.</p></section>", {}
    payload = json.loads(result_file.read_text(encoding="utf-8"))
    stats = payload.get("stats", {})
    title, process = GROUPS.get(name, (name, "Kiểm thử FE."))
    parts = [f'<section id="group-{esc(name)}"><h2>Nhóm {esc(name)} — {esc(title)}</h2>',
             f'<p><strong>Quy trình:</strong> {esc(process)}</p>',
             f'<p><strong>Playwright:</strong> {stats.get("expected", 0)} PASS, '
             f'{stats.get("unexpected", 0)} FAIL, {stats.get("skipped", 0)} SKIP. '
             f'Log: {esc(directory / "run.log")}</p>']
    used: set[Path] = set()
    for suite in payload.get("suites", []):
        for spec in flatten_suite(suite):
            for test in spec.get("tests", []):
                results = test.get("results", [])
                if not results:
                    continue
                latest = results[-1]
                status = latest.get("status", "unknown").upper()
                caption = f'{name}: {spec.get("title", "")}'
                parts.append(f'<details><summary><span class="{esc(status.lower())}">{esc(status)}</span> '
                             f'{esc(spec.get("title", ""))} ({latest.get("duration", 0) / 1000:.1f}s)</summary>')
                images = []
                for attachment in latest.get("attachments", []):
                    path_value = attachment.get("path")
                    if attachment.get("contentType") == "image/png" and path_value:
                        path = Path(path_value)
                        if path.exists():
                            images.append(path)
                            used.add(path.resolve())
                if images:
                    parts.extend(image_html(path, caption + " — " + path.name) for path in images)
                else:
                    parts.append("<p>Ca này không tạo ảnh FE; xem log/API result. Không dùng ảnh rỗng làm bằng chứng giao diện.</p>")
                parts.append("</details>")
    extras = [p for p in directory.rglob("*.png") if p.resolve() not in used]
    if extras:
        parts.append(f'<details><summary>{len(extras)} ảnh checkpoint bổ sung</summary>')
        parts.extend(image_html(p, f"{name}: {p.stem}") for p in sorted(extras))
        parts.append("</details>")
    parts.append("</section>")
    return "\n".join(parts), stats


def task_matrix() -> str:
    text = MATRIX.read_text(encoding="utf-8")
    rows = []
    for line in text.splitlines():
        if not re.match(r"^\| (08|09|10|11|12|13|14) \| GK-", line):
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if len(cells) < 4:
            continue
        day, code, prior_evidence, status = cells[:4]
        group = TASK_GROUP[code]
        link = f'<a href="#group-{group}">{esc(group)}: kiểm thử mới</a>' if group not in ("H4", "G") else f'<a href="#{group}">{esc(group)}: đối chiếu mới</a>'
        rows.append(f"<tr><td>{esc(day)}</td><td><code>{esc(code)}</code></td>"
                    f"<td>{esc(status)}</td><td>{link}<br>{esc(prior_evidence)}</td></tr>")
    if len(rows) != 42:
        raise ValueError(f"Expected 42 GK task rows, found {len(rows)}")
    return "\n".join(rows)


def main() -> None:
    current = ""
    folder = ROOT / "badge-final" / "group_STABLE"
    if (folder / "results.json").exists():
        current, latest = group_html("BADGE", folder)
        current = f"<section><h2>Sau sửa huy hiệu · {latest['expected']} PASS · {latest['unexpected']} FAIL · {latest['skipped']} SKIP</h2><p>Chrome chạy tuần tự với API thật. Ca 03 mở JD công ty VERIFIED, kiểm huy hiệu và yêu cầu ứng viên. Lượt đầu sau sửa đạt 16/17 do ca 14 chưa thấy hàng trong 5 giây. Lượt này chờ hàng tối đa 30 giây và giữ kiểm tra hạng, điểm. Các kết quả bên dưới nhóm BADGE là lịch sử.</p></section>" + current
    live, actual = group_html("LIVE3", ROOT / "group_LIVE3")
    stable, counts = group_html("STABLE", ROOT / "retest" / "group_STABLE")
    if sum(counts[k] for k in ("expected","unexpected","skipped","flaky")) != 17:
        raise ValueError("Incomplete retest")
    sections = []
    stats = {}
    for name in ("A", "B", "C", "C_OCR", "D", "E", "F", "EARLY"):
        section, counts = group_html(name, ROOT / f"group_{name}")
        sections.append(section)
        stats[name] = counts
    total_pass = sum(value.get("expected", 0) for value in stats.values())
    total_fail = sum(value.get("unexpected", 0) for value in stats.values())
    total_skip = sum(value.get("skipped", 0) for value in stats.values())
    screenshot_count = sum(1 for p in ROOT.glob("group_*/**/*.png") if p.is_file())
    guide_text = GUIDE.read_text(encoding="utf-8")
    manual_steps = guide_text.split("## 2. Phần chạy lệnh tối ưu", 1)[0]
    title = "SE121 — GK QA 42 tasks — 16/12/2026"
    output = f"""<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title}</title>
<style>body{{font:16px/1.55 system-ui,sans-serif;background:#f7f9fc;color:#1b2a40;margin:0 auto;padding:28px;max-width:1100px}}h1,h2{{line-height:1.2}}section{{background:white;padding:22px;margin:22px 0;border:1px solid #d8e1ec;border-radius:12px}}.meta{{background:#e9f2ff;padding:14px;border-radius:10px}}table{{border-collapse:collapse;width:100%;font-size:13px}}th,td{{border:1px solid #d8e1ec;padding:7px;vertical-align:top;text-align:left}}th{{background:#eaf0f8}}details{{border-top:1px solid #d8e1ec;padding:10px 0}}summary{{cursor:pointer;font-weight:600}}figure{{margin:14px 0;padding:10px;border:1px solid #d8e1ec;border-radius:8px}}img{{max-width:100%;height:auto;display:block;margin:auto}}figcaption{{font-size:13px;color:#526174;margin-top:7px;overflow-wrap:anywhere}}.passed{{color:#11753c}}.failed{{color:#b42318}}.skipped{{color:#8a5b00}}code{{overflow-wrap:anywhere}}.warn{{background:#fff4df;border-left:4px solid #e09a22;padding:12px}}</style></head><body>
<h1>{title}</h1><div class="meta"><p><strong>Thời điểm tạo:</strong> {esc(datetime.now(timezone.utc).isoformat())} UTC. <strong>Checkout:</strong> {esc(PROJECT)}. <strong>HEAD ban đầu:</strong> 6795e8e, working tree có diff chưa commit.</p>
</div>{current}<section><h2>Lượt LIVE3 trước sửa · {actual["expected"]} PASS · {actual["unexpected"]} FAIL · {actual["skipped"]} SKIP</h2><p>Ba ca này thay thế kết quả mô phỏng tương ứng bên dưới. Các ca khác chưa chạy lại trong lượt này.</p></section>{live}<section><h2>Lịch sử kiểm thử có mô phỏng</h2><p>{counts["expected"]} PASS · {counts["unexpected"]} FAIL · {counts["skipped"]} SKIP. Ca 17 trước đây có thể qua khi thiếu nút, nay phải thấy cả hai ứng viên. Lần thử 3 worker gặp timeout nên chạy lại tuần tự. Các nhóm khác giữ bằng chứng cũ. Lượt tuần tự đầu đạt 14/17. Sau đó ca 03 đặt cờ xác thực trong phản hồi thử vì JD thật thiếu huy hiệu, ca 04 kiểm CV được chọn và nút nộp, ca 12 tìm liên kết theo URL thay vì cấu trúc bảng.</p><p>01–03 GK-FE-01, GK-JOB-01 · 04 GK-APPLY-01 · 05–07 GK-CV-01/03 · 08 GK-APPLY-03 · 09–10 GK-HR-01 · 11–12 GK-JOB-01 · 13 GK-HR-02 · 14–17 GK-MATCH-01/02/03. Trang hồ sơ hiện chuyển quản lý kỹ năng sang CV. Các ca này chưa xác nhận bố cục ba cột, ẩn thông tin liên hệ hoặc GitHub live. Mức nghiệm thu task giữ như ma trận bên dưới.</p></section>{stable}
<div class="meta"><p><strong>Lịch sử trước sửa:</strong> {total_pass} PASS, {total_fail} FAIL, {total_skip} SKIP trên các lượt chạy. Cặp FAIL/SKIP OCR ở nhóm C được chạy lại PASS trong C_OCR; giữ lịch sử lần đầu. Nhóm A Playwright JSON 4 PASS dù wrapper PowerShell đầu tiên trả exit 1 do cảnh báo màu Node.</p></div>
<section><h2>Cách đọc kết quả</h2><p>Mỗi nhóm ghi chức năng, quy trình, kết quả và ảnh ở các checkpoint. Bấm tên test để mở ảnh; ảnh nhấp được để phóng to. Ảnh là screenshot gốc của browser automation trên máy này, nhúng trực tiếp nên HTML hoạt động không cần thư mục đi kèm. Test dùng fixture chỉ chứng minh FE/contract. Những task đòi hỏi người review thật, benchmark cùng run hoặc video/release vẫn còn OPEN.</p>
<p class="warn"><strong>Giới hạn quan trọng:</strong> H4 A là VK_SINGLE_SOURCE_PROVISIONAL; H4 B không có DB snapshot để xem đúng 120 case trên FE hiện tại. Gói H4 không có GitHub active. Backend full suite cần đọc kết quả riêng; không suy PASS từ các nhóm browser.</p></section>
<section><h2>Kiểm tra mã nguồn và dịch vụ</h2><p>Frontend: 81/81 contract PASS; typecheck, lint, build PASS. AI Worker: 264 test PASS, 1 warning. Backend: 649 test, 0 lỗi, 53 skip, BUILD SUCCESS trên DB QA riêng; lần chạy trước thiếu cấu hình DB đúng cổng được giữ log để truy vết. FE, Backend, Worker trả HTTP 200 ở endpoint kiểm tra. Bằng chứng: các log trong thư mục {esc(ROOT)}.</p><p>Khôi phục DB QA: pg_dump dạng custom, SHA-256 C0C13CEFF9761D30A461D55512710D6D0612F20054049422CCDF1AF1F3B2AF90, pg_restore thành công trên DB mới, 79/79 bảng. Đây là kiểm tra trên bản sao QA; runbook production/VK và diễn tập rollback release vẫn cần duyệt.</p></section>
<section><h2>Lịch sử 17 lượt browser chưa đạt trước sửa</h2><p>Nhóm C có 1 FAIL và 1 SKIP do lần đầu chưa bật cờ OCR và Candidate chưa có CV OCR; sau khi upload ảnh OCR thật, nhóm C_OCR chạy lại 2/2 PASS. Nhóm EARLY có 16 FAIL/TIMEOUT, đều thuộc <code>e2e-stabilization.spec.ts</code>: suite cũ gắn token giả và đòi các headline/mock record cũ như “Đối Sánh JD &amp; Hồ Sơ”, trong khi trang hiện tại hiển thị “Tìm việc làm phù hợp với năng lực của bạn”. 32 ca EARLY khác PASS. Đã cập nhật suite và chạy lại riêng ở đầu báo cáo; không xem đó là bằng chứng 16 chức năng live bị hỏng, cũng không gọi toàn bộ hồi quy là PASS. Ảnh lỗi và error context nằm trong nhóm EARLY.</p></section>
<section><h2>Kịch bản thao tác để đối chiếu thủ công</h2><p>Toàn bộ thứ tự A→G của tài liệu QA gốc được chép dưới đây để so ảnh với thao tác và expected. Với bước chưa có tiền điều kiện, đọc trạng thái OPEN ở ma trận 42 task.</p><details><summary>Mở quy trình A→G đầy đủ</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">{esc(manual_steps)}</pre></details></section>
<section id="H4"><h2>H4 — dataset và benchmark</h2><p>Kiểm SHA ZIP A/B khớp; validator A PROVISIONAL_STRUCTURE_OK với 42 tài liệu/120 cặp. Tính độc lập từ raw B: extraction 70 trường, Micro F1 0,95808; 120/120 inspection API–DB khớp; P@3 0,6667, P@5 0,4444, NDCG@3 0,992675, NDCG@5 0,993145. 4 vị trí thứ hạng khác locked order, không có nhóm score bằng nhau. FE pilot hiện tại PASS nhưng chưa có cùng DB/revision với đúng run VK. Bộ nhãn vẫn VK_SINGLE_SOURCE_PROVISIONAL, chưa có human attestation độc lập. GK-DATA-04 = DONE_PROVISIONAL; GK-MATCH-04 = PARTIAL/UNBLOCKED. Log: {esc(ROOT / 'h4_validation.log')}.</p></section>
<section id="G"><h2>G — tài liệu, demo và release</h2><p>Đã đọc runbook VK, manifest release VK và tài liệu dự án. Runbook là revision ngày 09/12; manifest là integrated candidate ngày 11/12, khác HEAD hiện tại và còn ghi H4 BLOCKED. Đã chạy backup/restore trên DB QA mới và lưu hash/log. Chưa có dry-run demo 8–12 phút với account mới xuyên suốt, video, VK review cuối, acceptance matrix release cùng revision, hoặc ZIP phát hành được duyệt. Vì vậy GK-DEMO-01/02/03, GK-DOC-01/02/03, GK-REL-01/02/03 vẫn cần nghiệm thu; backup/restore mới chỉ là một phần của GK-REL-01.</p></section>
<section><h2>Ma trận đủ 42 task</h2><p>Mỗi hàng có liên kết tới nhóm bằng chứng mới và khoảng trống còn lại. Trạng thái là mức nghiệm thu toàn task, không tự nâng DONE chỉ vì một test mẫu PASS.</p>
<table><thead><tr><th>Ngày</th><th>Mã</th><th>Trạng thái task</th><th>Bằng chứng/khoảng trống</th></tr></thead><tbody>{task_matrix()}</tbody></table></section>
{''.join(sections)}
<section><h2>Điểm chưa hoàn tất</h2><ol><li>Không có human attestation độc lập cho nhãn H4; GK-DATA-04 chưa DONE_OFFICIAL.</li><li>GK-MATCH-04 có metric/API/DB 120/120 và FE pilot; chưa đối chiếu FE với đúng DB/revision run VK H4.</li><li>GitHub repo/snippet/confidence/recency và đủ năm nhóm gap trên dữ liệu live chưa kiểm đủ.</li><li>Ma trận IT có/không GitHub, non-IT, OCR từ account mới tới HR decision; lỗi AI timeout/schema/session; bốn trạng thái trên cả sáu màn còn thiếu.</li><li>Ngày 14: runbook backup/restore, báo cáo cuối, video 8–12 phút, release matrix và ZIP cần bằng chứng cùng revision và review VK. Các mục này không được suy DONE từ ảnh browser.</li></ol></section>
<footer><p>Báo cáo được tạo tại máy Gia Khang, không chứa mật khẩu/token thô. Raw Playwright JSON, trace và log nằm ngoài HTML tại {esc(ROOT)}; không chia sẻ thư mục raw nếu chưa rà secrets/PII.</p></footer></body></html>"""
    OUTPUT.write_text(output, encoding="utf-8")
    print(f'REPORT={OUTPUT} bytes={OUTPUT.stat().st_size} screenshots={output.count("<img ")} pass={total_pass} fail={total_fail} skip={total_skip}')


if __name__ == "__main__":
    main()
