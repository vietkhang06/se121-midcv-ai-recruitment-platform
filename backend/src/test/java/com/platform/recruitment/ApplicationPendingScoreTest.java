package com.platform.recruitment;

import com.platform.recruitment.application.*;
import com.platform.recruitment.candidate.CandidateProfile;
import com.platform.recruitment.job.Job;
import com.platform.recruitment.matching.*;
import java.math.BigDecimal;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ApplicationPendingScoreTest {
    @Test void fullStructuredSnapshotIsReturnedOnlyAfterRecruiterOwnershipCheck() {
        var apps=mock(ApplicationRepository.class);var snapshots=mock(ApplicationCVSnapshotRepository.class);
        var recruiters=mock(com.platform.recruitment.company.RecruiterProfileRepository.class);
        var service=new ApplicationService(apps,snapshots,null,null,recruiters,null,null,null,null,null,null,null);
        var jdbc=mock(org.springframework.jdbc.core.JdbcTemplate.class);
        org.springframework.test.util.ReflectionTestUtils.setField(service,"jdbcTemplate",jdbc);
        var company=com.platform.recruitment.company.Company.builder().name("Fixture").build();company.setId(UUID.randomUUID());
        var user=com.platform.recruitment.user.User.builder().role(com.platform.recruitment.user.Role.HR).build();user.setId(UUID.randomUUID());
        var profile=com.platform.recruitment.company.RecruiterProfile.builder().company(company).user(user).build();
        var candidate=CandidateProfile.builder().fullName("Fixture").build();candidate.setId(UUID.randomUUID());
        var job=Job.builder().company(company).build();job.setId(UUID.randomUUID());
        var app=Application.builder().job(job).candidate(candidate).aiAnalysisConsent(false).build();app.setId(UUID.randomUUID());
        UUID submittedJd=UUID.randomUUID();app.setAppliedJdVersionId(submittedJd);
        when(jdbc.query(anyString(),org.mockito.ArgumentMatchers.<org.springframework.jdbc.core.RowMapper<String>>any(),eq(submittedJd),eq(job.getId())))
            .thenReturn(List.of("Pinned JD v1"));
        var snap=ApplicationCVSnapshot.builder().application(app).structuredJsonSnapshot("{\"projects\":[{\"name\":\"Pinned v1\"}]}").build();
        when(recruiters.findByUserId(user.getId())).thenReturn(Optional.of(profile));
        when(apps.findById(app.getId())).thenReturn(Optional.of(app));
        when(snapshots.findByApplicationId(app.getId())).thenReturn(Optional.of(snap));
        assertNull(service.mapToResponse(app,snap).getSnapshot().getStructuredJsonSnapshot());
        var detail=service.getApplicationById(user,app.getId());
        assertEquals(snap.getStructuredJsonSnapshot(),detail.getSnapshot().getStructuredJsonSnapshot());
        assertEquals("Pinned JD v1",detail.getSubmittedJobTitle());
        clearInvocations(jdbc,snapshots);
        company.setId(UUID.randomUUID());
        profile.setCompany(com.platform.recruitment.company.Company.builder().build());
        assertThrows(com.platform.recruitment.common.UnauthorizedAccessException.class,()->service.getApplicationById(user,app.getId()));
        verifyNoInteractions(jdbc,snapshots);
    }
    @Test void onlyCompletedVectorMatchingExposesANumericScore() {
        var matches=mock(MatchResultRepository.class);
        var service=new ApplicationService(null,null,null,null,null,null,null,null,null,matches,null,null);
        var candidate=CandidateProfile.builder().fullName("Fixture").build();candidate.setId(UUID.randomUUID());
        var job=Job.builder().title("Fixture job").build();job.setId(UUID.randomUUID());
        var app=Application.builder().candidate(candidate).job(job).aiAnalysisConsent(true).build();app.setId(UUID.randomUUID());
        for(String status:List.of("PENDING_VECTOR","AI_ERROR","INSUFFICIENT_DATA","PGVECTOR_READY")) {
            when(matches.findByApplicationId(app.getId())).thenReturn(Optional.of(MatchResult.builder()
                .status(status).overallScore(new BigDecimal("70.65")).build()));
            var response=service.mapToResponse(app,null);
            assertEquals(status,response.getMatchCalculationStatus());
            if(status.equals("PGVECTOR_READY"))assertEquals(new BigDecimal("70.65"),response.getMatchScore());
            else assertNull(response.getMatchScore(),status);
        }
    }
}
