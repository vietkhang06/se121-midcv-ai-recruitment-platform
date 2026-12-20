"""Warm the local Ollama model before testing the actual Worker adapter."""
import sys
from urllib.parse import urlparse

import httpx

from app.config import settings
from app.services.embedding_service import EmbeddingError, embedding_service


def main() -> int:
    endpoint = urlparse(settings.EMBEDDING_BASE_URL)
    if (endpoint.scheme != "http" or endpoint.hostname not in {"localhost", "127.0.0.1"}
            or endpoint.port != 11434 or endpoint.path.rstrip("/") != "/v1"):
        print("Skipping warm-up: not the local Ollama endpoint.")
        return 0
    try:
        with httpx.Client(timeout=httpx.Timeout(300, connect=5), trust_env=False) as client:
            response = client.post(
                f"http://{endpoint.netloc}/api/embed",
                json={"model": settings.EMBEDDING_MODEL, "input": "MidCV", "keep_alive": "30m"},
            )
            response.raise_for_status()
        vector = embedding_service.embed_batch(["MidCV readiness probe"])[0]
        print(f"Embedding adapter ready ({len(vector)} dimensions).")
        return 0
    except (httpx.HTTPError, EmbeddingError) as exc:
        print(f"Embedding not ready ({type(exc).__name__}). Check Ollama and model availability.")
        return 1


if __name__ == "__main__":
    sys.exit(main())
