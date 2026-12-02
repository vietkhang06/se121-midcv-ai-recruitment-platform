package com.platform.recruitment.github;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.platform.recruitment.application.Application;
import com.platform.recruitment.auth.OAuthService;
import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import com.platform.recruitment.matching.MatchInspectionResponse;
import com.platform.recruitment.matching.SkillNormalizer;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.Duration;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** Application-bound, public-only GitHub evidence. No LLM scoring or private repository access. */
@Service
@RequiredArgsConstructor
public class ApplicationGithubEvidenceService {
    public static final String CONTRACT = "public-evidence-v1";
    private final JdbcTemplate jdbc;
    private final GithubClient client;
    private final OAuthService oauth;
    private final ObjectMapper mapper;
    private final SkillNormalizer normalizer;

    private static final Set<String> TECHNICAL_INDUSTRIES = Set.of(
            "ind_tech", "ind_data_ai", "ind_devops_cloud", "ind_security",
            "it", "technology", "software", "information technology",
            "software engineering & it", "data & artificial intelligence",
            "cloud computing & devops", "cybersecurity & it ops",
            "công nghệ thông tin", "công nghệ thông tin & phần mềm",
            "dữ liệu & trí tuệ nhân tạo", "điện toán đám mây & devops",
            "an toàn thông tin & mạng"
    );

    public static boolean technical(String industry, String description) {
        String domain = Objects.toString(industry, "").trim().toLowerCase(Locale.ROOT);
        String text = Objects.toString(description, "").toLowerCase(Locale.ROOT);
        return TECHNICAL_INDUSTRIES.contains(domain)
                && List.of("helpdesk", "it support", "technical support", "recruiter", "no coding required", "no github required", "hỗ trợ kỹ thuật", "hỗ trợ công nghệ thông tin",
                        "không yêu cầu lập trình", "không yêu cầu github")
                   .stream().noneMatch(text::contains);
    }

    /** The worker calls this outside the scoring transaction. A successful observation is immutable. */
    public void capture(UUID applicationId) {
        capture(applicationId, null, null);
    }

