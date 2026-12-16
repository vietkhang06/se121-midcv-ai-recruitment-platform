package com.platform.recruitment.taxonomy;

import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.annotation.PostConstruct;
import java.text.Normalizer;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Skill & Terminology Taxonomy Service (4-tier deterministic resolution).
 */
@Service
public class TaxonomyService {
  private static final Logger log = LoggerFactory.getLogger(TaxonomyService.class);
  public static final String TAXONOMY_VERSION = "v1.0";

  public enum MatchType {
    EXACT_CANONICAL,
    EXACT_ALIAS,
    NORMALIZED_CANONICAL,
    NORMALIZED_ALIAS
  }

  public enum TaxonomyStatus {
    UNINITIALIZED,
    READY,
    EMPTY,
    UNAVAILABLE
  }

  public record TaxonomySkill(
      UUID id,
      String canonicalName,
      String normalizedName,
      String category,
      String description,
      String source,
      String version,
      boolean active) {}

  public record TaxonomyAlias(
      UUID id,
      UUID skillId,
      String alias,
      String normalizedAlias,
      String source,
      boolean active) {}

  public record TaxonomyMatch(
      TaxonomySkill skill,
      String matchedTerm,
      MatchType matchType) {
    public String canonicalName() {
      return skill.canonicalName();
    }
  }

  public record TaxonomySearchResult(
      UUID id,
      String canonicalName,
      String normalizedName,
      String category,
      String description,
      boolean isCustom) {}


  private final JdbcTemplate jdbc;

  private volatile TaxonomyStatus status = TaxonomyStatus.UNINITIALIZED;
  private volatile String lastError = null;

  // In-memory lookup tables for deterministic O(1) resolution
  private final Map<String, TaxonomySkill> exactCanonicalMap = new ConcurrentHashMap<>();
  private final Map<String, TaxonomySkill> exactAliasMap = new ConcurrentHashMap<>();
  private final Map<String, TaxonomySkill> normCanonicalMap = new ConcurrentHashMap<>();
  private final Map<String, TaxonomySkill> normAliasMap = new ConcurrentHashMap<>();

  // Collision tracking: normalized keys that map to more than 1 distinct skill
  private final Set<String> collidedKeys = ConcurrentHashMap.newKeySet();

  public TaxonomyService(@Autowired(required = false) JdbcTemplate jdbc) {
    this.jdbc = jdbc;
    if (jdbc == null) {
      this.status = TaxonomyStatus.EMPTY;
    }
  }

  @PostConstruct
  public void init() {
    if (jdbc != null) {
      try {
        refresh();
      } catch (Exception e) {
        log.warn("TaxonomyService: Could not load taxonomy from DB on startup (tables may not exist yet): {}", e.getMessage());
      }
    }
  }

  public TaxonomyStatus getStatus() {
    return status;
  }

  public String getLastError() {
    return lastError;
  }

  public Set<String> getCollidedKeys() {
    return Collections.unmodifiableSet(collidedKeys);
  }

  public boolean hasCollision(String normKey) {
    return normKey != null && collidedKeys.contains(normKey);
  }

  public void setStatusForTesting(TaxonomyStatus status, String lastError) {
    this.status = status;
    this.lastError = lastError;
  }

  public static String normalizeKey(String s) {
    if (s == null) return "";
    return Normalizer.normalize(s.trim(), Normalizer.Form.NFD)
        .replaceAll("\\p{M}", "")
        .replace('Đ', 'd')
        .replace('đ', 'd')
        .toLowerCase(Locale.ROOT)
        .replaceAll("[^\\p{L}\\p{N}+#]", "");
  }

  private static boolean permitsAlias(String raw, TaxonomySkill skill) {
    String target = normalizeKey(skill.canonicalName());
    return switch (normalizeKey(raw)) {
      case "springframework", "spring", "springcloud", "springmvc",
           "reactnative", "pgvector", "rest", "api" -> normalizeKey(raw).equals(target);
      case "webapi", "webapis" -> "api".equals(target);
      default -> true;
    };
  }

