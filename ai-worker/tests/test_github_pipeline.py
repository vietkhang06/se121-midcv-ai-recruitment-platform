import os
import sys
import httpx
import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.services.github_client import GitHubClient
from app.services.github_analyzer import GitHubAnalyzer
from app.schemas.github import GitHubAnalyzeRequest

# ==============================================================================
# MIDCV COMPREHENSIVE GITHUB SCANNING & EVIDENCE PIPELINE TEST SUITE (GH-01 -> GH-08)
# ==============================================================================

@pytest.fixture
def github_http_fixture():
    def respond(request):
        if request.url.path == "/users/octocat":
            return httpx.Response(200, json={"login": "octocat", "public_repos": 1})
        if request.url.path == "/users/octocat/repos":
            assert request.url.params["per_page"] == "100"
            assert request.url.params["page"] == "1"
            return httpx.Response(200, json=[{"name": "Spoon-Knife", "owner": {"login": "octocat"}}])
        if request.url.path == "/repos/octocat/Spoon-Knife/languages":
            return httpx.Response(200, json={"HTML": 400, "CSS": 150, "JavaScript": 50})
        raise AssertionError(request.url.path)

    return GitHubClient(api_base_url="https://github-fixture.example.test", token="",
                        transport=httpx.MockTransport(respond))


def test_gh01_valid_public_account_uses_http_contract(github_http_fixture):
    """GH-01 kiểm tra hợp đồng HTTP với hồ sơ công khai trong fixture."""
    data = github_http_fixture.fetch_user_repositories("octocat")

    assert data["status"] == "SYNCED"
    assert data["username"].lower() == "octocat"
    assert data["public_repos_count"] > 0
    assert len(data["repositories"]) > 0

    # Xác nhận dữ liệu ngôn ngữ đến từ endpoint /languages trong fixture.
    repos_with_languages = [r for r in data["repositories"] if len(r["languages"]) > 0]
    assert len(repos_with_languages) > 0, "Fixture /languages phải cung cấp ít nhất một mục ngôn ngữ."

    sample_repo = repos_with_languages[0]
    sample_lang = sample_repo["languages"][0]
    assert sample_lang["bytes_count"] > 0
    assert sample_lang["percentage_ratio"] > 0.0

def test_gh02_repository_with_multiple_languages(github_http_fixture):
    """GH-02 kiểm tra tỉ lệ ngôn ngữ của kho Spoon-Knife từ số byte trong fixture."""
    data = github_http_fixture.fetch_user_repositories("octocat")
    assert data["status"] == "SYNCED"

    spoon_knife = next((r for r in data["repositories"] if r["name"] == "Spoon-Knife"), None)
    assert spoon_knife is not None, "Fixture octocat phải chứa kho Spoon-Knife."
    assert len(spoon_knife["languages"]) >= 2

    # Đối chiếu tỉ lệ phần trăm với số byte fixture trả về.
    total_bytes = sum(l["bytes_count"] for l in spoon_knife["languages"])
    for l in spoon_knife["languages"]:
        expected_ratio = round((l["bytes_count"] / total_bytes) * 100.0, 2)
        assert abs(l["percentage_ratio"] - expected_ratio) < 0.05


@pytest.mark.parametrize(("headers", "expected"), [
    ({"X-RateLimit-Remaining": "0"}, "RATE_LIMITED"),
    ({"Retry-After": "60"}, "RATE_LIMITED"),
    ({"X-RateLimit-Remaining": "50"}, "API_UNAVAILABLE"),
])
def test_github_403_distinguishes_exhausted_quota_from_other_denials(headers, expected):
    seen = []

    def respond(request):
        seen.append(request.url.path)
        return httpx.Response(403, headers=headers, json={"message": "Forbidden"})

    client = GitHubClient(api_base_url="https://github-fixture.example.test", token="",
                          transport=httpx.MockTransport(respond))
    result = client.fetch_user_repositories("octocat")
    assert result["status"] == expected
    assert seen == ["/users/octocat"]


