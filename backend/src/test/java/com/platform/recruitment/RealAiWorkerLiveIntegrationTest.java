package com.platform.recruitment;

import com.platform.recruitment.ai.AiWorkerClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Phase 6: Real live integration test between Java Backend and FastAPI AI Worker (port 8000).
 * Verifies contract integrity, health check with configured provider embedding, and document extraction.
 */
public class RealAiWorkerLiveIntegrationTest {
    static final String LIVE_WORKER_URL = System.getenv().getOrDefault(
            "MIDCV_LIVE_WORKER_URL", "http://127.0.0.1:8000/internal/ai");

    private AiWorkerClient aiWorkerClient;

    @BeforeEach
    void setUp() {
        org.junit.jupiter.api.Assumptions.assumeTrue(
                isAiWorkerReachable(),
                "Không kết nối được AI Worker đã cấu hình cho ca hợp đồng live"
        );
        aiWorkerClient = new AiWorkerClient(LIVE_WORKER_URL);
    }

    static boolean isAiWorkerReachable() {
        try (java.net.Socket socket = new java.net.Socket()) {
            java.net.URI target = java.net.URI.create(LIVE_WORKER_URL);
            int port = target.getPort() >= 0 ? target.getPort() : ("https".equals(target.getScheme()) ? 443 : 80);
            socket.connect(new java.net.InetSocketAddress(target.getHost(), port), 500);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @Test
    @DisplayName("AI Worker Live Health Check verifies contract, configured provider embedding, and OCR status")
    void testLiveAiWorker_HealthCheckContract() {
        Map<String, Object> health = aiWorkerClient.checkHealth();

        assertNotNull(health, "Health check response should not be null");
        assertEquals("UP", health.get("status"));

        // Verify document extraction sub-status
        assertTrue(health.containsKey("documentExtraction"));
        Map<String, Object> docExtraction = (Map<String, Object>) health.get("documentExtraction");
        assertEquals("UP", docExtraction.get("status"));

        // Verify standardized configured provider embedding model contract
        assertTrue(health.containsKey("embedding"), "Health response should contain embedding configuration");
        Map<String, Object> embedding = (Map<String, Object>) health.get("embedding");
        assertFalse(embedding.get("model").toString().isBlank());
        assertEquals(1024, ((Number) embedding.get("dimension")).intValue());
        assertEquals("openai_compatible", embedding.get("provider"));
    }

    @Test
    @DisplayName("AI Worker Live Document Extraction handles plain text extraction contract")
    void testLiveAiWorker_ExtractDocumentContract() {
        String testText = "Nguyen Van A\nSenior Software Engineer\nSkills: Java 21, Spring Boot, PostgreSQL, Docker";
        Map<String, Object> result = aiWorkerClient.extractDocument(
                null,
                "resume.txt",
                "text/plain",
                testText
        );

        assertNotNull(result, "Document extraction response should not be null");
        assertEquals("EXTRACTED", result.get("status"));
        assertNotNull(result.get("rawText"));
        assertTrue(result.get("rawText").toString().contains("Java 21"));
        assertNotNull(result.get("checksum"));
    }
}
