import json
import os
import re
from pathlib import Path

TAXONOMY_PATH = Path(os.environ.get("SKILL_TAXONOMY_PATH", Path(__file__).parents[1] / "models" / "skill_taxonomy.json"))
with TAXONOMY_PATH.open(encoding="utf-8") as handle:
    TAXONOMY = json.load(handle)

ALIASES = {}
for item in TAXONOMY:
    ALIASES[item["canonical"].lower()] = item["canonical"]
    for alias in item.get("aliases", []):
        ALIASES[alias.lower()] = item["canonical"]

try:
    import spacy
    from spacy.matcher import PhraseMatcher
    NLP = spacy.load(os.environ.get("SPACY_MODEL", "en_core_web_sm"))
    MATCHER = PhraseMatcher(NLP.vocab, attr="LOWER")
    MATCHER.add("SKILLS", [NLP.make_doc(name) for name in ALIASES])
except Exception:
    NLP = MATCHER = None

def normalize_skill(value: str) -> str:
    cleaned = re.sub(r"\s+", " ", str(value).strip().lower())
    return ALIASES.get(cleaned, cleaned)

def extract_skills(text: str):
    if not text:
        return []
    found = {}
    lowered = text.lower()
    if NLP and MATCHER:
        document = NLP(text[:200000])
        for _, start, end in MATCHER(document):
            mention = document[start:end].text
            canonical = normalize_skill(mention)
            found[canonical] = max(found.get(canonical, 0), 0.92 if mention.lower() == canonical.lower() else 0.85)
    for alias, canonical in ALIASES.items():
        if re.search(r"(?<!\w)" + re.escape(alias) + r"(?!\w)", lowered):
            found[canonical] = max(found.get(canonical, 0), 0.9 if alias == canonical.lower() else 0.8)
    return [{"name": name, "normalizedName": name.lower(), "confidenceScore": round(confidence, 2)} for name, confidence in sorted(found.items())]
