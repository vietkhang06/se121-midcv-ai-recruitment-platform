package com.platform.recruitment.job;

import com.platform.recruitment.company.Company;
import org.junit.jupiter.api.Test;

import java.time.ZonedDateTime;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class JobServiceEntitlementAndPromotionUnitTest {

    @Test
    void supportsAiScreeningExpiresWhenAiScreeningUntilOrPromotedUntilElapses() {
        Job activeJob = Job.builder()
                .status(JobStatus.PUBLISHED)
                .aiScreeningPolicyVersion(1)
                .aiScreeningPackageCode("MID_ECO_PLUS")
                .promotedUntil(ZonedDateTime.now().plusDays(7))
                .aiScreeningUntil(ZonedDateTime.now().plusDays(7))
                .build();
        activeJob.setId(UUID.randomUUID());
        assertTrue(activeJob.supportsAiScreening());

        Job expiredAiJob = Job.builder()
                .status(JobStatus.PUBLISHED)
                .aiScreeningPolicyVersion(1)
                .aiScreeningPackageCode("MID_ECO_PLUS")
                .promotedUntil(ZonedDateTime.now().plusDays(3))
                .aiScreeningUntil(ZonedDateTime.now().minusMinutes(5))
                .build();
        expiredAiJob.setId(UUID.randomUUID());
        assertFalse(expiredAiJob.supportsAiScreening());

        Job expiredPromotedFallbackJob = Job.builder()
                .status(JobStatus.PUBLISHED)
                .aiScreeningPolicyVersion(1)
                .aiScreeningPackageCode("STANDARD_EXTRA")
                .promotedUntil(ZonedDateTime.now().minusMinutes(1))
                .aiScreeningUntil(null)
                .build();
        expiredPromotedFallbackJob.setId(UUID.randomUUID());
        assertFalse(expiredPromotedFallbackJob.supportsAiScreening());
    }

    @Test
    void jobResponseExposesPromotedFlagAndPromotedUntil() {
        JobService service = new JobService(null, null);
        Company company = Company.builder().name("Acme").build();
        company.setId(UUID.randomUUID());

        Job promotedJob = Job.builder()
                .company(company)
                .title("Senior Backend")
                .industry("Technology")
                .status(JobStatus.PUBLISHED)
                .promotedUntil(ZonedDateTime.now().plusDays(5))
                .build();
        promotedJob.setId(UUID.randomUUID());
        JobResponse promotedResp = service.mapToResponse(promotedJob);
        assertTrue(promotedResp.isPromoted());
        assertNotNull(promotedResp.getPromotedUntil());

        Job expiredJob = Job.builder()
                .company(company)
                .title("Expired Boost")
                .industry("Technology")
                .status(JobStatus.PUBLISHED)
                .promotedUntil(ZonedDateTime.now().minusHours(1))
                .build();
        expiredJob.setId(UUID.randomUUID());
        assertFalse(service.mapToResponse(expiredJob).isPromoted());
    }
}
