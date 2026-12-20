import httpx
from unittest.mock import Mock, patch

from app.config import settings
from app.services import provider_health as health


def test_local_alias_needs_real_inference_and_live_catalog(monkeypatch):
    url = "http://127.0.0.1:20128/v1"
    monkeypatch.setattr(settings, "LLM_PRIMARY_BASE_URL", url)
    monkeypatch.setattr(settings, "LLM_PRIMARY_API_KEY", "unit-test")
    monkeypatch.setattr(settings, "LLM_PRIMARY_MODEL", "test-alias")
    monkeypatch.setattr(settings, "LLM_PRIMARY_ENABLED", True)
    catalog = Mock(status_code=200)
    catalog.json.return_value = {"data": [{"id": "other"}]}
    with patch.object(health, "is_tcp_reachable", return_value=True), patch(
        "httpx.Client.get", return_value=catalog
    ) as get, patch.object(health.time, "monotonic", return_value=1000) as clock:
        assert not health.check_primary_provider()["reachable"]
        health.note_primary_chat_success(url, "test-alias")
        try:
            clock.return_value += health.INFERENCE_EVIDENCE_TTL_SECONDS + 1
            assert health.check_primary_provider()["verification"] == "LOCAL_ALIAS_INFERENCE"
            get.side_effect = httpx.ReadTimeout("test")
            assert not health.check_primary_provider()["reachable"]
            get.side_effect = None
            get.return_value = Mock(status_code=401)
            assert not health.check_primary_provider()["reachable"]
            get.return_value = catalog
            clock.return_value += health.LOCAL_ALIAS_TTL_SECONDS
            assert not health.check_primary_provider()["reachable"]
        finally:
            health.note_primary_chat_failure(url, "test-alias")
