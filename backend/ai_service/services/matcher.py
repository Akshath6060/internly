from functools import lru_cache
from services.skill_extractor import normalize_skill

MODEL_VERSION = "all-MiniLM-L6-v2-weighted-v1"

@lru_cache(maxsize=1)
def get_model():
    try:
        from sentence_transformers import SentenceTransformer
        return SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
    except Exception:
        return None

def semantic_score(student_names, required):
    model = get_model()
    if not model or not student_names or not required:
        return 0.0, []
    from sklearn.metrics.pairwise import cosine_similarity
    student_vectors = model.encode(student_names)
    required_vectors = model.encode(required)
    similarities = cosine_similarity(student_vectors, required_vectors)
    matches = []
    best_scores = []
    for required_index, required_skill in enumerate(required):
        student_index = similarities[:, required_index].argmax()
        score = float(similarities[student_index, required_index])
        best_scores.append(max(0, score))
        if score >= 0.65 and normalize_skill(student_names[student_index]) != normalize_skill(required_skill):
            matches.append({"studentSkill": student_names[student_index], "internshipSkill": required_skill, "similarity": round(score, 3)})
    return sum(best_scores) / len(best_scores), matches

def calculate_match(data):
    students = data.get("student_skills", [])
    required = [normalize_skill(skill) for skill in data.get("required_skills", [])]
    preferred = [normalize_skill(skill) for skill in data.get("preferred_skills", [])]
    names = [normalize_skill(skill.get("normalizedName") or skill.get("name")) if isinstance(skill, dict) else normalize_skill(skill) for skill in students]
    proficiency_values = {"beginner": 0.35, "intermediate": 0.6, "advanced": 0.85, "expert": 1}
    proficiency = [proficiency_values.get(skill.get("proficiencyLevel", "beginner"), .35) for skill in students if isinstance(skill, dict)]
    owned = set(names)
    exact = [skill for skill in required if skill in owned]
    exact_coverage = len(exact) / len(required) if required else 1
    semantic, semantic_matches = semantic_score(names, required)
    preferred_coverage = len([skill for skill in preferred if skill in owned]) / len(preferred) if preferred else 1
    project_text = " ".join(f'{project.get("title", "")} {project.get("description", "")} {" ".join(project.get("skills", []))}' for project in data.get("projects", []))
    project_relevance = len([skill for skill in required if skill in project_text.lower()]) / len(required) if required else 0
    proficiency_score = sum(proficiency) / len(proficiency) if proficiency else 0
    final = exact_coverage * .45 + semantic * .25 + preferred_coverage * .10 + project_relevance * .10 + proficiency_score * .10
    semantic_covered = {item["internshipSkill"] for item in semantic_matches}
    missing = [skill for skill in required if skill not in owned and skill not in semantic_covered]
    underdeveloped = [normalize_skill(skill.get("name")) for skill in students if isinstance(skill, dict) and normalize_skill(skill.get("name")) in required and skill.get("proficiencyLevel", "beginner") == "beginner"]
    return {
        "match_score": round(max(0, min(1, final)) * 100),
        "exact_matched_skills": exact, "semantic_matched_skills": semantic_matches,
        "missing_skills": missing, "missing_preferred_skills": [skill for skill in preferred if skill not in owned],
        "underdeveloped_skills": underdeveloped,
        "explanation": f"Score combines exact required coverage (45%), semantic similarity (25%), preferred coverage (10%), project relevance (10%), and proficiency (10%). {len(exact)} of {len(required)} required skills matched exactly.",
        "model_version": MODEL_VERSION if get_model() else "weighted-exact-fallback-v1"
    }