    public void capture(UUID applicationId, UUID processingJob, UUID worker) {
        var rows = jdbc.queryForList("""
            SELECT a.github_username_snapshot,a.github_snapshot_contract,a.github_scan_snapshot,
                   a.ai_analysis_consent,a.ai_scoring_eligible_snapshot,a.status,c.user_id,
                   COALESCE(v.normalized->>'industry',j.industry) AS industry,
                   COALESCE(v.normalized->>'description',j.description) AS description,
                   COALESCE((a.ai_requested_policy_snapshot::jsonb->>'isGithubActive')::boolean,
                            (a.ai_policy_snapshot::jsonb->>'isGithubActive')::boolean,p.is_github_active,true)
                   AND COALESCE((a.ai_requested_policy_snapshot::jsonb->>'githubWeight')::numeric,
                            (a.ai_policy_snapshot::jsonb->>'githubWeight')::numeric,p.github_weight,0.15)>0 AS enabled
              FROM applications a JOIN candidate_profiles c ON c.id=a.candidate_id
              JOIN jobs j ON j.id=a.job_id
              LEFT JOIN document_versions v ON v.id=a.applied_jd_version_id AND v.document_id=j.id
              LEFT JOIN job_matching_policies p ON p.job_id=j.id WHERE a.id=?
            """, applicationId);
        if (rows.isEmpty()) return;
        var row = rows.getFirst();
        if (!CONTRACT.equals(row.get("github_snapshot_contract")) || !Boolean.TRUE.equals(row.get("ai_analysis_consent"))
                || Boolean.FALSE.equals(row.get("ai_scoring_eligible_snapshot")) || "WITHDRAWN".equals(row.get("status"))) return;
        JsonNode old = parse((String) row.get("github_scan_snapshot"));
        if ("AVAILABLE".equals(old.path("status").asText()) && "OWNED".equals(old.path("ownership_status").asText()) && !old.path("language_partial").asBoolean()) return;
        String handle = GithubClient.sanitizeUsername((String) row.get("github_username_snapshot"));
        ObjectNode snapshot = mapper.createObjectNode();
        snapshot.put("username", handle);
        snapshot.put("fetched_at", Instant.now().toString());
        boolean enabled = Boolean.TRUE.equals(row.get("enabled"));
        boolean isTechnical = technical(Objects.toString(row.get("industry"), ""), Objects.toString(row.get("description"), ""));
        if (!enabled) {
            snapshot.put("status", "NOT_APPLICABLE");
            snapshot.put("reason_code", "GITHUB_DISABLED");
        } else if (!isTechnical) {
            snapshot.put("status", "NOT_APPLICABLE");
            snapshot.put("reason_code", "NON_TECHNICAL_INDUSTRY");
        } else if (handle == null) {
            snapshot.put("status", "NOT_CONNECTED");
            snapshot.put("reason_code", "NOT_CONNECTED");
        } else {
            try {
                JsonNode response = client.fetch(handle);
                if (response == null || !response.isObject() || !"AVAILABLE".equals(response.path("status").asText())
                        || !handle.equalsIgnoreCase(response.path("username").asText()) || !response.path("repos").isArray()) {
                    snapshot.put("status", "API_UNAVAILABLE");
                    snapshot.put("reason_code", "API_UNAVAILABLE");
                } else {
                    snapshot = ((ObjectNode) response).deepCopy();
                    boolean owned = oauth.matchesGithubIdentity((UUID) row.get("user_id"), handle, response.path("github_user_id").asText());
                    snapshot.put("ownership_status", owned ? "OWNED" : "UNVERIFIED_PUBLIC");
                    if (!owned) {
                        snapshot.put("status", "PUBLIC_ONLY");
                        snapshot.put("reason_code", "UNVERIFIED_OWNERSHIP");
                    } else if (response.path("repos").isEmpty()) {
                        snapshot.put("status", "NO_PUBLIC_REPOSITORIES");
                        snapshot.put("reason_code", "NO_QUALIFYING_REPOSITORIES");
                    }
                }
            } catch (CustomException error) {
                if (error.getErrorCode() == ErrorCode.RATE_LIMIT_EXCEEDED) {
                    Instant retryAfter = error instanceof GithubClient.RateLimitException rl ? rl.getRetryAfter() : null;
                    JsonNode fallback = reusableSnapshotForHandle(old, handle)
                            .or(() -> client.findCachedFallback(handle))
                            .orElse(null);
                    if (fallback != null && fallback.isObject()) {
                        snapshot = ((ObjectNode) fallback).deepCopy();
                        boolean owned = oauth.matchesGithubIdentity((UUID) row.get("user_id"), handle, fallback.path("github_user_id").asText());
                        snapshot.put("ownership_status", owned ? "OWNED" : "UNVERIFIED_PUBLIC");
                        if (!owned) {
                            snapshot.put("status", "PUBLIC_ONLY");
                            snapshot.put("reason_code", "UNVERIFIED_OWNERSHIP");
                        } else if (fallback.path("repos").isEmpty()) {
                            snapshot.put("status", "NO_PUBLIC_REPOSITORIES");
                            snapshot.put("reason_code", "NO_QUALIFYING_REPOSITORIES");
                        } else {
                            snapshot.put("status", "AVAILABLE");
                        }
                    } else {
                        snapshot.put("status", "RATE_LIMITED");
                        snapshot.put("reason_code", "RATE_LIMITED");
                    }
                    snapshot.put("refresh_status", "RATE_LIMITED");
                    snapshot.put("refresh_attempted_at", Instant.now().toString());
                    if (retryAfter != null) snapshot.put("retry_after", retryAfter.toString());
                } else {
                    String st = error.getErrorCode() == ErrorCode.RESOURCE_NOT_FOUND ? "NOT_FOUND" : "API_UNAVAILABLE";
                    snapshot.put("status", st);
                    snapshot.put("reason_code", st);
                }
            }
        }
        // CAS: do not overwrite a concurrent worker's snapshot or a withdrawn application.
        String cas = "UPDATE applications SET github_scan_snapshot=? WHERE id=? AND ai_analysis_consent=true "
                + "AND ai_scoring_eligible_snapshot IS DISTINCT FROM false AND status<>'WITHDRAWN' "
                + "AND github_scan_snapshot IS NOT DISTINCT FROM ?";
        if (processingJob == null) {
            jdbc.update(cas, snapshot.toString(), applicationId, row.get("github_scan_snapshot"));
        } else {
            // Lock application before lease, consistent with the dispatcher and MATCH persistence.
            jdbc.update("WITH app_guard AS MATERIALIZED (SELECT id FROM applications WHERE id=? AND ai_analysis_consent=true "
                    + "AND ai_scoring_eligible_snapshot IS DISTINCT FROM false AND status<>'WITHDRAWN' FOR UPDATE), "
                    + "lease AS (SELECT p.id FROM processing_jobs p CROSS JOIN app_guard WHERE p.id=? AND p.locked_by=? "
                    + "AND p.state='RUNNING' AND p.lease_until>clock_timestamp() FOR UPDATE OF p) " + cas
                    + " AND EXISTS(SELECT 1 FROM lease)", applicationId, processingJob, worker,
                    snapshot.toString(), applicationId, row.get("github_scan_snapshot"));
        }
    }

