from app.services.github_client import GitHubClient


def test_github_client_blocks_path_traversal_and_invalid_usernames():
    client = GitHubClient(api_base_url="https://api.github.com", token="")
    res1 = client.fetch_user_repositories("../../orgs/secret")
    assert res1["status"] == "INVALID_USERNAME"

    res2 = client.fetch_user_repositories("alice?per_page=100#frag")
    assert res2["status"] == "INVALID_USERNAME"

    res3 = client.fetch_user_repositories("")
    assert res3["status"] == "INVALID_USERNAME"
