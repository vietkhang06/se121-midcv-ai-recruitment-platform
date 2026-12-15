package com.platform.recruitment.matching;

import com.platform.recruitment.taxonomy.TaxonomyService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Explicit technology aliases only; substring similarity is NOT equivalent qualification. */
@Component
public class SkillNormalizer {
    private final TaxonomyService taxonomyService;

    public SkillNormalizer() { this.taxonomyService = null; }

    @Autowired
    public SkillNormalizer(@Autowired(required = false) TaxonomyService taxonomyService) {
        this.taxonomyService = taxonomyService;
    }

    private static final Set<String> AMBIGUOUS_TERMS = Set.of("go", "node", "ts");
    private static final Pattern CLAUSE_SEPARATOR = Pattern.compile(
            "(?<=\\.)\\s+|[;\\n]|\\b(?:but|however|nhưng|tuy nhiên)\\b\\s*[:,]?\\s*|"
                    + ",\\s*(?=(?:built|used|developed|worked with|sử dụng|phát triển|triển khai)\\b)",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern TECH_CONTEXT = Pattern.compile(
            "(?:skills?|kỹ năng|programming|lập trình|ngôn ngữ|using|with|built in|written in|"
                    + "experience (?:in|with)|sử dụng|thành thạo)\\s*:?\\s*$",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern SPECIFIC_REST_PREFIX = Pattern.compile("\\b(?:rest|restful)\\s+$", Pattern.CASE_INSENSITIVE);
    private static final Pattern NEGATED_CONTEXT = Pattern.compile(
            "\\b(?:no experience (?:with|in)|without experience (?:with|in)|never used|"
                    + "không có kinh nghiệm(?: (?:với|về))?|chưa dùng|chưa sử dụng|không biết)"
                    + "\\s+(?:[\\p{L}\\p{N}_+#.-]+\\s*[,/&]?\\s+){0,8}$",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    private static final Map<String, String> ALIAS_MAP = new HashMap<>();
    private static final Map<String, Set<String>> SYNONYMS_MAP = new HashMap<>();

    static {
        registerAlias("js", "javascript");
        registerAlias("javascript", "javascript");
        registerAlias("ts", "typescript");
        registerAlias("typescript", "typescript");
        registerAlias("core java", "java");
        registerAlias("lập trình java", "java");
        registerAlias("rest api", "restful api");
        registerAlias("rest apis", "restful api");
        registerAlias("restful", "restful api");
        registerAlias("restful apis", "restful api");
        registerAlias("restful api", "restful api");
        registerAlias("react js", "react");
        registerAlias("go language", "go");
        registerAlias("lập trình go", "go");
        registerAlias("postgres", "postgresql");
        registerAlias("postgresql", "postgresql");
        registerAlias("k8s", "kubernetes");
        registerAlias("kubernetes", "kubernetes");
        registerAlias("react", "react");
        registerAlias("reactjs", "react");
        registerAlias("react.js", "react");
        registerAlias("vue", "vue.js");
        registerAlias("vuejs", "vue.js");
        registerAlias("vue.js", "vue.js");
        registerAlias("node", "node.js");
        registerAlias("nodejs", "node.js");
        registerAlias("node.js", "node.js");
        registerAlias("golang", "go");
        registerAlias("springboot", "spring boot");
        registerAlias("spring-boot", "spring boot");
        registerAlias("spring boot", "spring boot");
        // Spring Framework is related to, but not automatically equivalent to Spring Boot.
        registerAlias("spring framework", "spring framework");
        registerAlias("ga4", "google analytics 4");
        registerAlias("google analytics 4", "google analytics 4");
        registerAlias("aws", "amazon web services");
        registerAlias("amazon web services", "amazon web services");
        registerAlias("docker", "docker");
    }

    private static void registerAlias(String alias, String canonical) {
        String lowerAlias = alias.toLowerCase(Locale.ROOT).trim();
        String lowerCanonical = canonical.toLowerCase(Locale.ROOT).trim();
        ALIAS_MAP.put(lowerAlias, lowerCanonical);
        SYNONYMS_MAP.computeIfAbsent(lowerCanonical, k -> new LinkedHashSet<>()).add(lowerAlias);
        SYNONYMS_MAP.get(lowerCanonical).add(lowerCanonical);
    }

    public String getCanonicalName(String skill) {
        if (skill == null || skill.isBlank()) return "";
        String lower = skill.toLowerCase(Locale.ROOT).trim();
        if (ALIAS_MAP.containsKey(lower)) return ALIAS_MAP.get(lower);
        if (taxonomyService != null) {
            Optional<TaxonomyService.TaxonomyMatch> resolved = taxonomyService.lookup(skill);
            if (resolved.isPresent()) {
                String name = resolved.get().canonicalName().toLowerCase(Locale.ROOT).trim();
                return ALIAS_MAP.getOrDefault(name, name);
            }
        }
        return lower;
    }

    public boolean matchesSkill(String targetSkill, String sourceText) {
        return findEvidence(targetSkill, sourceText).isPresent();
    }

    /** Returns the exact substring observed in the CV, never a generated pseudo-quotation. */
    public Optional<String> findEvidence(String targetSkill, String sourceText) {
        return findEvidenceWithOffset(targetSkill, sourceText).map(SkillEvidence::quote);
    }

    public record SkillEvidence(String quote, int start) {}

    public Optional<SkillEvidence> findEvidenceWithOffset(String targetSkill, String sourceText) {
        if (targetSkill == null || targetSkill.isBlank() || sourceText == null || sourceText.isBlank())
            return Optional.empty();
        String target = targetSkill.toLowerCase(Locale.ROOT).trim();
        String canonical = getCanonicalName(target);
        LinkedHashSet<String> terms = new LinkedHashSet<>();
        terms.add(target);
        terms.add(canonical);
        terms.addAll(SYNONYMS_MAP.getOrDefault(canonical, Set.of()));
        for (String term : terms) {
            // Unicode-aware boundaries prevent C/C++, Java/JavaScript, React/ReactNative etc.
            String pattern = "(?<![\\p{L}\\p{N}_+#])" + Pattern.quote(term)
                    + "(?!(?:[\\p{L}\\p{N}_+#]|\\.[\\p{L}\\p{N}_+#]))";
            if (canonical.equals("react")) {
                // A bare React requirement is not proven by mentioning React Native alone.
                pattern += "(?![ -]+native\\b)";
            }
            Matcher match = Pattern.compile(pattern, Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE)
                    .matcher(sourceText);
            while (match.find()) {
                String[] clauses = CLAUSE_SEPARATOR.split(sourceText.substring(0, match.start()), -1);
                String prefix = clauses[clauses.length - 1].stripLeading();
                if (canonical.equals("api") && SPECIFIC_REST_PREFIX.matcher(prefix).find()) continue;
                if (NEGATED_CONTEXT.matcher(prefix).find()) continue;
                if (AMBIGUOUS_TERMS.contains(term)) {
                    int lineEnd = sourceText.indexOf('\n', match.end());
                    String suffix = sourceText.substring(match.end(), lineEnd < 0 ? sourceText.length() : lineEnd);
                    boolean standalone = prefix.matches("[ *•-]*") && suffix.matches("[ .;,:]*");
                    if (!standalone && !TECH_CONTEXT.matcher(prefix).find()) continue;
                }
                return Optional.of(new SkillEvidence(match.group(), match.start()));
            }
        }
        return Optional.empty();
    }
}
