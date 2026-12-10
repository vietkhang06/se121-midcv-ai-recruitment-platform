package com.platform.recruitment.matching;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MatchResultRepository extends JpaRepository<MatchResult, UUID> {
    Optional<MatchResult> findByApplicationId(UUID applicationId);
    Optional<MatchResult> findByApplicationJobIdAndApplicationCandidateId(UUID jobId, UUID candidateId);

    @Query("SELECT m FROM MatchResult m JOIN FETCH m.application a JOIN FETCH a.candidate c JOIN FETCH c.user u WHERE a.job.id = :jobId")
    List<MatchResult> findByApplicationJobIdWithCandidate(@Param("jobId") UUID jobId);

    String RANKING_FILTER = """
            WHERE a.job.id = :jobId
              AND (m.status IS NULL OR m.status NOT IN ('STALE_POLICY', 'INSUFFICIENT_DATA'))
              AND (a.aiScoringEligibleSnapshot IS NULL OR a.aiScoringEligibleSnapshot = true)
              AND (a.aiConsentVersion IS NULL OR a.aiConsentVersion <> 'quick-apply-v1' OR a.aiAnalysisConsent = true)
              AND (:minScore IS NULL OR m.overallScore >= :minScore)
            """;

    @Query(value = """
            SELECT m FROM MatchResult m JOIN FETCH m.application a
            JOIN FETCH a.candidate c JOIN FETCH c.user u
            """ + RANKING_FILTER + """
            ORDER BY CASE WHEN m.status = 'PGVECTOR_READY' THEN 0 ELSE 1 END,
                     m.requiredSkillsMissing ASC NULLS LAST, m.overallScore DESC NULLS LAST,
                     m.coreScore DESC NULLS LAST, c.id ASC
            """, countQuery = """
            SELECT count(m) FROM MatchResult m JOIN m.application a JOIN a.candidate c JOIN c.user u
            """ + RANKING_FILTER)
    Page<MatchResult> findRankedPage(@Param("jobId") UUID jobId, @Param("minScore") BigDecimal minScore,
                                     Pageable pageable);

    List<MatchResult> findByApplicationJobId(UUID jobId);

    List<MatchResult> findByApplicationCandidateId(UUID candidateId);
}
