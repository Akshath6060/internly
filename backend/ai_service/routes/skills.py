from flask import Blueprint, jsonify, request
from services.resume_parser import parse_resume
from services.skill_extractor import extract_skills, normalize_skill
from services.matcher import calculate_match
from services.roadmap import generate_roadmap

skills_blueprint = Blueprint("skills", __name__)

@skills_blueprint.post("/resume/extract")
def resume_extract():
    file = request.files.get("resume")
    if not file:
        return jsonify({"success": False, "error": {"code": "FILE_REQUIRED", "message": "A resume is required."}}), 422
    text = parse_resume(file.read(), file.mimetype)
    return jsonify({"text": text, "skills": extract_skills(text)})

@skills_blueprint.post("/extract-skills")
def skill_extract():
    data = request.get_json(silent=True) or {}
    return jsonify({"skills": extract_skills(data.get("text", ""))})

@skills_blueprint.post("/internship-skills")
def internship_skills():
    data = request.get_json(silent=True) or {}
    text = f'{data.get("title", "")} {data.get("description", "")} {" ".join(data.get("responsibilities", []))}'
    return jsonify({"skills": extract_skills(text)})

@skills_blueprint.post("/normalize-skill")
def skill_normalize():
    data = request.get_json(silent=True) or {}
    return jsonify({"normalized": normalize_skill(data.get("skill", ""))})

@skills_blueprint.post("/match-skills")
def match_skills():
    return jsonify(calculate_match(request.get_json(silent=True) or {}))

@skills_blueprint.post("/roadmap-recommendation")
def roadmap():
    data = request.get_json(silent=True) or {}
    return jsonify({"steps": generate_roadmap(data.get("missing_skills", []))})
