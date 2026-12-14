package com.platform.recruitment.company;

import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;

/** Seed gateway keeping CompanyRepository and RecruiterProfileRepository encapsulated. */
@Service
@RequiredArgsConstructor
public class CompanySeedGateway {
    private final CompanyRepository companyRepository;
    private final RecruiterProfileRepository recruiterProfileRepository;

    public Page<Company> findByNameContainingIgnoreCase(String name, Pageable pageable) {
        return companyRepository.findByNameContainingIgnoreCase(name, pageable);
    }

    public Company saveCompany(Company company) {
        return companyRepository.save(company);
    }

    public Optional<RecruiterProfile> findRecruiterByUserId(UUID userId) {
        return recruiterProfileRepository.findByUserId(userId);
    }

    public RecruiterProfile saveRecruiterAndFlush(RecruiterProfile profile) {
        return recruiterProfileRepository.saveAndFlush(profile);
    }
}
