from types import SimpleNamespace

from app.services.llm.openai_compatible_client import OpenAICompatibleClient
from app.services.taxonomy_normalizer import TaxonomyNormalizer


def test_unknown_cv_skill_works_with_the_runtime_provider_client(monkeypatch):
    client = OpenAICompatibleClient(
        base_url="https://provider.invalid/v1", api_key="fixture-key",
        model="fixture-model", require_configuration=True,
    )
    monkeypatch.setattr(client, "chat_sync", lambda **kwargs: SimpleNamespace(content="NONE"))
    result = TaxonomyNormalizer(llm_client=client)._normalize_single_skill("Database Normalization")
    assert result.raw_name == "Database Normalization"
    assert result.canonical_id


def test_disabled_or_incomplete_provider_is_not_configured():
    assert not OpenAICompatibleClient("", "", "", require_configuration=True).is_configured
    assert not OpenAICompatibleClient("https://provider.invalid", "fixture", "model", enabled=False).is_configured
