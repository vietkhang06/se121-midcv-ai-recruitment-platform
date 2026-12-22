import time
import socket
import logging
from typing import Dict, Any, Optional
from urllib.parse import urlparse
import httpx

from app.config import settings

logger = logging.getLogger(__name__)

# Cache storage and TTL for provider reachability probes
_cached_provider_health: Optional[Dict[str, Any]] = None
_last_provider_check_timestamp: float = 0.0
_verified_primary_model: Optional[tuple[str, str]] = None
_last_primary_inference = 0.0
DEFAULT_CACHE_TTL_SECONDS: float = 15.0
INFERENCE_EVIDENCE_TTL_SECONDS = 120.0
# Local gateways may accept a routing alias absent from their model catalogue.
# A longer identity cache is valid only alongside a fresh, successful discovery.
LOCAL_ALIAS_TTL_SECONDS = 1800.0


def note_primary_chat_success(base_url: str, model: str) -> None:
    """A successful completion verifies aliases omitted from GET /models."""
    global _verified_primary_model, _cached_provider_health, _last_primary_inference
    _verified_primary_model = (base_url.rstrip("/"), model)
    _last_primary_inference = time.monotonic()
    _cached_provider_health = None


def note_primary_chat_failure(base_url: str, model: str) -> None:
    global _verified_primary_model, _cached_provider_health, _last_primary_inference
    if _verified_primary_model == (base_url.rstrip("/"), model):
        _verified_primary_model = None
        _last_primary_inference = 0.0
        _cached_provider_health = None


def is_tcp_reachable(url: str, timeout: float = 0.3) -> bool:
    """
    Fast TCP socket check to prevent long connect timeouts (e.g. IPv6 dual-stack delays on Windows)
    when probing local or remote services.
    """
    if not url:
        return False
    try:
        parsed = urlparse(url)
        host = parsed.hostname or "127.0.0.1"
        # Map 'localhost' to IPv4 127.0.0.1 to avoid Windows IPv6 resolution latency
        if host.lower() == "localhost":
            host = "127.0.0.1"
        port = parsed.port or (443 if parsed.scheme == "https" else 80)

        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.settimeout(timeout)
            sock.connect((host, port))
            return True
    except Exception:
        return False


