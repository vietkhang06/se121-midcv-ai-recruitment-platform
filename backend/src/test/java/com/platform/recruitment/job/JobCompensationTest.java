package com.platform.recruitment.job;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.*;

class JobCompensationTest {
    @Test
    void validatesAmountsAndModeWithoutTreatingZeroAsUndisclosed() {
        var request = new CreateJobRequest();
        request.setSalaryMode(JobCompensation.Mode.FIXED);
        assertFalse(request.isSalaryModeValid());
        request.setMinSalary(BigDecimal.ZERO);
        request.setMaxSalary(BigDecimal.ZERO.setScale(2));
        assertTrue(request.isSalaryModeValid());
        request.setSalaryMode(JobCompensation.Mode.RANGE);
        assertFalse(request.isSalaryModeValid());
        request.setMaxSalary(BigDecimal.TEN);
        assertTrue(request.isSalaryModeValid());
        request.setMinSalary(BigDecimal.valueOf(11));
        assertFalse(request.isSalaryRangeValid());
        request.setSalaryCurrency("BAD");
        assertFalse(request.isSalaryCurrencyValid());
    }

    @Test
    void readsLegacyBoundsAndPreservesExtendedMetadataOnUnchangedOldClientEdit() {
        var job = Job.builder().minSalary(BigDecimal.TEN).build();
        assertEquals(JobCompensation.Mode.FROM, JobCompensation.mode(job));
        assertEquals(JobCompensation.Period.MONTH, job.getSalaryPeriod());
        job.setMaxSalary(BigDecimal.TEN);
        job.setSalaryMode(JobCompensation.Mode.STIPEND);
        job.setSalaryPeriod(JobCompensation.Period.DAY);
        var request = new CreateJobRequest();
        request.setMinSalary(BigDecimal.TEN.setScale(2));
        request.setMaxSalary(BigDecimal.TEN.setScale(2));
        assertTrue(JobCompensation.sameLegacyAmounts(job, request));
        request.setMaxSalary(BigDecimal.ONE);
        assertFalse(JobCompensation.sameLegacyAmounts(job, request));
    }
}