  public Optional<TaxonomyMatch> lookup(String rawTerm) {
    if (rawTerm == null) return Optional.empty();
    String term = rawTerm.trim();
    if (term.isEmpty()) return Optional.empty();

    // 1. Exact canonical
    TaxonomySkill directCanonical = exactCanonicalMap.get(term);
    if (directCanonical != null) {
      return Optional.of(new TaxonomyMatch(directCanonical, term, MatchType.EXACT_CANONICAL));
    }

    // 2. Exact alias
    TaxonomySkill directAlias = exactAliasMap.get(term);
    if (directAlias != null && permitsAlias(term, directAlias)) {
      return Optional.of(new TaxonomyMatch(directAlias, term, MatchType.EXACT_ALIAS));
    }

    // 3 & 4. Normalized lookup
    String normKey = normalizeKey(term);
    if (!normKey.isEmpty()) {
      if (!collidedKeys.contains(normKey)) {
        TaxonomySkill normCanonical = normCanonicalMap.get(normKey);
        if (normCanonical != null) {
          return Optional.of(new TaxonomyMatch(normCanonical, term, MatchType.NORMALIZED_CANONICAL));
        }

        TaxonomySkill normAlias = normAliasMap.get(normKey);
        if (normAlias != null && permitsAlias(term, normAlias)) {
          return Optional.of(new TaxonomyMatch(normAlias, term, MatchType.NORMALIZED_ALIAS));
        }
      } else {
        log.warn("Taxonomy lookup for '{}' (key '{}') encountered collision; skipping ambiguous normalized resolution", term, normKey);
      }
    }

    return Optional.empty();
  }

  public String resolveCanonical(String rawTerm, String fallback) {
    return lookup(rawTerm).map(TaxonomyMatch::canonicalName).orElse(fallback);
  }

  public boolean isKnown(String rawTerm) {
    return lookup(rawTerm).isPresent();
  }

  public List<TaxonomySearchResult> searchSkills(String query, int limit) {
    int max = (limit <= 0) ? 10 : Math.min(limit, 30);
    String q = query != null ? query.trim() : "";
    if (q.isEmpty()) {
      return exactCanonicalMap.values().stream()
          .limit(max)
          .map(s -> new TaxonomySearchResult(s.id(), s.canonicalName(), s.normalizedName(), s.category(), s.description(), false))
          .toList();
    }
    String normQ = normalizeKey(q);
    Map<UUID, TaxonomySearchResult> results = new LinkedHashMap<>();

    // 1. Prefix on canonical name
    for (TaxonomySkill s : exactCanonicalMap.values()) {
      if (s.canonicalName().toLowerCase(Locale.ROOT).startsWith(q.toLowerCase(Locale.ROOT))
          || (!normQ.isEmpty() && s.normalizedName().startsWith(normQ))) {
        results.put(s.id(), new TaxonomySearchResult(s.id(), s.canonicalName(), s.normalizedName(), s.category(), s.description(), false));
        if (results.size() >= max) return new ArrayList<>(results.values());
      }
    }

    // 2. Prefix on aliases
    for (Map.Entry<String, TaxonomySkill> e : exactAliasMap.entrySet()) {
      String alias = e.getKey();
      TaxonomySkill s = e.getValue();
      if (alias.toLowerCase(Locale.ROOT).startsWith(q.toLowerCase(Locale.ROOT))
          || (!normQ.isEmpty() && normalizeKey(alias).startsWith(normQ))) {
        results.putIfAbsent(s.id(), new TaxonomySearchResult(s.id(), s.canonicalName(), s.normalizedName(), s.category(), s.description(), false));
        if (results.size() >= max) return new ArrayList<>(results.values());
      }
    }

    // 3. Substring containment on canonical name
    for (TaxonomySkill s : exactCanonicalMap.values()) {
      if (s.canonicalName().toLowerCase(Locale.ROOT).contains(q.toLowerCase(Locale.ROOT))
          || (!normQ.isEmpty() && s.normalizedName().contains(normQ))) {
        results.putIfAbsent(s.id(), new TaxonomySearchResult(s.id(), s.canonicalName(), s.normalizedName(), s.category(), s.description(), false));
        if (results.size() >= max) return new ArrayList<>(results.values());
      }
    }

    // 4. Substring containment on aliases
    for (Map.Entry<String, TaxonomySkill> e : exactAliasMap.entrySet()) {
      String alias = e.getKey();
      TaxonomySkill s = e.getValue();
      if (alias.toLowerCase(Locale.ROOT).contains(q.toLowerCase(Locale.ROOT))
          || (!normQ.isEmpty() && normalizeKey(alias).contains(normQ))) {
        results.putIfAbsent(s.id(), new TaxonomySearchResult(s.id(), s.canonicalName(), s.normalizedName(), s.category(), s.description(), false));
        if (results.size() >= max) return new ArrayList<>(results.values());
      }
    }

    // 5. Query from database if active and need more
    if (jdbc != null && results.size() < max) {
      try {
        List<TaxonomySearchResult> dbResults = jdbc.query(
            "SELECT id, canonical_name, normalized_name, category, description FROM taxonomy_skills "
                + "WHERE active = true AND (canonical_name ILIKE ? OR normalized_name ILIKE ?) LIMIT ?",
            (rs, rowNum) ->
                new TaxonomySearchResult(
                    rs.getObject("id", UUID.class),
                    rs.getString("canonical_name"),
                    rs.getString("normalized_name"),
                    rs.getString("category"),
                    rs.getString("description"),
                    false),
            "%" + q + "%", "%" + normQ + "%", max - results.size());
        for (TaxonomySearchResult r : dbResults) {
          results.putIfAbsent(r.id(), r);
        }
      } catch (Exception ignored) {}
    }

    return new ArrayList<>(results.values());
  }