    public record Evaluation(BigDecimal score, MatchInspectionResponse.GitHubAssessmentInfo assessment) {}

    public Evaluation evaluate(Application app, String industry, String description, List<String> requirements, boolean enabled) {
        if (Boolean.FALSE.equals(app.getAiAnalysisConsent()) || Boolean.FALSE.equals(app.getAiScoringEligibleSnapshot())) return new Evaluation(null,
                MatchInspectionResponse.GitHubAssessmentInfo.builder().status("NOT_APPLICABLE").scoringEligible(false).build());
        if (!CONTRACT.equals(app.getGithubSnapshotContract())) return new Evaluation(null,
                MatchInspectionResponse.GitHubAssessmentInfo.builder().status("LEGACY_MISSING_DATA").build());
        JsonNode raw = parse(app.getGithubScanSnapshot());
        boolean isTechnical = technical(industry, description);
        String status;
        String reasonCode = raw.path("reason_code").asText(null);
        if (!enabled) {
            status = "NOT_APPLICABLE";
            reasonCode = "GITHUB_DISABLED";
        } else if (!isTechnical) {
            status = "NOT_APPLICABLE";
            reasonCode = "NON_TECHNICAL_INDUSTRY";
        } else {
            status = raw.path("status").asText("PENDING");
            if (app.getGithubUsernameSnapshot() == null && "PENDING".equals(status)) {
                status = "NOT_CONNECTED";
                reasonCode = "NOT_CONNECTED";
            }
        }
        String refreshStatus = raw.path("refresh_status").asText(null);
        String retryAfter = raw.path("retry_after").asText(null);
        if (!"AVAILABLE".equals(status) && !"PUBLIC_ONLY".equals(status)) {
            if (reasonCode == null) reasonCode = status;
            return new Evaluation(null,
                MatchInspectionResponse.GitHubAssessmentInfo.builder().connected(app.getGithubUsernameSnapshot()!=null)
                    .username(app.getGithubUsernameSnapshot()).status(status).ownershipStatus(raw.path("ownership_status").asText(null))
                    .fetchedAt(raw.path("fetched_at").asText(null)).scoringEligible(false)
                    .reasonCode(reasonCode).refreshStatus(refreshStatus).retryAfter(retryAfter)
                    .overallAssessment(nonScoringReason(reasonCode, app.getGithubUsernameSnapshot(), retryAfter))
                    .build());
        }
        Map<String,Long> bytes = new TreeMap<>();
        Set<String> required = new TreeSet<>();
        for (String req : requirements) if (req != null && !req.isBlank()) required.add(normalizer.getCanonicalName(req));
        Set<String> languageHits = new TreeSet<>(), metadataHits = new TreeSet<>();
        List<MatchInspectionResponse.RepoItem> relevant = new ArrayList<>();
        Instant fetched = instant(raw.path("fetched_at").asText());
        Integer latestDays = null;
        for (JsonNode repo : raw.path("repos")) {
            if (repo.path("fork").asBoolean(true) || repo.path("archived").asBoolean(true)) continue;
            String name = repo.path("name").asText("");
            String url = repo.path("url").asText("");
            String username = raw.path("username").asText("");
            if (name.isBlank() || !url.equalsIgnoreCase("https://github.com/"+username+"/"+name)) continue;
            Set<String> repoLang = new TreeSet<>(), repoMeta = new TreeSet<>();
            for (var it=repo.path("languages").fields(); it.hasNext();) {
                var entry = it.next();
                if (!entry.getValue().isIntegralNumber() || entry.getValue().asLong() <= 0) continue;
                bytes.merge(entry.getKey(),entry.getValue().asLong(),Long::sum);
                String canonical = normalizer.getCanonicalName(entry.getKey());
                if (required.contains(canonical)) repoLang.add(canonical);
            }
            for (JsonNode topic : repo.path("topics")) {
                String canonical = normalizer.getCanonicalName(topic.asText());
                if (!required.contains(canonical)) canonical = normalizer.getCanonicalName(topic.asText().replace('-', ' '));
                if (required.contains(canonical)) repoMeta.add(canonical);
            }
            // Metadata is explicitly weaker than observed language bytes, not proof of proficiency.
            if (repoLang.isEmpty() && repoMeta.isEmpty()) continue;
            languageHits.addAll(repoLang); metadataHits.addAll(repoMeta);
            Integer days = daysBetween(instant(repo.path("pushed_at").asText()), fetched);
            if (days != null && (latestDays == null || days < latestDays)) latestDays = days;
            relevant.add(MatchInspectionResponse.RepoItem.builder().name(name).url(url)
                .description(repo.path("description").asText("")).primaryLanguage(repo.path("language").asText(null))
                .stars(repo.path("stars").asInt()).forks(repo.path("forks").asInt()).updatedDaysAgo(days)
                .relevanceExplanation("Language bytes: "+String.join(", ",repoLang)+"; public topics: "+String.join(", ",repoMeta))
                .build());
        }
        long total = bytes.values().stream().mapToLong(Long::longValue).sum();
        Map<String,Double> distribution = new LinkedHashMap<>();
        if (total>0) bytes.entrySet().stream().sorted(Map.Entry.<String,Long>comparingByValue().reversed())
                .forEach(e -> distribution.put(e.getKey(), e.getValue()*100.0/total));
        BigDecimal score = null;
        // Require actual language evidence, OAuth stable identity and relevant JD criteria.
        // No GitHub score if evidence is absent; missing activity redistributes its weight.
        if ("AVAILABLE".equals(status) && "OWNED".equals(raw.path("ownership_status").asText())
                && !languageHits.isEmpty() && !required.isEmpty() && !raw.path("language_partial").asBoolean()) {
            Set<String> combined = new HashSet<>(languageHits); combined.addAll(metadataHits);
            double language = 100.0 * languageHits.size()/required.size();
            double technology = 100.0 * combined.size()/required.size();
            double weighted = .40*language + .35*technology;
            double weight = .75;
            if (latestDays != null) {
                double activity = latestDays<=14?100:latestDays<=60?85:latestDays<=180?60:40;
                weighted += .25*activity; weight += .25;
            }
            score = BigDecimal.valueOf(weighted/weight).setScale(2,RoundingMode.HALF_UP);
        }
        String computedReason = reasonCode;
        if (score == null) {
            if (!"OWNED".equals(raw.path("ownership_status").asText())) computedReason = "UNVERIFIED_OWNERSHIP";
            else if (relevant.isEmpty() || languageHits.isEmpty()) computedReason = "NO_QUALIFYING_REPOSITORIES";
        }
        String summaryNote = "Public repository metadata and language bytes; push date is repository activity, not proof of individual contribution. "
                + (score==null ? nonScoringReason(computedReason, raw.path("username").asText(null), retryAfter)
                        : "Supporting score: "+score+"; matched JD criteria: "+languageHits+"; topic signals: "+metadataHits)
                + (raw.path("truncated").asBoolean()?"; repository list truncated":"")
                + (raw.path("language_partial").asBoolean()?"; language requests incomplete":"")
                + ("RATE_LIMITED".equals(refreshStatus) ? "; refresh rate-limited (retained previous valid repos)" : "");
        var assessment = MatchInspectionResponse.GitHubAssessmentInfo.builder().connected(true)
            .status("AVAILABLE".equals(status) ? "SYNCED" : status).username(raw.path("username").asText(null))
            .ownershipStatus(raw.path("ownership_status").asText(null)).scoringEligible(score!=null)
            .publicRepoCount(raw.path("public_repos").isIntegralNumber()?raw.path("public_repos").asInt():null)
            .topLanguages(new ArrayList<>(distribution.keySet())).languageDistribution(distribution).repos(relevant)
            .latestActivityDaysAgo(latestDays).activitySignal(latestDays==null?null:latestDays<=14?"HIGH":latestDays<=60?"MODERATE":latestDays<=180?"LOW":"LIMITED_OBSERVABLE_ACTIVITY")
            .fetchedAt(raw.path("fetched_at").asText(null)).scanScope(raw.path("scope").asText(null))
            .reasonCode(computedReason).refreshStatus(refreshStatus).retryAfter(retryAfter)
            .overallAssessment(summaryNote)
            .build();
        return new Evaluation(score,assessment);
    }

