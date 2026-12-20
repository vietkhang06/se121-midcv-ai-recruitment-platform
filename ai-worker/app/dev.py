"""Local launcher only. Keep the inference evidence in the serving process."""
from urllib.parse import urlparse

from app.config import settings
from app.main import app
from app.tools.check_primary_llm import check_primary_llm


def create_app():
    if settings.LLM_PRIMARY_ENABLED and urlparse(settings.LLM_PRIMARY_BASE_URL).hostname in {
        "localhost", "127.0.0.1"
    }:
        check_primary_llm()
    return app
