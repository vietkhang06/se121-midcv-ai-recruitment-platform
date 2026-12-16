"""Seed one isolated Standard-package job with 101 real API applications for GK-HR-02.

Credentials are read from a private JSON path in GK_QA_TENANT_JSON. No secrets are printed.
Progress and generated IDs are saved only to GK_QA_OUTPUT_JSON outside the repository.
"""

import json
import os
import re
import time
from pathlib import Path

import requests

API = "http://localhost:8080/api/v1"
MAIL = "http://localhost:8025/api/v1"
tenant = json.loads(Path(os.environ["GK_QA_TENANT_JSON"]).read_text(encoding="utf-8"))
output = Path(os.environ["GK_QA_OUTPUT_JSON"])
session = requests.Session()
stamp = str(time.time_ns())


def call(method, path, expected, **kwargs):
    response = session.request(method, f"{API}{path}", timeout=30, **kwargs)
    if response.status_code != expected:
        raise RuntimeError(f"{method} {path}: HTTP {response.status_code}, expected {expected}")
    return response.json().get("data")


hr = call("POST", "/auth/login", 200, json={"email": tenant["hr_email"], "password": tenant["hr_password"]})
hr_headers = {"Authorization": f"Bearer {hr['accessToken']}"}
job = call("POST", "/jobs/draft", 201, headers=hr_headers, json={
    "title": f"GK HR Pagination QA {stamp}", "industry": "Technology",
    "seniority": "Mid-Level", "employmentType": "FULL_TIME", "location": "Toàn quốc",
    "description": "Isolated UI pagination QA job requiring Python and data analysis.",
    "vacancyCount": 120, "applicationDeadline": "2099-12-31",
    "requirements": [{"skillName": "Python", "type": "REQUIRED", "minYearsExp": 1}],
})
job_id = job.get("id") or job.get("jobId")
call("POST", f"/jobs/{job_id}/publish", 200, headers=hr_headers)
state = {"job_id": job_id, "created": 0, "application_ids": []}
output.write_text(json.dumps(state), encoding="utf-8")

for index in range(101):
    email = f"gk.page.{stamp}.{index}@example.test"
    password = f"GkPage{stamp}{index}!"
    call("POST", "/auth/register/candidate", 201, json={
        "email": email, "password": password, "fullName": f"GK Page Candidate {index:03d}",
        "targetIndustry": "Technology",
    })
    token = None
    for _ in range(20):
        inbox = session.get(f"{MAIL}/messages?limit=200", timeout=15).json()
        item = next((m for m in inbox.get("messages", []) if any(
            r.get("Address", "").lower() == email for r in m.get("To", []))), None)
        if item:
            text = session.get(f"{MAIL}/message/{item['ID']}", timeout=15).json().get("Text", "")
            match = re.search(r"verify-email\?token=([^\s&\"'<>]+)", text)
            token = match.group(1) if match else None
        if token:
            break
        time.sleep(0.25)
    if not token:
        raise RuntimeError(f"Verification mail missing at index {index}")
    call("POST", "/auth/verify-email", 200, json={"token": token})
    candidate = call("POST", "/auth/login", 200, json={"email": email, "password": password})
    headers = {"Authorization": f"Bearer {candidate['accessToken']}"}
    cv = call("POST", "/candidate/cvs", 201, headers=headers, json={
        "title": f"GK Page CV {index:03d}", "creationPath": "BUILDER",
        "targetIndustry": "Technology", "rawText": "Python data analysis PostgreSQL, two years experience.",
    })
    cv_id = cv.get("id") or cv.get("cvId")
    call("PUT", f"/candidate/cvs/{cv_id}/draft", 200, headers=headers, json={
        "summary": {"content": "Python data analysis PostgreSQL, two years experience."},
    })
    call("POST", f"/candidate/cvs/{cv_id}/confirm", 200, headers=headers)
    application = call("POST", "/candidate/applications", 201, headers=headers, json={"jobId": job_id, "cvId": cv_id})
    state["application_ids"].append(application.get("id") or application.get("applicationId"))
    state["created"] = index + 1
    output.write_text(json.dumps(state), encoding="utf-8")
    if (index + 1) % 10 == 0 or index == 100:
        print(f"Created {index + 1}/101 applications for isolated QA job", flush=True)

print(f"QA_READY job_id={job_id} count={state['created']} output={output}")