def test_github_revalidates_cache_and_does_not_use_stale_data_on_rate_limit():
    calls = []

    def respond(request):
        calls.append(request.headers.get("If-None-Match"))
        if len(calls) == 1:
            return httpx.Response(200, headers={"ETag": '"fixture-1"'},
                                  json={"login": "octocat", "public_repos": 0})
        if len(calls) == 2:
            return httpx.Response(304)
        return httpx.Response(403, headers={"X-RateLimit-Remaining": "0"})

    client = GitHubClient(api_base_url="https://github-fixture.example.test", token="",
                          transport=httpx.MockTransport(respond))
    first = client.fetch_user_repositories("octocat")
    assert first["status"] == "PRIVATE_ONLY"
    assert client.fetch_user_repositories("octocat") == first
    assert client.fetch_user_repositories("octocat")["status"] == "RATE_LIMITED"
    assert calls == [None, '"fixture-1"', '"fixture-1"']


@pytest.mark.live
def test_github_live_profile_smoke():
    token = os.getenv("MIDCV_GITHUB_SMOKE_TOKEN")
    if not token:
        pytest.skip("Cần khóa được cấp phép cho phép thử GitHub live.")
    response = httpx.get("https://api.github.com/users/octocat",
                         headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"},
                         timeout=8.0)
    assert response.status_code == 200
    assert response.json()["login"] == "octocat"

def test_gh03_repository_with_one_language():
    """TEST GH-03: Repository with one language has percentage = 100 only if API data contains only that language"""
    class SingleLangClient(GitHubClient):
        def fetch_user_repositories(self, username: str):
            return {
                "username": username,
                "status": "SYNCED",
                "public_repos_count": 1,
                "latest_activity_at": "2026-09-01T10:00:00Z",
                "repositories": [{
                    "name": "pure-java-repo",
                    "repo_url": "https://github.com/user/pure-java-repo",
                    "primary_language": "Java",
                    "languages": [{"language_name": "Java", "bytes_count": 54321, "percentage_ratio": 100.0}],
                    "topics": []
                }]
            }

    analyzer = GitHubAnalyzer(github_client=SingleLangClient())
    res = analyzer.analyze_candidate_github(GitHubAnalyzeRequest(
        candidate_id="cand-single",
        github_url="https://github.com/user"
    ))
    assert res.status == "SYNCED"
    assert len(res.language_distributions) == 1
    assert res.language_distributions[0].language_name == "Java"
    assert res.language_distributions[0].percentage_ratio == 100.0

def test_gh04_invalid_github_username():
    """TEST GH-04: Invalid GitHub username returns NOT_FOUND with zero fake repos"""
    class NotFoundClient(GitHubClient):
        def fetch_user_repositories(self, username: str):
            return {"username": username, "status": "NOT_FOUND", "error": "NOT_FOUND"}

    analyzer = GitHubAnalyzer(github_client=NotFoundClient())
    res = analyzer.analyze_candidate_github(GitHubAnalyzeRequest(
        candidate_id="cand-invalid",
        github_url="https://github.com/midcv-not-found-fixture"
    ))
    assert res.status == "NOT_FOUND"
    assert res.public_repos_count == 0
    assert len(res.repositories) == 0
    assert res.overall_supporting_rating == "UNAVAILABLE"

def test_gh04_rejects_invalid_or_non_github_identity_without_network():
    analyzer = GitHubAnalyzer()

    for value in (
        "https://evil.example/octocat",
        "nonexistent-github-user-midcv-404-xyz123",
    ):
        response = analyzer.analyze_candidate_github(GitHubAnalyzeRequest(
            candidate_id="candidate-unverified",
            github_url=value,
        ))
        assert response.status == "NOT_CONNECTED"
        assert response.repositories == []
        assert response.overall_supporting_rating == "UNAVAILABLE"

