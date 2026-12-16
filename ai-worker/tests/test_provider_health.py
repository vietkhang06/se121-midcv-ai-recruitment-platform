import pytest
import time
from unittest.mock import patch, Mock
from fastapi.testclient import TestClient

from app.main import app
from app.config import settings
from app.services.tesseract_runtime import tesseract_runtime
from app.services.provider_health import (
    is_tcp_reachable,
    check_primary_provider,
    get_llm_providers_health,
    note_primary_chat_success,
    note_primary_chat_failure,
)


def test_is_tcp_reachable_invalid_or_closed_port():
    # Loopback port 1 is almost certainly closed
    assert is_tcp_reachable("http://127.0.0.1:1", timeout=0.1) is False
    assert is_tcp_reachable("", timeout=0.1) is False


def test_provider_health_ttl_caching():
    # Force refresh first
    res1 = get_llm_providers_health(force_refresh=True)
    t0 = time.time()

    # Immediate second call should be cached and return identical reference
    res2 = get_llm_providers_health(force_refresh=False)
    assert res1 is res2

    # Verify that during rapid polling, cached results are returned instantly
    start = time.perf_counter()
    for _ in range(50):
        get_llm_providers_health(force_refresh=False)
    elapsed = time.perf_counter() - start
    assert elapsed < 0.05, f"Cached provider checks should be sub-millisecond, took {elapsed}s"


def test_check_primary_provider_model_resolution(monkeypatch):
    # Unit test must not depend on developer secrets or local .env values.
    monkeypatch.setattr(settings, "LLM_PRIMARY_ENABLED", True)
    monkeypatch.setattr(settings, "LLM_PRIMARY_BASE_URL", "http://127.0.0.1:20128/v1")
    monkeypatch.setattr(settings, "LLM_PRIMARY_API_KEY", "unit-test-key")
    monkeypatch.setattr(settings, "LLM_PRIMARY_MODEL", "unit-test-model")
    with patch("app.services.provider_health.is_tcp_reachable", return_value=True):
        # Case 1: Provider returns 200 with model in list
        mock_resp = Mock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"data": [{"id": settings.LLM_PRIMARY_MODEL}]}

        with patch("httpx.Client.get", return_value=mock_resp):
            info = check_primary_provider(timeout=1.0)
            assert info["reachable"] is True
            assert info["model_resolved"] is True

        # Case 2: Provider returns 200 but model is NOT in list
        mock_resp_missing = Mock()
        mock_resp_missing.status_code = 200
        mock_resp_missing.json.return_value = {"data": [{"id": "some-unrelated-model"}]}

        with patch("httpx.Client.get", return_value=mock_resp_missing):
            info2 = check_primary_provider(timeout=1.0)
            assert info2["reachable"] is False
            assert info2["model_resolved"] is False

            note_primary_chat_success(settings.LLM_PRIMARY_BASE_URL, settings.LLM_PRIMARY_MODEL)
            verified = check_primary_provider(timeout=1.0)
            assert verified["reachable"] is True
            assert verified["model_resolved"] is True
            note_primary_chat_failure(settings.LLM_PRIMARY_BASE_URL, settings.LLM_PRIMARY_MODEL)

        # Case 3: An empty 200 model list is not evidence of model availability.
        mock_resp_empty = Mock()
        mock_resp_empty.status_code = 200
        mock_resp_empty.json.return_value = {"data": []}
        with patch("httpx.Client.get", return_value=mock_resp_empty):
            info_empty = check_primary_provider(timeout=1.0)
            assert info_empty["reachable"] is False
            assert info_empty["model_resolved"] is False

        # Case 4: Provider returns 404 (must NOT be treated as healthy)
        mock_resp_404 = Mock()
        mock_resp_404.status_code = 404

        with patch("httpx.Client.get", return_value=mock_resp_404):
            info3 = check_primary_provider(timeout=1.0)
            assert info3["reachable"] is False
            assert info3["model_resolved"] is False