  public List<TaxonomySearchResult> searchSkills(String query, String category, int limit) {
    int max = (limit <= 0) ? 10 : Math.min(limit, 30);
    List<TaxonomySearchResult> all = searchSkills(query, max * 2);
    if (category != null && !category.isBlank() && !"ALL".equalsIgnoreCase(category)) {
      return all.stream()
          .filter(s -> s.category() != null && s.category().equalsIgnoreCase(category.trim()))
          .limit(max)
          .toList();
    }
    return all.stream().limit(max).toList();
  }


  public void normalizeDocumentSkills(JsonNode document) {
    if (document == null) return;
    if (status == TaxonomyStatus.UNAVAILABLE) {
      throw new CustomException(
          ErrorCode.INTERNAL_SERVER_ERROR,
          "Hệ thống chuẩn hóa kỹ năng tạm thời không khả dụng: " + lastError);
    }
    normalizeSkillArray(document.path("skills"));
    normalizeSkillArray(document.path("otherRequirements"));
  }

  private void normalizeSkillArray(JsonNode arrayNode) {
    if (arrayNode == null || !arrayNode.isArray()) return;
    for (JsonNode item : arrayNode) {
      if (item instanceof ObjectNode obj) {
        JsonNode canonicalNode = obj.get("canonical");
        String currentCanonical = canonicalNode != null && canonicalNode.isTextual() ? canonicalNode.asText() : "";
        JsonNode nameNode = obj.get("name");
        String originalName = nameNode != null && nameNode.isTextual() ? nameNode.asText() : "";

        // Attempt lookup by original name first, then current canonical
        String lookupTerm = !originalName.isBlank() ? originalName : currentCanonical;
        Optional<TaxonomyMatch> match = lookup(lookupTerm);

        if (match.isPresent()) {
          TaxonomySkill skill = match.get().skill();
          obj.put("canonical", skill.canonicalName());
          obj.put("category", skill.category());
          obj.put("taxonomyMatch", match.get().matchType().name());
          obj.put("taxonomyVersion", TAXONOMY_VERSION);
        } else {
          // An unrecognized reviewed name cannot inherit a stale inferred identity.
          if (!originalName.isBlank()) {
            obj.put("canonical", originalName);
            obj.remove("taxonomyMatch");
            obj.remove("taxonomyVersion");
          }
        }
      }
    }
  }

  public synchronized void registerSkill(TaxonomySkill skill, List<String> aliases) {
    if (skill == null || !skill.active()) return;

    exactCanonicalMap.put(skill.canonicalName(), skill);
    String normCanonical = normalizeKey(skill.canonicalName());
    if (!normCanonical.isEmpty()) {
      TaxonomySkill existing = normCanonicalMap.put(normCanonical, skill);
      if (existing != null && !existing.id().equals(skill.id())) {
        collidedKeys.add(normCanonical);
        normCanonicalMap.remove(normCanonical);
      }
    }

    if (aliases != null) {
      for (String alias : aliases) {
        if (alias == null || alias.isBlank()) continue;
        String trimmedAlias = alias.trim();
        exactAliasMap.put(trimmedAlias, skill);
        String normAlias = normalizeKey(trimmedAlias);
        if (!normAlias.isEmpty()) {
          TaxonomySkill existing = normAliasMap.put(normAlias, skill);
          if (existing != null && !existing.id().equals(skill.id())) {
            collidedKeys.add(normAlias);
            normAliasMap.remove(normAlias);
          }
        }
      }
    }

    this.status = TaxonomyStatus.READY;
  }

