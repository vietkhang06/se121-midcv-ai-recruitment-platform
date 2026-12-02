package com.platform.recruitment.github;

import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import com.fasterxml.jackson.databind.*;
import java.net.*;
import java.net.http.*;
import java.time.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class GithubClient {
  private final JdbcTemplate jdbc;
  private final ObjectMapper mapper;
  private final String token;
  private final HttpClient client =
      HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

  public GithubClient(
      JdbcTemplate jdbc,
      ObjectMapper mapper,
      @Value("${app.github-token:${midcv.github-token:}}") String token) {
    this.jdbc = jdbc;
    this.mapper = mapper != null ? mapper : new ObjectMapper();
    this.token = token == null ? "" : token.trim();
  }

  public static String sanitizeUsername(String input) {
    if (input == null || input.isBlank()) return null;
    String trimmed = input.trim();
    if (trimmed.startsWith("@")) {
      trimmed = trimmed.substring(1).trim();
    } else if (trimmed.matches("(?i)^(?:https?://)?(?:www\\.)?github\\.com/[A-Za-z0-9-]+/?$")) {
      trimmed = trimmed.replaceFirst("(?i)^(?:https?://)?(?:www\\.)?github\\.com/", "").replaceAll("/+$", "").trim();
    }
    if (trimmed.matches("[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?")) {
      return trimmed;
    }
    return null;
  }

  public static class RateLimitException extends CustomException {
    private final Instant retryAfter;

    public RateLimitException(String message, Instant retryAfter) {
      super(ErrorCode.RATE_LIMIT_EXCEEDED, message);
      this.retryAfter = retryAfter;
    }

    public Instant getRetryAfter() {
      return retryAfter;
    }
  }

  public Optional<JsonNode> findCachedFallback(String rawUsername) {
    String username = sanitizeUsername(rawUsername);
    if (username == null) return Optional.empty();
    String cacheKey = username.toLowerCase(Locale.ROOT);
    List<String> cached =
        jdbc.query(
            "SELECT payload::text FROM github_cache WHERE username=? ORDER BY fetched_at DESC LIMIT 1",
            (rs, rowNum) -> rs.getString("payload"),
            cacheKey);
    if (cached.isEmpty()) return Optional.empty();
    try {
      JsonNode entry = mapper.readTree(cached.get(0));
      if (entry.path("scan_version").asInt() == 2 && entry.path("repos").isArray()) {
        return Optional.of(entry);
      }
    } catch (Exception ignored) {
    }
    return Optional.empty();
  }

  public JsonNode fetch(String rawUsername) {
    String username = sanitizeUsername(rawUsername);
    if (username == null)
      throw new CustomException(ErrorCode.VALIDATION_ERROR, "Tên GitHub không hợp lệ.");
    String cacheKey = username.toLowerCase(Locale.ROOT);
    List<String> cached =
        jdbc.query(
            "SELECT payload::text FROM github_cache WHERE username=? AND expires_at>now()",
            (rs, rowNum) -> rs.getString("payload"),
            cacheKey);
    if (!cached.isEmpty()) {
      try {
        JsonNode entry = mapper.readTree(cached.get(0));
        if (entry.path("scan_version").asInt() == 2 && !entry.path("language_partial").asBoolean()) return entry;
      } catch (Exception ignored) {
      }
    }
    JsonNode user = get("/users/" + encode(username));
    if (!user.path("login").asText().equalsIgnoreCase(username) || !user.path("id").isIntegralNumber()
        || !"User".equals(user.path("type").asText()))
      throw new CustomException(ErrorCode.VALIDATION_ERROR, "GitHub identity response is invalid.");
    JsonNode repos =
        get("/users/" + encode(username) + "/repos?per_page=100&sort=updated&type=owner");
    JsonNode activity;
    String activityError = null;
    try {
      activity = get("/users/" + encode(username) + "/events/public?per_page=100");
    } catch (CustomException e) {
      activity = mapper.createArrayNode();
      activityError = e.getErrorCode().name();
    }
    if (!repos.isArray() || !activity.isArray())
      throw new CustomException(ErrorCode.INTERNAL_SERVER_ERROR, "GitHub trả về dữ liệu không hợp lệ.");
    List<Map<String, Object>> repositoryList = new ArrayList<>();
    int languageRequests = 0;
    boolean languagePartial = false;
    for (JsonNode r : repos) {
      if (r.path("private").asBoolean(true) || !r.path("owner").path("login").asText().equalsIgnoreCase(username)) continue;
      Object languages = Map.of();
      String languageError = null;
      if (!r.path("fork").asBoolean() && !r.path("archived").asBoolean() && languageRequests < 10) {
        languageRequests++;
        try {
          JsonNode observed =
              get(
                  "/repos/"
                      + encode(username)
                      + "/"
                      + encode(r.path("name").asText())
                      + "/languages");
          if (!observed.isObject()) throw new CustomException(ErrorCode.INTERNAL_SERVER_ERROR, "Invalid GitHub language response");
          for (JsonNode bytes : observed) {
            if (!bytes.isIntegralNumber() || bytes.asLong() < 0) throw new CustomException(ErrorCode.INTERNAL_SERVER_ERROR, "Invalid GitHub language bytes");
          }
          languages = observed;
        } catch (CustomException e) {
          languageError = e.getErrorCode().name();
          languagePartial = true;
        }
      }
      repositoryList.add(
          map(
              "name",
              r.path("name").asText(),
              "url",
              r.path("html_url").asText(),
              "description",
              r.path("description").asText(""),
              "language",
              r.path("language").asText(null),
              "languages",
              languages,
              "language_error",
              languageError,
              "topics",
              r.path("topics"),
              "fork",
              r.path("fork").asBoolean(),
              "archived",
              r.path("archived").asBoolean(),
              "stars",
              r.path("stargazers_count").asInt(),
              "forks",
              r.path("forks_count").asInt(),
              "updated_at",
              r.path("updated_at").asText(),
              "pushed_at",
              r.path("pushed_at").asText()));
    }
    List<Map<String, Object>> activities = new ArrayList<>();
    for (JsonNode e : activity)
      activities.add(
          map(
              "type",
              e.path("type").asText(),
              "repo",
              e.path("repo").path("name").asText(),
              "created_at",
              e.path("created_at").asText()));
    JsonNode payload =
        mapper.valueToTree(
            map(
                "status",
                "AVAILABLE",
                "scan_version", 2,
                "github_user_id", user.path("id").asText(),
                "username",
                user.path("login").asText(),
                "url",
                user.path("html_url").asText(),
                "public_repos",
                user.path("public_repos").asInt(),
                "repos",
                repositoryList,
                "activity",
                activities,
                "latest_public_activity",
                activities.isEmpty() ? null : activities.get(0).get("created_at"),
                "activity_error",
                activityError,
                "language_partial",
                languagePartial,
                "language_repos_requested",
                languageRequests,
                "truncated",
                user.path("public_repos").asInt() > repositoryList.size(),
                "fetched_at",
                Instant.now().toString(),
                "scope",
                "public only; latest 100 repositories/events; language breakdown for up to 10"
                    + " original repos"));
    jdbc.update(
        "INSERT INTO github_cache(username,payload,expires_at) VALUES (?,?::jsonb,now()+interval '6"
            + " hours') ON CONFLICT(username) DO UPDATE SET"
        + " payload=EXCLUDED.payload,expires_at=EXCLUDED.expires_at,fetched_at=now()",
        cacheKey,
        payload.toString());
    return payload;
  }

  private String encode(String s) {
    return URLEncoder.encode(s, java.nio.charset.StandardCharsets.UTF_8).replace("+", "%20");
  }

  private JsonNode get(String path) {
    for (int attempt = 0; attempt < 3; attempt++) {
      try {
        var builder =
            HttpRequest.newBuilder(URI.create("https://api.github.com" + path))
                .timeout(Duration.ofSeconds(12))
                .header("Accept", "application/vnd.github+json")
                .header("User-Agent", "midCV-DoAn1")
                .header("X-GitHub-Api-Version", "2022-11-28");
        if (token != null && !token.isBlank()) builder.header("Authorization", "Bearer " + token);
        var r = client.send(builder.GET().build(), HttpResponse.BodyHandlers.ofString());
        if (r.statusCode() == 200) {
          if (r.body().length() > 4_000_000)
            throw new CustomException(ErrorCode.INTERNAL_SERVER_ERROR, "Dữ liệu GitHub vượt giới hạn.");
          return mapper.readTree(r.body());
        }
        if (r.statusCode() == 404)
          throw new CustomException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy tài khoản hoặc repo công khai.");
        if ((r.statusCode() == 403 || r.statusCode() == 429) && attempt < 2
            && !"0".equals(r.headers().firstValue("X-RateLimit-Remaining").orElse(""))
            && r.headers().firstValue("Retry-After").isEmpty()) {
          long wait = retryDelayMillis(r);
          if (wait > 0) Thread.sleep(wait);
          continue;
        }
        if (r.statusCode() == 403 || r.statusCode() == 429)
          throw new RateLimitException(
              "GitHub giới hạn lượt gọi hoặc từ chối truy cập. Điểm JD–CV vẫn được giữ.",
              extractRetryAfter(r));
        if ((r.statusCode() == 500 || r.statusCode() == 502 || r.statusCode() == 503 || r.statusCode() == 504) && attempt < 2) {
          Thread.sleep(200L * (attempt + 1));
          continue;
        }
        throw new CustomException(ErrorCode.INTERNAL_SERVER_ERROR, "GitHub trả HTTP " + r.statusCode() + ".");
      } catch (CustomException e) {
        throw e;
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        throw new CustomException(ErrorCode.INTERNAL_SERVER_ERROR, "Worker bị ngắt khi đọc GitHub.");
      } catch (Exception e) {
        if (attempt < 2) {
          try { Thread.sleep(200L * (attempt + 1)); }
          catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new CustomException(ErrorCode.INTERNAL_SERVER_ERROR, "Worker bị ngắt khi đọc GitHub.");
          }
          continue;
        }
        throw new CustomException(ErrorCode.INTERNAL_SERVER_ERROR,
            "Chưa kết nối được GitHub sau số lần thử có giới hạn. Kết quả dùng dữ liệu JD–CV hiện có.");
      }
    }
    throw new CustomException(ErrorCode.INTERNAL_SERVER_ERROR, "Chưa kết nối được GitHub. Kết quả dùng dữ liệu JD–CV hiện có.");
  }

  private Instant extractRetryAfter(HttpResponse<?> response) {
    String retryAfter = response.headers().firstValue("Retry-After").orElse("").trim();
    if (!retryAfter.isEmpty()) {
      try {
        return Instant.now().plusSeconds(Math.max(1L, Long.parseLong(retryAfter)));
      } catch (NumberFormatException ignored) {
      }
    }
    String reset = response.headers().firstValue("X-RateLimit-Reset").orElse("").trim();
    if (!reset.isEmpty()) {
      try {
        return Instant.ofEpochSecond(Long.parseLong(reset));
      } catch (NumberFormatException ignored) {
      }
    }
    return null;
  }

  private long retryDelayMillis(HttpResponse<?> response) {
    String retryAfter = response.headers().firstValue("Retry-After").orElse("");
    try { return Math.max(0, Math.min(1000, Long.parseLong(retryAfter) * 1000)); }
    catch (NumberFormatException ignored) { return 250; }
  }

  private static Map<String, Object> map(Object... pairs) {
    Map<String, Object> m = new LinkedHashMap<>();
    for (int i = 0; i < pairs.length; i += 2) m.put((String) pairs[i], pairs[i + 1]);
    return m;
  }
}