def test_recent_inference_survives_discovery_timeout_but_expires(monkeypatch):
    import httpx
    from app.services import provider_health

    monkeypatch.setattr(settings, "LLM_PRIMARY_ENABLED", True)
    monkeypatch.setattr(settings, "LLM_PRIMARY_BASE_URL", "https://provider.example/v1")
    monkeypatch.setattr(settings, "LLM_PRIMARY_API_KEY", "unit-test-key")
    monkeypatch.setattr(settings, "LLM_PRIMARY_MODEL", "configured-alias")
    with patch.object(provider_health.time, "monotonic", return_value=1000.0) as clock:
        note_primary_chat_success(settings.LLM_PRIMARY_BASE_URL, settings.LLM_PRIMARY_MODEL)
        try:
            with patch("httpx.Client.get", side_effect=httpx.ReadTimeout("discovery")):
                info = check_primary_provider()
                assert info["reason"] == "READY"
                assert info["discovery_reason"] == "TIMEOUT"
                assert info["verification"] == "RECENT_INFERENCE"
                clock.return_value += provider_health.INFERENCE_EVIDENCE_TTL_SECONDS
                assert check_primary_provider()["reason"] == "TIMEOUT"
            clock.return_value = 1000.0
            with patch("httpx.Client.get", return_value=Mock(status_code=401)):
                assert check_primary_provider()["reason"] == "AUTHENTICATION_REJECTED"
        finally:
            note_primary_chat_failure(settings.LLM_PRIMARY_BASE_URL, settings.LLM_PRIMARY_MODEL)


def test_terminal_chat_timeout_invalidates_recent_inference(monkeypatch):
    import httpx
    from app.services.llm.openai_compatible_client import OpenAICompatibleClient
    from app.services.llm.types import LLMTimeoutError

    base = "https://provider.example/v1"
    model = "configured-alias"
    monkeypatch.setattr(settings, "LLM_PRIMARY_ENABLED", True)
    monkeypatch.setattr(settings, "LLM_PRIMARY_BASE_URL", base)
    monkeypatch.setattr(settings, "LLM_PRIMARY_API_KEY", "unit-test-key")
    monkeypatch.setattr(settings, "LLM_PRIMARY_MODEL", model)
    client = OpenAICompatibleClient(base, "unit-test-key", model, max_retries=0)
    note_primary_chat_success(base, model)
    try:
        with patch("httpx.Client.post", side_effect=httpx.ReadTimeout("inference")):
            with pytest.raises(LLMTimeoutError):
                client.chat_sync([{"role": "user", "content": "ping"}])
        with patch("httpx.Client.get", side_effect=httpx.ReadTimeout("discovery")):
            assert check_primary_provider()["reason"] == "TIMEOUT"
            assert check_primary_provider()["verification"] is None
    finally:
        note_primary_chat_failure(base, model)


def test_health_check_endpoint_contract_and_speed():
    client = TestClient(app)
    with patch("app.services.provider_health._cached_provider_health", None), \
         patch("app.services.provider_health._last_provider_check_timestamp", 0.0), \
         patch("app.services.provider_health.check_primary_provider", return_value={"reachable": False, "model_resolved": False}) as primary_probe, \
         patch.object(tesseract_runtime, "_last_language_check", 0.0), \
         patch.object(tesseract_runtime, "_detect_languages", return_value=["eng", "vie"]) as ocr_probe:
        resp = client.get("/internal/ai/health")
        resp2 = client.get("/internal/ai/health")

    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] in ["UP", "DEGRADED"]
    assert "llm" in data
    assert "primary" in data["llm"]
    assert set(data["llm"]) == {"primary"}
    assert "model_resolved" in data["llm"]["primary"]
    assert resp2.status_code == 200
    primary_probe.assert_called_once()
    ocr_probe.assert_called_once()


def test_nonexistent_endpoint_returns_404():
    client = TestClient(app)
    resp = client.get("/internal/ai/nonexistent-route-health-check")
    assert resp.status_code == 404


@pytest.mark.parametrize(("status", "reason"), [
    (401, "AUTHENTICATION_REJECTED"),
    (403, "AUTHENTICATION_REJECTED"),
    (429, "RATE_LIMITED"),
    (503, "PROVIDER_HTTP_ERROR"),
])
def test_hosted_probe_reports_http_failure_without_direct_tcp_gate(monkeypatch, status, reason):
    monkeypatch.setattr(settings, "LLM_PRIMARY_ENABLED", True)
    monkeypatch.setattr(settings, "LLM_PRIMARY_BASE_URL", "https://provider.example.test/v1/")
    monkeypatch.setattr(settings, "LLM_PRIMARY_API_KEY", "unit-test-key")
    monkeypatch.setattr(settings, "LLM_PRIMARY_MODEL", "unit-test-model")
    with patch("app.services.provider_health.is_tcp_reachable", return_value=False) as tcp, \
         patch("httpx.Client.get", return_value=Mock(status_code=status)) as get:
        result = check_primary_provider()
    tcp.assert_not_called()
    assert get.call_args.args[0] == "https://provider.example.test/v1/models"
    assert result["reachable"] is False
    assert result["reason"] == reason
    assert result["http_status"] == status
    assert settings.LLM_PRIMARY_API_KEY not in repr(result)
