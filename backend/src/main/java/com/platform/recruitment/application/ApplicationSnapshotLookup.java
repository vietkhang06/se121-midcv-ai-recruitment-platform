package com.platform.recruitment.application;

import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/** Public module lookup service avoiding cross-module ApplicationCVSnapshotRepository access. */
@Service
@RequiredArgsConstructor
public class ApplicationSnapshotLookup {
    private final ApplicationCVSnapshotRepository repository;

    public Optional<ApplicationCVSnapshot> findByApplicationId(UUID applicationId) {
        return repository.findByApplicationId(applicationId);
    }
}
