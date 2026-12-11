package com.platform.recruitment.embedding;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

/**
 * VK-VECTOR-01: Live end-to-end embedding + Pgvector cosine similarity verification
 * on a disposable PostgreSQL database.
 */
@EnabledIfEnvironmentVariable(named = "MIDCV_RUN_DISPOSABLE_DB_TESTS", matches = "true")
class PgvectorLiveDisposablePostgresTest {

    private static final Set<String> FORBIDDEN_DB_NAMES = Set.of(
            "airecruit_db", "postgres", "prod", "production", "demo", "staging", "midcv", "midcv_prod"
    );
    private static final ObjectMapper MAPPER = new ObjectMapper();

    private static JdbcTemplate jdbc;
    private final List<UUID> createdVersions = new ArrayList<>();
    private final List<UUID> createdDocs = new ArrayList<>();
    private final List<UUID> createdUsers = new ArrayList<>();

    @BeforeAll
    static void initDb() {
        String url = requireEnv("MIDCV_DISPOSABLE_DB_URL");
        String user = requireEnv("MIDCV_DISPOSABLE_DB_USER");
        String password = requireEnv("MIDCV_DISPOSABLE_DB_PASSWORD");
        assertSafeDbName(extractDbName(url));

        DriverManagerDataSource ds = new DriverManagerDataSource();
        ds.setDriverClassName("org.postgresql.Driver");
        ds.setUrl(url);
        ds.setUsername(user);
        ds.setPassword(password);

        jdbc = new JdbcTemplate(ds);
        assertSafeDbName(jdbc.queryForObject("SELECT current_database()", String.class));
        Flyway.configure().dataSource(ds).locations("classpath:db/migration").load().migrate();
    }

    private static String requireEnv(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing env: " + name);
        return value.trim();
    }

    private static String extractDbName(String jdbcUrl) {
        URI uri = URI.create(jdbcUrl.substring("jdbc:".length()));
        return uri.getPath().substring(1).toLowerCase(Locale.ROOT);
    }

    private static void assertSafeDbName(String dbName) {
        String normalized = dbName == null ? "" : dbName.trim().toLowerCase(Locale.ROOT);
        if (normalized.isEmpty() || FORBIDDEN_DB_NAMES.contains(normalized)
                || (!normalized.contains("test") && !normalized.contains("disposable") && !normalized.contains("sandbox"))) {
            throw new IllegalStateException("Refusing protected DB: " + normalized);
        }
    }

    @AfterEach
    void cleanUp() {
        for (UUID id : createdVersions) jdbc.update("DELETE FROM document_versions WHERE id = ?", id);
        for (UUID id : createdDocs) jdbc.update("DELETE FROM documents WHERE id = ?", id);
        for (UUID id : createdUsers) jdbc.update("DELETE FROM users WHERE id = ?", id);
        createdVersions.clear();
        createdDocs.clear();
        createdUsers.clear();
    }