def test_gh05_github_api_failure():
    """TEST GH-05: GitHub API failure returns API_UNAVAILABLE without fake success or mock fallback"""
    # Force connection error with invalid port
    client = GitHubClient(api_base_url="http://127.0.0.1:59999")
    data = client.fetch_user_repositories("octocat")
    assert data["status"] == "API_UNAVAILABLE"
    assert data.get("repositories") is None

    analyzer = GitHubAnalyzer(github_client=client)
    res = analyzer.analyze_candidate_github(GitHubAnalyzeRequest(
        candidate_id="cand-fail",
        github_url="https://github.com/octocat"
    ))
    assert res.status == "API_UNAVAILABLE"
    assert res.public_repos_count == 0
    assert len(res.repositories) == 0
    assert res.overall_supporting_rating == "UNAVAILABLE"

def test_gh06_candidate_has_no_public_repositories():
    """TEST GH-06: Candidate has no public repositories -> PRIVATE_ONLY without fake repos"""
    class NoRepoClient(GitHubClient):
        def fetch_user_repositories(self, username: str):
            return {
                "username": username,
                "status": "PRIVATE_ONLY",
                "public_repos_count": 0,
                "latest_activity_at": "2026-08-01T10:00:00Z",
                "repositories": []
            }

    analyzer = GitHubAnalyzer(github_client=NoRepoClient())
    res = analyzer.analyze_candidate_github(GitHubAnalyzeRequest(
        candidate_id="cand-private",
        github_url="https://github.com/private-user"
    ))
    assert res.status == "PRIVATE_ONLY"
    assert res.public_repos_count == 0
    assert len(res.repositories) == 0
    assert res.overall_supporting_rating == "UNAVAILABLE"

def test_gh08_language_aggregation():
    """TEST GH-08: Language aggregation compares manual byte calculation with analyzer output"""
    class MultiRepoClient(GitHubClient):
        def fetch_user_repositories(self, username: str):
            return {
                "username": username,
                "status": "SYNCED",
                "public_repos_count": 2,
                "latest_activity_at": "2026-09-01T10:00:00Z",
                "repositories": [
                    {
                        "name": "repo-a",
                        "repo_url": "https://github.com/user/repo-a",
                        "primary_language": "Java",
                        "languages": [
                            {"language_name": "Java", "bytes_count": 150000, "percentage_ratio": 88.24},
                            {"language_name": "Python", "bytes_count": 20000, "percentage_ratio": 11.76}
                        ],
                        "topics": []
                    },
                    {
                        "name": "repo-b",
                        "repo_url": "https://github.com/user/repo-b",
                        "primary_language": "Java",
                        "languages": [
                            {"language_name": "Java", "bytes_count": 80000, "percentage_ratio": 61.54},
                            {"language_name": "TypeScript", "bytes_count": 50000, "percentage_ratio": 38.46}
                        ],
                        "topics": []
                    }
                ]
            }

    analyzer = GitHubAnalyzer(github_client=MultiRepoClient())
    res = analyzer.analyze_candidate_github(GitHubAnalyzeRequest(
        candidate_id="cand-agg",
        github_url="https://github.com/user"
    ))

    # Expected:
    # Java: 150,000 + 80,000 = 230,000 bytes (76.67%)
    # TypeScript: 50,000 bytes (16.67%)
    # Python: 20,000 bytes (6.67%)
    # Total: 300,000 bytes
    dist_map = {l.language_name: l for l in res.language_distributions}
    assert dist_map["Java"].bytes_count == 230000
    assert dist_map["Java"].percentage_ratio == 76.67

    assert dist_map["TypeScript"].bytes_count == 50000
    assert dist_map["TypeScript"].percentage_ratio == 16.67

    assert dist_map["Python"].bytes_count == 20000
    assert dist_map["Python"].percentage_ratio == 6.67
