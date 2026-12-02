package com.platform.recruitment.matching;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class MatchInspectionResponse {
    private UUID applicationId;
    private String jobTitle;
    private String candidateName;
    private String algorithmVersion;
    private String calculationStatus;
    private BigDecimal overallScore;
    private BigDecimal coreScore;
    private BigDecimal githubScore;
    private Boolean githubScoreActive;
    private UUID cvVersionId;
    private UUID jdVersionId;
    private String semanticMethod;
    private String embeddingModel;
    private Integer scoringPolicyVersion;
    private List<SkillItem> requiredSkillsStatus;
    private List<SkillItem> preferredSkillsStatus;
    private List<FactorItem> matchFactors;
    private String humanReadableExplanation;
    private GitHubAssessmentInfo githubAssessment;
    private List<EvidenceItem> evidences;
    private String matchClassification;
    private Boolean detailAccess;

    public void redactForStandardPlan() {
        detailAccess = false;
        matchClassification = overallScore != null && "PGVECTOR_READY".equals(calculationStatus)
                ? com.platform.recruitment.product.AiScreeningAccessService.classifyScore(overallScore) : "CHUA_KHA_DUNG";
        overallScore = null;
        coreScore = null;
        githubScore = null;
        githubScoreActive = null;
        algorithmVersion = null;
        calculationStatus = matchClassification;
        cvVersionId = null;
        jdVersionId = null;
        semanticMethod = null;
        embeddingModel = null;
        scoringPolicyVersion = null;
        requiredSkillsStatus = null;
        preferredSkillsStatus = null;
        matchFactors = null;
        humanReadableExplanation = null;
        githubAssessment = null;
        evidences = null;
    }

    public void redactForNoConsent() {
        detailAccess = false;
        overallScore = null;
        coreScore = null;
        githubScore = null;
        githubScoreActive = null;
        algorithmVersion = null;
        calculationStatus = "CONSENT_NOT_GIVEN";
        cvVersionId = null;
        jdVersionId = null;
        semanticMethod = null;
        embeddingModel = null;
        scoringPolicyVersion = null;
        requiredSkillsStatus = null;
        preferredSkillsStatus = null;
        matchFactors = null;
        humanReadableExplanation = null;
        githubAssessment = null;
        evidences = null;
        matchClassification = "CHUA_KHA_DUNG";
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class EvidenceItem {
        private UUID id;
        private String sourceType;
        private String sourceId;
        private String section;
        private String snippet;
        private BigDecimal normalizedValue;
        private String requirementId;
        private String requirementText;
        private String candidateValue;
        private String matchStatus;
        private BigDecimal similarityConfidence;
        private String validationStatus;
        private UUID sourceVersionId;
        private String contentSha256;
        private Integer quoteStartOffset;
        private Integer quoteEndOffset;
        private String provenance;
        private java.time.ZonedDateTime verifiedAt;
        private Integer policyVersion;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SkillItem {
        private String skillName;
        private String requirementType;
        private String status;
        private String evidenceText;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class FactorItem {
        private String factorName;
        private BigDecimal score;
        private BigDecimal weight;
        private BigDecimal configuredWeight;
        private BigDecimal effectiveWeight;
        private BigDecimal weightedContribution;
        private String status;
        private String calculationMethod;
        private String algorithmVersion;
        private String explanation;
        private String evidence;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class GitHubAssessmentInfo {
        private boolean connected;
        private boolean scoringEligible;
        private String status;
        private String username;
        private String ownershipStatus;
        private Integer publicRepoCount;
        private List<String> topLanguages;
        private Map<String, Double> languageDistribution;
        private String activitySignal;
        private Integer latestActivityDaysAgo;
        private List<RepoItem> repos;
        private String overallAssessment;
        private String fetchedAt;
        private String scanScope;
        private String reasonCode;
        private String refreshStatus;
        private String retryAfter;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RepoItem {
        private String name;
        private String description;
        private String primaryLanguage;
        private Integer stars;
        private Integer forks;
        private Integer updatedDaysAgo;
        private String relevanceExplanation;
        private String url;
    }
}
