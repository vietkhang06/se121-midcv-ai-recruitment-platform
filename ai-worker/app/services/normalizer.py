import re

# Canonical Technology & Skill Normalization Mapping
ALIAS_MAP = {
    "spring framework": "Spring Framework",
    "springboot": "Spring Boot",
    "spring-boot": "Spring Boot",
    "postgres": "PostgreSQL",
    "postgresql": "PostgreSQL",
    "pgvector": "Pgvector",
    "react native": "React Native",
    "react js": "React",
    "reactjs": "React",
    "react.js": "React",
    "vuejs": "Vue.js",
    "vue.js": "Vue.js",
    "node": "Node.js",
    "nodejs": "Node.js",
    "node.js": "Node.js",
    "typescript": "TypeScript",
    "ts": "TypeScript",
    "js": "JavaScript",
    "javascript": "JavaScript",
    "ga4": "Google Analytics 4",
    "google analytics": "Google Analytics 4",
    "google analytics 4": "Google Analytics 4",
    "aws": "Amazon Web Services (AWS)",
    "amazon web services": "Amazon Web Services (AWS)",
    "k8s": "Kubernetes",
    "kubernetes": "Kubernetes",
    "docker": "Docker",
    "golang": "Go",
    "go language": "Go",
    "lập trình go": "Go",
    "lập trình java": "Java",
    "core java": "Java",
    "sql": "SQL",
    "css": "CSS",
    "html": "HTML",
    "api": "API",
    "rest": "REST",
    "rest api": "RESTful API",
    "rest apis": "RESTful API",
    "restful": "RESTful API",
    "restful api": "RESTful API",
    "restful apis": "RESTful API",
    "ci/cd": "CI/CD",
    "fastapi": "FastAPI",
}

# Explicit Distinct Technologies that MUST NOT be merged
DISTINCT_PAIRS = {
    ("java", "javascript"),
    ("c", "c++"),
    ("c#", "c++"),
    ("go", "google analytics"),
}

def normalize_skill_name(raw_skill: str) -> str:
    if not raw_skill:
        return ""
    
    clean_skill = raw_skill.strip()
    lower_skill = clean_skill.lower()
    
    if lower_skill in ALIAS_MAP:
        return ALIAS_MAP[lower_skill]
    
    # Capitalize first letter of each word if not in map
    return " ".join(word.capitalize() for word in clean_skill.split())


AMBIGUOUS_TERMS = {"go", "node", "ts"}
_TECH_CONTEXT = re.compile(
    r"(?:skills?|kỹ năng|programming|lập trình|ngôn ngữ|using|with|built in|written in|"
    r"experience (?:in|with)|sử dụng|thành thạo)\s*:?\s*$", re.IGNORECASE
)
_NEGATED_CONTEXT = re.compile(
    r"\b(?:no experience (?:with|in)|without experience (?:with|in)|never used|"
    r"không có kinh nghiệm(?: (?:với|về))?|chưa dùng|chưa sử dụng|không biết)"
    r"\s+(?:[\w+#.-]+\s*[,/&]?\s+){0,8}$", re.IGNORECASE
)
_CLAUSE_SEPARATOR = re.compile(
    r"(?<=\.)\s+|[;\n]|\b(?:but|however|nhưng|tuy nhiên)\b\s*[:,]?\s*|"
    r",\s*(?=(?:built|used|developed|worked with|sử dụng|phát triển|triển khai)\b)",
    re.IGNORECASE,
)


def skill_terms(skill: str) -> list[str]:
    canonical = normalize_skill_name(skill)
    return list(dict.fromkeys([skill.strip(), canonical, *(
        alias for alias, name in ALIAS_MAP.items() if name.casefold() == canonical.casefold()
    )]))


def skill_boundary_pattern(term: str) -> str:
    return r"(?<![\w+#.])" + re.escape(term.strip()) + r"(?![\w+#]|\.\w)"


def find_skill_evidence(skill: str, source: str) -> re.Match[str] | None:
    """Chỉ trả về từ hoặc bí danh có thể trích dẫn nguyên văn."""
    if not skill or not skill.strip() or not source:
        return None
    canonical = normalize_skill_name(skill)
    for term in skill_terms(skill):
        pattern = skill_boundary_pattern(term)
        if canonical == "React":
            pattern += r"(?![ -]+native\b)"
        for match in re.finditer(pattern, source, re.IGNORECASE):
            prefix = _CLAUSE_SEPARATOR.split(source[:match.start()])[-1].lstrip()
            if canonical == "API" and re.search(r"\b(?:rest|restful)\s+$", prefix, re.IGNORECASE):
                continue
            if _NEGATED_CONTEXT.search(prefix):
                continue
            if term.casefold() in AMBIGUOUS_TERMS:
                suffix = source[match.end():].split("\n", 1)[0]
                standalone = not prefix.strip(" -*•") and not suffix.strip(" .;,:")
                if not standalone and not _TECH_CONTEXT.search(prefix):
                    continue
            return match
    return None
