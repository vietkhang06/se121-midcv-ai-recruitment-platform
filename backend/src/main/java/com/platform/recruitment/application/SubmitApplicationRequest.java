package com.platform.recruitment.application;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.util.UUID;

@Data
public class SubmitApplicationRequest {

    @NotNull(message = "Job ID is required")
    private UUID jobId;

    @NotNull(message = "CV ID is required")
    private UUID cvId;

    /** Legacy input retained for audit/compatibility; never gates employer matching. */
    private Boolean aiAnalysisConsent;
    // Optional for older API clients. The new UI echoes the server-issued selection revisions.
    private UUID expectedCvVersionId;
    private String expectedJobRevision;
}
