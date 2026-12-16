package com.platform.recruitment;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.platform.recruitment.matching.SkillNormalizer;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SkillMatchingGoldenTest {
    @Test
    void conservativelyMatchesGroundedSkills() throws Exception {
        Path fixture = Path.of("..", "test-fixtures", "skill-matching-golden.json");
        if (!Files.exists(fixture)) fixture = Path.of("test-fixtures", "skill-matching-golden.json");
        var cases = new ObjectMapper().readTree(Files.readString(fixture));
        var normalizer = new SkillNormalizer();
        var errors = new java.util.ArrayList<String>();
        for (var item : cases) {
            String id = item.path("id").asText();
            String source = item.path("source").asText();
            var result = normalizer.findEvidence(item.path("target").asText(), source);
            boolean expected = item.path("expected").asBoolean();
            System.out.printf("SKILL_GOLDEN %s %b %b%n", id, expected, result.isPresent());
            if (expected != result.isPresent() || result.filter(e -> !source.contains(e)).isPresent()) errors.add(id);
        }
        assertTrue(errors.isEmpty(), errors.toString());
    }
    @Test
    void excludesInferredSkillLabelsWithoutChangingEmbeddingText() {
        var version = com.platform.recruitment.cv.CVVersion.builder().structuredJsonContent(
                """
                {"skills":[{"name":"Spring Framework","canonical":"Spring Boot",
                            "normalized_name":"Kubernetes","category":"BACKEND"}],
                 "summary":"Built a RESTful API."}
                """).build();
        var normalizer = new SkillNormalizer();
        String embedding = com.platform.recruitment.cv.ConfirmedCvInput.text(version);
        String evidence = com.platform.recruitment.cv.ConfirmedCvInput.skillEvidenceText(version);
        assertTrue(embedding.contains("Spring Boot") && embedding.contains("Kubernetes"));
        assertTrue(normalizer.findEvidence("Spring Boot", evidence).isEmpty());
        assertTrue(normalizer.findEvidence("Kubernetes", evidence).isEmpty());
        assertTrue(normalizer.findEvidence("Spring Framework", evidence).isPresent());
        assertTrue(normalizer.findEvidence("REST API", evidence).isPresent());
        org.junit.jupiter.api.Assertions.assertEquals(embedding.indexOf("RESTful"), evidence.indexOf("RESTful"));
    }

    @Test
    void evidenceOffsetSkipsEarlierNegatedOccurrence() {
        String source = "No experience with Node.js in 2020. Built a project with Node.js in 2024.";
        var evidence = new SkillNormalizer().findEvidenceWithOffset("Node.js", source).orElseThrow();
        org.junit.jupiter.api.Assertions.assertEquals(source.lastIndexOf("Node.js"), evidence.start());
    }

}