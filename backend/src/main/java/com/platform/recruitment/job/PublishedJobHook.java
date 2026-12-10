package com.platform.recruitment.job;

import com.platform.recruitment.user.User;

/** Hook invoked when a job is published so optional product integrations stay decoupled. */
public interface PublishedJobHook {
    void grantDemoPackageOnPublish(Job publishedJob, User recruiterUser);
}
