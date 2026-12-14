package com.platform.recruitment.github;

import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/** Public module lookup service avoiding cross-module GitHubProfileRepository access. */
@Service
@RequiredArgsConstructor
public class GitHubProfileLookup {
    private final GitHubProfileRepository repository;

    public Optional<GitHubProfile> findByCandidateId(UUID candidateId) {
        return repository.findByCandidateId(candidateId);
    }
}
