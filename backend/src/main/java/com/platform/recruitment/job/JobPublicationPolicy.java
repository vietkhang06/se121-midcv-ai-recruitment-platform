package com.platform.recruitment.job;

import com.platform.recruitment.user.User;

/** Recruitment module contract for publication eligibility and company entitlements. */
public interface JobPublicationPolicy {
    void publish(User user, Job job);
}