  public synchronized void loadFromMemory(List<TaxonomySkill> skills, List<TaxonomyAlias> aliases) {
    exactCanonicalMap.clear();
    exactAliasMap.clear();
    normCanonicalMap.clear();
    normAliasMap.clear();
    collidedKeys.clear();

    if (skills == null || skills.isEmpty()) {
      this.status = TaxonomyStatus.EMPTY;
      return;
    }

    Map<UUID, TaxonomySkill> skillsById = new HashMap<>();
    for (TaxonomySkill skill : skills) {
      skillsById.put(skill.id(), skill);
      exactCanonicalMap.put(skill.canonicalName(), skill);
      if (!skill.normalizedName().isEmpty()) {
        TaxonomySkill existing = normCanonicalMap.put(skill.normalizedName(), skill);
        if (existing != null && !existing.id().equals(skill.id())) {
          collidedKeys.add(skill.normalizedName());
          normCanonicalMap.remove(skill.normalizedName());
        }
      }
    }

    if (aliases != null) {
      for (TaxonomyAlias alias : aliases) {
        TaxonomySkill skill = skillsById.get(alias.skillId());
        if (skill != null) {
          exactAliasMap.put(alias.alias(), skill);
          if (!alias.normalizedAlias().isEmpty()) {
            TaxonomySkill existing = normAliasMap.put(alias.normalizedAlias(), skill);
            if (existing != null && !existing.id().equals(skill.id())) {
              collidedKeys.add(alias.normalizedAlias());
              normAliasMap.remove(alias.normalizedAlias());
            }
          }
        }
      }
    }

    this.status = TaxonomyStatus.READY;
  }

  public synchronized void refresh() {
    if (jdbc == null) {
      this.status = exactCanonicalMap.isEmpty() ? TaxonomyStatus.EMPTY : TaxonomyStatus.READY;
      return;
    }

    try {
      List<TaxonomySkill> skillRows =
          jdbc.query(
              "SELECT id, canonical_name, normalized_name, category, description, source, version, active "
                  + "FROM taxonomy_skills WHERE active = true",
              (rs, rowNum) ->
                  new TaxonomySkill(
                      rs.getObject("id", UUID.class),
                      rs.getString("canonical_name"),
                      rs.getString("normalized_name"),
                      rs.getString("category"),
                      rs.getString("description"),
                      rs.getString("source"),
                      rs.getString("version"),
                      rs.getBoolean("active")));

      Map<UUID, TaxonomySkill> skillsById = new HashMap<>();
      Map<String, TaxonomySkill> newExactCanonical = new HashMap<>();
      Map<String, TaxonomySkill> newNormCanonical = new HashMap<>();
      Set<String> newCollided = new HashSet<>();

      for (TaxonomySkill skill : skillRows) {
        UUID id = skill.id();
        skillsById.put(id, skill);
        newExactCanonical.put(skill.canonicalName(), skill);
        if (!skill.normalizedName().isEmpty()) {
          TaxonomySkill existing = newNormCanonical.put(skill.normalizedName(), skill);
          if (existing != null && !existing.id().equals(skill.id())) {
            newCollided.add(skill.normalizedName());
            newNormCanonical.remove(skill.normalizedName());
          }
        }
      }

      List<TaxonomyAlias> aliasRows =
          jdbc.query(
              "SELECT id, skill_id, alias, normalized_alias, source, active "
                  + "FROM taxonomy_aliases WHERE active = true",
              (rs, rowNum) ->
                  new TaxonomyAlias(
                      rs.getObject("id", UUID.class),
                      rs.getObject("skill_id", UUID.class),
                      rs.getString("alias"),
                      rs.getString("normalized_alias"),
                      rs.getString("source"),
                      rs.getBoolean("active")));

      Map<String, TaxonomySkill> newExactAlias = new HashMap<>();
      Map<String, TaxonomySkill> newNormAlias = new HashMap<>();

      for (TaxonomyAlias r : aliasRows) {
        UUID skillId = r.skillId();
        TaxonomySkill skill = skillsById.get(skillId);
        if (skill != null) {
          String alias = r.alias();
          String normAlias = r.normalizedAlias();
          newExactAlias.put(alias, skill);
          if (normAlias != null && !normAlias.isEmpty()) {
            TaxonomySkill existing = newNormAlias.put(normAlias, skill);
            if (existing != null && !existing.id().equals(skill.id())) {
              newCollided.add(normAlias);
              newNormAlias.remove(normAlias);
            }
          }
        }
      }

      exactCanonicalMap.clear();
      exactCanonicalMap.putAll(newExactCanonical);

      exactAliasMap.clear();
      exactAliasMap.putAll(newExactAlias);

      normCanonicalMap.clear();
      normCanonicalMap.putAll(newNormCanonical);

      normAliasMap.clear();
      normAliasMap.putAll(newNormAlias);

      collidedKeys.clear();
      collidedKeys.addAll(newCollided);

      if (skillsById.isEmpty()) {
        this.status = TaxonomyStatus.EMPTY;
        log.info("TaxonomyService: Database contains 0 active skills (TaxonomyStatus.EMPTY)");
      } else {
        this.status = TaxonomyStatus.READY;
        log.info("TaxonomyService: Loaded {} skills and {} aliases from database (TaxonomyStatus.READY)",
            skillsById.size(), newExactAlias.size());
      }
      this.lastError = null;

    } catch (Exception e) {
      this.status = TaxonomyStatus.UNAVAILABLE;
      this.lastError = e.getMessage();
      log.error("TaxonomyService: Failed to load from database: {}", e.getMessage(), e);
      throw e;
    }
  }

