"""Exercise one H4 JD/CV pair through the real Backend and Worker in local QA."""

import json
import os
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

import requests


ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path(r"C:\Users\khang\Downloads\SE121_REVIEW_DOC_LAP_20261208")
OUT = ROOT / "docs" / "handoff" / "gk-h4-provisional"
PRIVATE = Path(r"D:\Personal\Downloads\SE121_GK_17_TASKS_RUN_20261216\pipeline_qa_private.json")
API = "http://127.0.0.1:8080/api/v1"
JD_ID, CV_ID = "JD-IT-02", "CV-IT-03"


def pdf_of(text):
    lines = [line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)") for line in text.splitlines()]
    stream = ("BT /F1 10 Tf 40 760 Td 13 TL " + " ".join(f"({line}) Tj T*" for line in lines) + " ET").encode("ascii")
    objects = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
               b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
               b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
               f"<< /Length {len(stream)} >>\nstream\n".encode() + stream + b"\nendstream"]
    data, offsets = bytearray(b"%PDF-1.4\n"), [0]
    for number, obj in enumerate(objects, 1):
        offsets.append(len(data))
        data += f"{number} 0 obj\n".encode() + obj + b"\nendobj\n"
    xref = len(data)
    data += f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode()
    for offset in offsets[1:]:
        data += f"{offset:010d} 00000 n \n".encode()
    data += f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return bytes(data)


def request(method, route, token=None, expected=200, **kwargs):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    response = requests.request(method, API + route, headers=headers, timeout=60, **kwargs)
    if response.status_code != expected:
        raise RuntimeError(f"{method} {route.split('?')[0]} HTTP {response.status_code}, expected {expected}")
    return response.json()["data"]


def main():
    qa = json.loads(PRIVATE.read_text(encoding="utf-8"))
    env = dict(line.split("=", 1) for line in (ROOT / ".env").read_text(encoding="utf-8").splitlines()
               if "=" in line and not line.lstrip().startswith("#"))
    admin = request("POST", "/auth/login", json={"email": env["ADMIN_INITIAL_EMAIL"].strip('"\''),
                                                   "password": env["ADMIN_INITIAL_PASSWORD"].strip('"\'')})["accessToken"]
    hr = request("POST", "/auth/login", json={"email": qa["hr_email"], "password": qa["hr_password"]})["accessToken"]
    candidate = request("POST", "/auth/login", json={"email": qa["candidate_email"], "password": qa["candidate_password"]})["accessToken"]
    raw_jd = (SOURCE / "raw" / f"{JD_ID}.txt").read_text(encoding="utf-8")
    raw_cv = (SOURCE / "raw" / f"{CV_ID}.txt").read_text(encoding="utf-8")
    title = raw_jd.splitlines()[0] + " GK H4 QA " + str(time.time_ns())
    draft = request("POST", "/jobs/draft", hr, 201, json={"title": title, "industry": "Technology",
        "seniority": "Mid-Level", "employmentType": "FULL_TIME", "location": "Ho Chi Minh City",
        "description": raw_jd, "vacancyCount": 1, "applicationDeadline": "2099-12-31",
        "requirements": [{"skillName": "React", "type": "REQUIRED", "minYearsExp": 2},
                         {"skillName": "JavaScript", "type": "REQUIRED", "minYearsExp": 0},
                         {"skillName": "CSS", "type": "PREFERRED", "minYearsExp": 0}]})
    job = draft["id"]
    request("POST", f"/jobs/{job}/publish", hr, json={})
    request("POST", f"/admin/companies/{qa['company_id']}/credits", admin,
            json={"requestId": str(uuid.uuid4()), "amount": 100, "reason": "GK H4 local QA benchmark, no payment"})
    request("POST", "/recruiter/services/purchase", hr,
            json={"requestId": str(uuid.uuid4()), "packageCode": "MID_MAX", "jobId": job})
    response = requests.post(API + "/candidate/cvs/upload", headers={"Authorization": f"Bearer {candidate}"},
        files={"file": (f"{CV_ID}.pdf", pdf_of(raw_cv), "application/pdf")},
        data={"title": f"GK H4 {CV_ID}", "targetIndustry": "Technology", "isDefault": "true"}, timeout=60)
    if response.status_code != 202:
        raise RuntimeError(f"CV upload HTTP {response.status_code}")
    cv = response.json()["data"].get("cvId")
    if not cv:
        raise RuntimeError("Upload response lacks cvId")
    state = None
    for _ in range(90):
        state = request("GET", f"/candidate/cvs/{cv}/processing-status", candidate)
        if state.get("status") in ("COMPLETED", "CONFIRMED"):
            break
        if state.get("status") == "FAILED":
            raise RuntimeError(f"CV pipeline failed: {state.get('errorCode')}")
        time.sleep(4)
    else:
        raise RuntimeError(f"CV pipeline timeout: {state.get('status')}")
    review = request("GET", f"/candidate/cvs/{cv}/review", candidate)
    draft_cv = request("GET", f"/candidate/cvs/{cv}/draft", candidate)
    request("PUT", f"/candidate/cvs/{cv}/draft", candidate, json={"title": draft_cv.get("title") or "GK H4 CV"})
    request("POST", f"/candidate/cvs/{cv}/confirm", candidate)
    application = request("POST", "/candidate/applications", candidate, 201,
                          json={"jobId": job, "cvId": cv, "aiAnalysisConsent": True})
    app_id = application["id"]
    ranking = None
    for _ in range(45):
        page = request("GET", f"/matching/jobs/{job}/rankings?page=0&size=100", hr)
        ranking = next((row for row in page.get("content", []) if row.get("applicationId") == app_id), None)
        if ranking and ranking.get("calculationStatus") == "PGVECTOR_READY":
            break
        time.sleep(4)
    OUT.mkdir(parents=True, exist_ok=True)
    result = {"mode": "REAL_LOCAL_BACKEND_WORKER_SINGLE_H4_PAIR_EXPLORATORY", "timestamp": datetime.now(timezone.utc).isoformat(),
              "jd_source_id": JD_ID, "cv_source_id": CV_ID, "job_id": job, "cv_id": cv, "application_id": app_id,
              "cv_raw_text_present": bool(review.get("rawText")), "cv_structured_present": bool(review.get("structured")),
              "application_ai_processing_status": application.get("aiProcessingStatus"), "ranking": ranking,
              "limitations": "One H4 source pair; PDF derivative of source TXT; no full 120-pair evaluation or independent human gold."}
    (OUT / "pilot_backend_pair_raw.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("PAIR_RESULT", JD_ID, CV_ID, "ranking", ranking.get("calculationStatus") if ranking else "absent")
    return 0 if ranking and ranking.get("calculationStatus") == "PGVECTOR_READY" else 1


if __name__ == "__main__":
    raise SystemExit(main())
