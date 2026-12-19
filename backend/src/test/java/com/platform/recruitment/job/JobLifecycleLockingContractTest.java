package com.platform.recruitment.job;

import jakarta.persistence.LockModeType;
import org.junit.jupiter.api.Test;
import org.springframework.data.jpa.repository.Lock;

import static org.junit.jupiter.api.Assertions.assertEquals;

class JobLifecycleLockingContractTest {
    @Test
    void applicationAndLifecycleMutationsUseTheSameExclusiveJobRowLock() throws Exception {
        Lock applicationLock = JobRepository.class.getMethod("findByIdForApply", java.util.UUID.class)
                .getAnnotation(Lock.class);
        Lock mutationLock = JobRepository.class.getMethod("findByIdForUpdate", java.util.UUID.class)
                .getAnnotation(Lock.class);

        assertEquals(LockModeType.PESSIMISTIC_WRITE, applicationLock.value());
        assertEquals(LockModeType.PESSIMISTIC_WRITE, mutationLock.value());
    }
}
