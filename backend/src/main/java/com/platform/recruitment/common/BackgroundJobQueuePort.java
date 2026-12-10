package com.platform.recruitment.common;

import java.util.UUID;

/** Port for enqueuing background processing jobs without coupling application to worker. */
public interface BackgroundJobQueuePort {
    UUID enqueue(UUID owner, String kind, UUID entity);
}