    private static Optional<JsonNode> reusableSnapshotForHandle(JsonNode old, String handle) {
        if (old == null || !old.isObject() || !old.path("repos").isArray() || old.path("repos").isEmpty()) {
            return Optional.empty();
        }
        if (!handle.equalsIgnoreCase(old.path("username").asText(""))) {
            return Optional.empty();
        }
        return Optional.of(old);
    }

    private static String nonScoringReason(String reasonCode, String username, String retryAfter) {
        String handle = username == null || username.isBlank() ? "" : " @" + username;
        return switch (Objects.toString(reasonCode, "")) {
            case "GITHUB_DISABLED" -> "Chính sách đối sánh của tin tuyển dụng đang tắt tín hiệu GitHub (hoặc trọng số GitHub = 0).";
            case "NON_TECHNICAL_INDUSTRY" -> "Vị trí tuyển dụng thuộc ngành hoặc vai trò không yêu cầu lập trình; tín hiệu GitHub không được áp dụng.";
            case "UNVERIFIED_OWNERSHIP" -> "Hồ sơ GitHub công khai" + handle + " chưa được xác minh quyền sở hữu qua OAuth GitHub nên không cộng điểm GitHub.";
            case "RATE_LIMITED" -> "GitHub API đang giới hạn tần suất (RATE_LIMITED)." + (retryAfter != null ? " Thời điểm thử lại: " + retryAfter + "." : "");
            case "NO_QUALIFYING_REPOSITORIES" -> "Không tìm thấy repo công khai có mã nguồn phù hợp với kỹ năng yêu cầu của JD.";
            case "NOT_CONNECTED" -> "Ứng viên chưa liên kết tài khoản GitHub.";
            default -> "Chưa có minh chứng GitHub đủ điều kiện cho kết quả này.";
        };
    }
    public String serialize(MatchInspectionResponse.GitHubAssessmentInfo data) {
        try { return mapper.writeValueAsString(data); } catch(Exception ex) { throw new IllegalStateException("GitHub assessment serialization failed",ex); }
    }
    public MatchInspectionResponse.GitHubAssessmentInfo readAssessment(String json) {
        if (json == null) return MatchInspectionResponse.GitHubAssessmentInfo.builder().status("LEGACY_MISSING_DATA").build();
        try { return mapper.readValue(json,MatchInspectionResponse.GitHubAssessmentInfo.class); }
        catch(Exception ex) { return MatchInspectionResponse.GitHubAssessmentInfo.builder().status("LEGACY_MISSING_DATA").build(); }
    }
    private JsonNode parse(String json) {
        try { if(json!=null) { JsonNode node = mapper.readTree(json); if (node != null && node.isObject()) return node; } } catch(Exception ignored) {}
        return mapper.createObjectNode();
    }
    private static Instant instant(String value) { try {return Instant.parse(value);} catch(Exception ex){return null;} }
    private static Integer daysBetween(Instant earlier, Instant later) {
        return earlier==null||later==null||earlier.isAfter(later)?null:(int)Math.min(Integer.MAX_VALUE,Duration.between(earlier,later).toDays());
    }
}
