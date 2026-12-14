package com.platform.recruitment.job;

import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/** Seed gateway keeping JobRepository encapsulated inside the job module. */
@Service
@RequiredArgsConstructor
public class JobSeedGateway {
    private final JobRepository jobRepository;

    public List<Job> findByCompanyId(UUID companyId) {
        return jobRepository.findByCompanyId(companyId);
    }

    public Job saveAndFlush(Job job) {
        return jobRepository.saveAndFlush(job);
    }
}
