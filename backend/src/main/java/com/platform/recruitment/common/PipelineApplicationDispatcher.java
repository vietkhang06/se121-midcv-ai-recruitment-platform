package com.platform.recruitment.common;

/** Port for triggering outbox dispatch and promotion from the background worker. */
public interface PipelineApplicationDispatcher {
    void dispatchOne();
    void promoteOne();
}