def check_primary_provider(timeout: float = 1.0) -> Dict[str, Any]:
    """
    Probes OpenAI-compatible primary provider reachability and verifies if the
    configured model identifier exists on the endpoint.
    """
    primary_configured = bool(
        settings.LLM_PRIMARY_BASE_URL and settings.LLM_PRIMARY_API_KEY and settings.LLM_PRIMARY_MODEL
    )
    if not primary_configured or not settings.LLM_PRIMARY_ENABLED:
        return {
            "provider": settings.LLM_PRIMARY_PROVIDER,
            "configured": primary_configured,
            "reachable": False,
            "model": settings.LLM_PRIMARY_MODEL,
            "model_resolved": False,
            "reason": "DISABLED" if not settings.LLM_PRIMARY_ENABLED else "MISSING_CONFIGURATION"
        }

    # Bound probes to an unavailable local service. Hosted traffic must use the
    # HTTP client's DNS, TLS and proxy configuration rather than an IPv4 socket.
    base_url = settings.LLM_PRIMARY_BASE_URL.rstrip("/")
    if urlparse(base_url).hostname in ("localhost", "127.0.0.1") and not is_tcp_reachable(base_url, timeout=0.3):
        return {
            "provider": settings.LLM_PRIMARY_PROVIDER,
            "configured": True,
            "reachable": False,
            "model": settings.LLM_PRIMARY_MODEL,
            "model_resolved": False,
            "reason": "CONNECTION_FAILED"
        }

    # Endpoint is reachable on TCP, perform lightweight GET /models check
    if "://localhost:" in base_url or base_url.startswith("http://localhost"):
        base_url = base_url.replace("localhost", "127.0.0.1", 1)

    models_url = f"{base_url}/models"
    reachable = False
    model_resolved = False
    http_status = None
    reason = "CONNECTION_FAILED"
    model_ids = []

    try:
        headers = {
            "Authorization": f"Bearer {settings.LLM_PRIMARY_API_KEY}",
            "Accept": "application/json"
        }
        with httpx.Client(timeout=timeout) as client:
            resp = client.get(models_url, headers=headers)
            http_status = resp.status_code
            # Only HTTP 200 represents a valid, responding model provider
            if resp.status_code == 200:
                data = resp.json()
                model_ids = []
                if isinstance(data, dict):
                    if "data" in data and isinstance(data["data"], list):
                        model_ids = [m.get("id") for m in data["data"] if isinstance(m, dict)]
                    elif "models" in data and isinstance(data["models"], list):
                        model_ids = [m.get("name") or m.get("id") for m in data["models"] if isinstance(m, dict)]

                # Check whether configured model is resolved
                target_model = settings.LLM_PRIMARY_MODEL
                if not model_ids:
                    # HTTP 200 only proves the endpoint responded; it does not prove that
                    # the configured model exists. Do not report an unverified model READY.
                    model_resolved = False
                else:
                    model_resolved = any(
                        m == target_model or m.endswith(f"/{target_model}") or target_model.endswith(f"/{m}")
                        for m in model_ids if isinstance(m, str)
                    )
                reachable = model_resolved
                reason = "READY" if model_resolved else "MODEL_UNRESOLVED"
            elif http_status in (401, 403):
                reason = "AUTHENTICATION_REJECTED"
            elif http_status == 429:
                reason = "RATE_LIMITED"
            else:
                reason = "PROVIDER_HTTP_ERROR"
    except httpx.TimeoutException:
        reason = "TIMEOUT"
    except ValueError:
        reason = "INVALID_RESPONSE"
    except Exception as e:
        logger.debug("LLM provider health probe failed (%s)", type(e).__name__)
        reachable = False
        model_resolved = False

    discovery_reason = reason
    # A recent non-empty chat response verifies the configured alias even if
    # discovery is incomplete or temporarily slow. It cannot override auth failures.
    inference_verified = (
        _verified_primary_model == (settings.LLM_PRIMARY_BASE_URL.rstrip("/"), settings.LLM_PRIMARY_MODEL)
        and time.monotonic() - _last_primary_inference < INFERENCE_EVIDENCE_TTL_SECONDS
    )
    local_alias = (
        reason == "MODEL_UNRESOLVED"
        and any(isinstance(mid, str) and mid.strip() for mid in model_ids)
        and urlparse(base_url).hostname in {"127.0.0.1", "localhost"}
        and _verified_primary_model == (settings.LLM_PRIMARY_BASE_URL.rstrip("/"), settings.LLM_PRIMARY_MODEL)
        and time.monotonic() - _last_primary_inference < LOCAL_ALIAS_TTL_SECONDS
    )
    if local_alias:
        reachable = model_resolved = True
        reason = "READY"
    if inference_verified and reason in {"READY", "MODEL_UNRESOLVED", "TIMEOUT", "INVALID_RESPONSE"}:
        reachable = model_resolved = True
        reason = "READY"

    return {
        "provider": settings.LLM_PRIMARY_PROVIDER,
        "configured": True,
        "reachable": reachable,
        "model": settings.LLM_PRIMARY_MODEL,
        "model_resolved": model_resolved,
        "reason": reason,
        "http_status": http_status,
        "discovery_reason": discovery_reason,
        "verification": "RECENT_INFERENCE" if reachable and inference_verified else (
            "LOCAL_ALIAS_INFERENCE" if local_alias else "MODEL_DISCOVERY" if reachable else None
        ),
    }


def get_llm_providers_health(force_refresh: bool = False, cache_ttl: float = DEFAULT_CACHE_TTL_SECONDS) -> Dict[str, Any]:
    """
    Returns the health status of configured LLM providers with TTL caching
    to prevent expensive repeated outbound requests during rapid readiness polling.
    """
    global _cached_provider_health, _last_provider_check_timestamp
    now = time.time()

    if not force_refresh and _cached_provider_health is not None:
        if now - _last_provider_check_timestamp < cache_ttl:
            return _cached_provider_health

    # Local gateways can take more than a second to enumerate routed models.
    # Stay within the launcher's 5 s health budget without extending hosted probes.
    local = urlparse(settings.LLM_PRIMARY_BASE_URL).hostname in {"localhost", "127.0.0.1"}
    result = {"primary": check_primary_provider(timeout=3.0 if local else 1.0)}

    _cached_provider_health = result
    _last_provider_check_timestamp = now
    return result
