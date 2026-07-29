from services.skill_extractor import TAXONOMY, normalize_skill

BY_NAME = {item["canonical"].lower(): item for item in TAXONOMY}

def generate_roadmap(missing_skills):
    entries = [BY_NAME.get(normalize_skill(skill).lower(), {"canonical": skill, "displayName": skill, "prerequisites": [], "resources": []}) for skill in missing_skills]
    entries.sort(key=lambda entry: len(entry.get("prerequisites", [])))
    return [{
        "order": index + 1, "skill": entry["canonical"], "topic": entry.get("displayName", entry["canonical"]),
        "description": f'Learn the core concepts of {entry.get("displayName", entry["canonical"])} and apply them in a small project.',
        "prerequisites": entry.get("prerequisites", []), "learningResources": entry.get("resources", []),
        "estimatedHours": 6, "miniProject": f'Build and document a small {entry["canonical"]} project.'
    } for index, entry in enumerate(entries)]
