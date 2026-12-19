package com.platform.recruitment.job;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface JobRepository extends JpaRepository<Job, UUID>, org.springframework.data.jpa.repository.JpaSpecificationExecutor<Job> {
    // Application creation and lifecycle mutations share an exclusive job-row lock. This
    // serializes apply-vs-close/delete and simultaneous duplicate submissions.
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("SELECT j FROM Job j WHERE j.id=:id")
    java.util.Optional<Job> findByIdForApply(@org.springframework.data.repository.query.Param("id") UUID id);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("SELECT j FROM Job j WHERE j.id=:id")
    java.util.Optional<Job> findByIdForUpdate(@org.springframework.data.repository.query.Param("id") UUID id);

    List<Job> findByCompanyId(UUID companyId);
    Page<Job> findByCompanyId(UUID companyId, Pageable pageable);
    List<Job> findByStatus(JobStatus status);
    List<Job> findByStatusAndIndustry(JobStatus status, String industry);
    Page<Job> findByStatusAndIndustry(JobStatus status, String industry, Pageable pageable);
    long countByStatus(JobStatus status);
    @org.springframework.data.jpa.repository.Query("SELECT COUNT(j) FROM Job j WHERE j.status = :status AND j.company.operationalStatus = :opStatus AND (j.applicationDeadline IS NULL OR j.applicationDeadline >= :today)")
    long countRecruitingByDeadline(
            @org.springframework.data.repository.query.Param("status") JobStatus status,
            @org.springframework.data.repository.query.Param("opStatus") com.platform.recruitment.company.CompanyOperationalStatus opStatus,
            @org.springframework.data.repository.query.Param("today") java.time.LocalDate today);

    @org.springframework.data.jpa.repository.Query(value = "SELECT EXISTS (SELECT 1 FROM applications WHERE job_id = :jobId) OR EXISTS (SELECT 1 FROM recruitment_campaign_jobs WHERE job_id = :jobId) OR EXISTS (SELECT 1 FROM candidate_saved_jobs WHERE job_id = :jobId) OR EXISTS (SELECT 1 FROM recruiter_credit_transactions WHERE job_id = :jobId)", nativeQuery = true)
    boolean hasProtectedHistory(@org.springframework.data.repository.query.Param("jobId") UUID jobId);
    Page<Job> findByStatus(JobStatus status, Pageable pageable);
    Page<Job> findByTitleContainingIgnoreCase(String title, Pageable pageable);
    Page<Job> findByTitleContainingIgnoreCaseAndStatus(String title, JobStatus status, Pageable pageable);

    @org.springframework.data.jpa.repository.Query("SELECT j FROM Job j WHERE j.status = :status AND j.company.operationalStatus = :opStatus AND (j.applicationDeadline IS NULL OR j.applicationDeadline >= :today)")
    Page<Job> findByStatusAndCompanyOperationalStatus(
            @org.springframework.data.repository.query.Param("status") JobStatus status,
            @org.springframework.data.repository.query.Param("opStatus") com.platform.recruitment.company.CompanyOperationalStatus opStatus,
            @org.springframework.data.repository.query.Param("today") java.time.LocalDate today,
            Pageable pageable);

    @org.springframework.data.jpa.repository.Query("SELECT j FROM Job j WHERE j.status = :status AND j.industry = :industry AND j.company.operationalStatus = :opStatus AND (j.applicationDeadline IS NULL OR j.applicationDeadline >= :today)")
    Page<Job> findByStatusAndIndustryAndCompanyOperationalStatus(
            @org.springframework.data.repository.query.Param("status") JobStatus status,
            @org.springframework.data.repository.query.Param("industry") String industry,
            @org.springframework.data.repository.query.Param("opStatus") com.platform.recruitment.company.CompanyOperationalStatus opStatus,
            @org.springframework.data.repository.query.Param("today") java.time.LocalDate today,
            Pageable pageable);
}