    private float[] fetchLiveEmbedding(String text, String baseUrl, String model) throws Exception {
        String payload = MAPPER.writeValueAsString(Map.of("model", model, "input", text));
        HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl.replaceAll("/+$", "") + "/embeddings"))
                .timeout(Duration.ofSeconds(30))
                .header("Content-Type", "application/json")
                .header("Authorization", "Bearer ollama")
                .POST(HttpRequest.BodyPublishers.ofString(payload, StandardCharsets.UTF_8))
                .build();
        HttpResponse<String> resp = client.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        assertEquals(200, resp.statusCode(), "Embedding endpoint must return HTTP 200");
        JsonNode arr = MAPPER.readTree(resp.body()).path("data").get(0).path("embedding");
        assertEquals(1024, arr.size(), "Embedding dimensionality must be 1024");
        float[] vec = new float[arr.size()];
        for (int i = 0; i < arr.size(); i++) {
            vec[i] = (float) arr.get(i).asDouble();
            assertTrue(Float.isFinite(vec[i]), "Embedding component must be finite");
        }
        return vec;
    }

    private static String toPgVectorLiteral(float[] vec) {
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < vec.length; i++) {
            if (i > 0) sb.append(',');
            sb.append(vec[i]);
        }
        return sb.append(']').toString();
    }

    private static String sha256(String text) throws Exception {
        byte[] hash = MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder();
        for (byte b : hash) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    private UUID persistVectorVersion(UUID ownerId, String kind, String text, String model, float[] vec) throws Exception {
        UUID docId = UUID.randomUUID();
        jdbc.update("INSERT INTO documents(id, owner_id, kind, title) VALUES (?, ?, ?, ?)", docId, ownerId, kind, kind + " live vector");
        createdDocs.add(docId);

        UUID verId = UUID.randomUUID();
        String vecLit = vec != null ? toPgVectorLiteral(vec) : null;
        String sha = sha256(text);
        jdbc.update("""
                INSERT INTO document_versions(id, document_id, version_no, source_sha, embedding_text, embedding_source_sha, embedding_model, embedding_dimension, embedding, state)
                VALUES (?, ?, 1, ?, ?, ?, ?, ?, CAST(? AS vector), ?)
                """, verId, docId, sha, text, sha, model, vecLit != null ? 1024 : null, vecLit, vecLit != null ? "READY" : "QUEUED");
        createdVersions.add(verId);
        return verId;
    }

    @Test
    @DisplayName("VK-VECTOR-01: Live 1024-dim embeddings persist and rank Java CV > Marketing CV via Pgvector cosine")
    void liveEmbeddingsPersistAndComputeRealPgvectorCosineSimilarity() throws Exception {
        String embUrl = Optional.ofNullable(System.getenv("MIDCV_EMBEDDING_BASE_URL")).orElse("http://localhost:11434/v1");
        String embModel = Optional.ofNullable(System.getenv("MIDCV_EMBEDDING_MODEL")).orElse("bge-m3:latest");

        UUID userId = UUID.randomUUID();
        jdbc.update("INSERT INTO users(id, email, password_hash, role, account_plan, account_status, email_verified, is_active) VALUES (?,?, 'hash', 'CANDIDATE', 'STANDARD', 'ACTIVE', true, true)",
                userId, "vec-" + userId + "@example.test");
        createdUsers.add(userId);

        String jdText = "Senior Java Backend Engineer with Spring Boot, PostgreSQL, REST API and Docker experience";
        String javaCvText = "Java Backend Developer with 3 years Spring Boot, PostgreSQL, Docker and microservices";
        String mktCvText = "Digital Marketing Specialist focusing on Facebook Ads, SEO, copywriting and branding";

        float[] jdVec = fetchLiveEmbedding(jdText, embUrl, embModel);
        float[] javaVec = fetchLiveEmbedding(javaCvText, embUrl, embModel);
        float[] mktVec = fetchLiveEmbedding(mktCvText, embUrl, embModel);

        UUID jdVer = persistVectorVersion(userId, "JD", jdText, embModel, jdVec);
        UUID javaVer = persistVectorVersion(userId, "CV", javaCvText, embModel, javaVec);
        UUID mktVer = persistVectorVersion(userId, "CV", mktCvText, embModel, mktVec);
        UUID missingVer = persistVectorVersion(userId, "CV", "Pending CV", embModel, null);

        Double javaCosine = jdbc.queryForObject(
                "SELECT 1 - (cv.embedding <=> jd.embedding) FROM document_versions cv, document_versions jd WHERE cv.id=? AND jd.id=? AND cv.state='READY' AND jd.state='READY'",
                Double.class, javaVer, jdVer);
        Double mktCosine = jdbc.queryForObject(
                "SELECT 1 - (cv.embedding <=> jd.embedding) FROM document_versions cv, document_versions jd WHERE cv.id=? AND jd.id=? AND cv.state='READY' AND jd.state='READY'",
                Double.class, mktVer, jdVer);

        assertNotNull(javaCosine);
        assertNotNull(mktCosine);
        assertTrue(javaCosine > mktCosine, "Java CV cosine (" + javaCosine + ") must exceed Marketing CV (" + mktCosine + ")");

        // Also verify production PgvectorCosineSimilarity helper (requires 1024-dim, matching model, READY, source SHA)
        PgvectorCosineSimilarity simService = new PgvectorCosineSimilarity(jdbc);
        var javaScore = simService.evaluatePgvectorSemanticSimilarity(javaVer, jdVer);
        var mktScore = simService.evaluatePgvectorSemanticSimilarity(mktVer, jdVer);
        assertNotNull(javaScore, "Live pgvector similarity must return non-null score for READY 1024-dim vectors");
        assertNotNull(mktScore);
        assertTrue(javaScore.compareTo(mktScore) > 0, "Java score (" + javaScore + ") must exceed Marketing (" + mktScore + ")");
        assertNull(simService.evaluatePgvectorSemanticSimilarity(missingVer, jdVer), "Missing vector must return null");

        UUID mismatchedModelVer = persistVectorVersion(userId, "CV", javaCvText, "other-model-v99", javaVec);
        assertNull(simService.evaluatePgvectorSemanticSimilarity(mismatchedModelVer, jdVer), "Mismatched model must return null");
    }
}
