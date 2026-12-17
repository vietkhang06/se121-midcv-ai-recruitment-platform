package com.platform.recruitment.job;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.ZonedDateTime;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class JobResponse {

    private UUID id;
    private String applicationRevision;
    private boolean aiScreeningAvailable;
    private boolean promoted;
    private ZonedDateTime promotedUntil;
    private UUID companyId;
    private String companyName;
    private boolean companyVerified;
    private String title;
    private String industry;
    private String industryOther;
    private String seniority;
    private String seniorityOther;
    private JobStatus status;
    private BigDecimal minSalary;
    private BigDecimal maxSalary;
    private Boolean salaryNegotiable;
    private String salaryCurrency;
    private JobCompensation.Mode salaryMode;
    private JobCompensation.Period salaryPeriod;
    private JobCompensation.Basis salaryBasis;
    private String bonusDescription;
    private String commissionDescription;
    private String allowanceDescription;
    private String location;
    private String employmentType;
    private String employmentTypeOther;
    private String description;
    private String descriptionHtml;

    private String responsibilitiesHtml;

    private Integer vacancyCount;
    private ZonedDateTime publishedAt;

    private LocalDate applicationDeadline;
    private List<String> occupationCodes;
    private List<String> responsibilities;
    private List<RequirementResponse> requirements;
    private ZonedDateTime createdAt;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RequirementResponse {
        private UUID id;
        private String skillName;
        private RequirementType requirementType;
        private Integer minYearsExp;
    }
}