  public int skillCount() {
    return exactCanonicalMap.size();
  }

  public int aliasCount() {
    return exactAliasMap.size();
  }

  public Map<String, Object> listSkillsForAdmin(String query, Boolean active, int page, int size) {
    if (jdbc == null) return Map.of("content", List.of(), "totalElements", 0L);
    StringBuilder sql = new StringBuilder("SELECT id, canonical_name, normalized_name, category, description, source, version, active FROM taxonomy_skills WHERE 1=1 ");
    List<Object> params = new ArrayList<>();
    if (query != null && !query.isBlank()) {
      sql.append("AND (LOWER(canonical_name) LIKE ? OR LOWER(normalized_name) LIKE ? OR LOWER(category) LIKE ?) ");
      String q = "%" + query.trim().toLowerCase() + "%";
      params.add(q);
      params.add(q);
      params.add(q);
    }
    if (active != null) {
      sql.append("AND active = ? ");
      params.add(active);
    }

    String countSql = "SELECT COUNT(*) FROM (" + sql.toString() + ") AS c";
    Long total = jdbc.queryForObject(countSql, Long.class, params.toArray());

    sql.append("ORDER BY canonical_name ASC LIMIT ? OFFSET ?");
    params.add(size);
    params.add(page * size);

    List<TaxonomySkill> skills = jdbc.query(sql.toString(), (rs, rowNum) -> new TaxonomySkill(
        rs.getObject("id", UUID.class),
        rs.getString("canonical_name"),
        rs.getString("normalized_name"),
        rs.getString("category"),
        rs.getString("description"),
        rs.getString("source"),
        rs.getString("version"),
        rs.getBoolean("active")
    ), params.toArray());

    Map<String, Object> result = new LinkedHashMap<>();
    result.put("content", skills);
    result.put("totalElements", total != null ? total : 0L);
    result.put("page", page);
    result.put("size", size);
    return result;
  }

  public synchronized UUID createSkill(String canonicalName, String category, String description, List<String> aliases) {
    if (jdbc == null) return UUID.randomUUID();
    String norm = normalizeKey(canonicalName);
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO taxonomy_skills(id, canonical_name, normalized_name, category, description, source, version, active) VALUES (?, ?, ?, ?, ?, 'ADMIN', 'v1', true)",
        id, canonicalName.trim(), norm, category.trim(), description != null ? description.trim() : null);
    if (aliases != null) {
      for (String a : aliases) {
        if (a != null && !a.isBlank()) {
          jdbc.update("INSERT INTO taxonomy_aliases(id, skill_id, alias, normalized_alias, source, active) VALUES (?, ?, ?, ?, 'ADMIN', true) ON CONFLICT DO NOTHING",
              UUID.randomUUID(), id, a.trim(), normalizeKey(a));
        }
      }
    }
    refresh();
    return id;
  }

  public synchronized boolean toggleSkillActive(UUID skillId) {
    if (jdbc == null) return false;
    Boolean current = jdbc.queryForObject("SELECT active FROM taxonomy_skills WHERE id = ?", Boolean.class, skillId);
    boolean next = current == null || !current;
    jdbc.update("UPDATE taxonomy_skills SET active = ?, updated_at = now() WHERE id = ?", next, skillId);
    jdbc.update("UPDATE taxonomy_aliases SET active = ? WHERE skill_id = ?", next, skillId);
    refresh();
    return next;
  }
}
