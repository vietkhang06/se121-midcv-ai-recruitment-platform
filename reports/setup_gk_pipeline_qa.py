"""Create isolated local QA accounts and one published JD for the live CV pipeline test."""

import json
import os
import re
import time
from pathlib import Path

import requests


API = "http://localhost:8080/api/v1"
MAILPIT = "http://localhost:8025/api/v1"
STAMP = str(time.time_ns())
PASSWORD = f"GkLive{STAMP}!"
session = requests.Session()


def call(method, url, expected, **kwargs):
    response = session.request(method, url, timeout=20, **kwargs)
    if response.status_code != expected:
        raise RuntimeError(f"{method} {url.split('?')[0]} returned {response.status_code}; expected {expected}")
    return response.json()["data"]


def register_and_verify(role):
    email = f"gk.pipeline.{role}.{STAMP}@example.test"
    data = {"email": email, "password": PASSWORD, "fullName": f"GK Pipeline {role} {STAMP}"}
    if role == "candidate":
        data["targetIndustry"] = "Technology"
    else:
        data["companyName"] = f"GK Pipeline Company {STAMP}"
    call("POST", f"{API}/auth/register/{role}", 201, json=data)
    token = None
    for _ in range(30):
        inbox = session.get(f"{MAILPIT}/messages?limit=200", timeout=10)
        inbox.raise_for_status()
        for message in inbox.json().get("messages", []):
            if any(item.get("Address", "").lower() == email for item in message.get("To", [])):
                detail = session.get(f"{MAILPIT}/message/{message['ID']}", timeout=10)
                detail.raise_for_status()
                match = re.search(r"verify-email\?token=([^\s&\"'<>]+)", detail.json().get("Text", ""))
                token = match.group(1) if match else None
                break
        if token:
            break
        time.sleep(0.5)
    if not token:
        raise RuntimeError(f"Verification mail not found for {role}")
    call("POST", f"{API}/auth/verify-email", 200, json={"token": token})
    login = call("POST", f"{API}/auth/login", 200, json={"email": email, "password": PASSWORD})
    return email, login["accessToken"]


candidate_email, candidate_token = register_and_verify("candidate")
hr_email, hr_token = register_and_verify("recruiter")
hr_headers = {"Authorization": f"Bearer {hr_token}"}
company = call("GET", f"{API}/recruiter/company", 200, headers=hr_headers)
assert company["verificationStatus"] == "PENDING"
admin = call("POST", f"{API}/auth/login", 200, json={
    "email": os.environ["ADMIN_INITIAL_EMAIL"],
    "password": os.environ["ADMIN_INITIAL_PASSWORD"],
})
admin_headers = {"Authorization": f"Bearer {admin['accessToken']}"}
approved = call("POST", f"{API}/admin/companies/{company['id']}/verification/approve", 200,
                headers=admin_headers, json={})
assert approved["verificationStatus"] == "VERIFIED"
draft = call("POST", f"{API}/jobs/draft", 201, headers=hr_headers, json={
    "title": f"GK Pipeline JD {STAMP}",
    "industry": "Technology",
    "seniority": "Mid-Level",
    "employmentType": "FULL_TIME",
    "location": "Toàn quốc",
    "description": "Java Spring Boot PostgreSQL backend developer, 2 years experience.",
    "vacancyCount": 1,
    "applicationDeadline": "2099-12-31",
    "requirements": [{"skillName": "Java", "type": "REQUIRED", "minYearsExp": 1}],
})
job_id = draft.get("id") or draft.get("jobId")
if not job_id:
    raise RuntimeError("Draft response contained no job ID")
published = call("POST", f"{API}/jobs/{job_id}/publish", 200, headers=hr_headers)
assert published["status"] == "PUBLISHED"
result = {
    "candidate_email": candidate_email, "candidate_password": PASSWORD,
    "hr_email": hr_email, "hr_password": PASSWORD,
    "job_id": job_id, "company_id": company["id"],
}
output = Path(os.environ["MIDCV_QA_OUTPUT_DIR"]) / "pipeline_qa_private.json"
output.write_text(json.dumps(result, indent=2), encoding="utf-8")
print(f"QA_READY company_id={company['id']} job_id={job_id} output={output}")
