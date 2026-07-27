import os
import re
import math
from flask import Flask, request, jsonify

app = Flask(__name__)

# List of known skills for NLP extraction
KNOWN_SKILLS = [
    'React', 'JavaScript', 'TypeScript', 'CSS', 'HTML', 'Git', 'Node.js', 
    'MongoDB', 'Python', 'SQL', 'Figma', 'Testing', 'REST APIs', 
    'Machine Learning', 'Java', 'DSA', 'MySQL', 'UX Research', 
    'Prototyping', 'Docker', 'AWS', 'C++', 'Go', 'Express', 'Tailwind'
]

# Attempt to load spaCy
nlp = None
try:
    import spacy
    try:
        nlp = spacy.load("en_core_web_sm")
    except OSError:
        # Programmatically download the model if missing
        from spacy.cli import download
        print("spaCy model 'en_core_web_sm' not found. Downloading...")
        download("en_core_web_sm")
        nlp = spacy.load("en_core_web_sm")
except Exception as e:
    print(f"Warning: spaCy could not be initialized: {e}. Falling back to Regex NLP.")

# Attempt to load scikit-learn
has_sklearn = False
try:
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.metrics.pairwise import cosine_similarity
    has_sklearn = True
except Exception as e:
    print(f"Warning: scikit-learn not available: {e}. Using pure-python mathematical similarity.")


def extract_skills_regex(text):
    """Fallback skill extractor using regex word boundaries."""
    text_lower = text.lower()
    extracted = []
    for skill in KNOWN_SKILLS:
        # Match word boundaries or special characters like C++, Node.js
        pattern = r'\b' + re.escape(skill.lower()) + r'\b'
        if '+' in skill or '.' in skill:
            pattern = re.escape(skill.lower())
        if re.search(pattern, text_lower):
            extracted.append(skill)
    return extracted


def extract_skills_spacy(text):
    """spaCy-based skill extraction using rule matching or phrase matching."""
    if not nlp:
        return extract_skills_regex(text)
    
    doc = nlp(text)
    # Simple token/phrase matching on noun chunks and tokens
    extracted = set()
    text_lower = text.lower()
    
    for token in doc:
        token_text = token.text.strip()
        # Direct check
        for skill in KNOWN_SKILLS:
            if skill.lower() == token_text.lower():
                extracted.add(skill)
    
    # Noun chunks for multi-word skills like "Machine Learning" or "REST APIs"
    for chunk in doc.noun_chunks:
        chunk_text = chunk.text.lower().strip()
        for skill in KNOWN_SKILLS:
            if skill.lower() in chunk_text:
                extracted.add(skill)
                
    # Fallback to regex scan to make sure we didn't miss anything
    regex_skills = extract_skills_regex(text)
    extracted.update(regex_skills)
    
    return list(extracted)


def calculate_cosine_similarity(student_skills, required_skills):
    """Calculates cosine similarity between two sets of skills."""
    if not required_skills:
        return 1.0  # If no skills are required, it's a perfect match
    if not student_skills:
        return 0.0

    # 1. Using scikit-learn if available
    if has_sklearn:
        try:
            student_str = " ".join(student_skills)
            required_str = " ".join(required_skills)
            vectorizer = TfidfVectorizer().fit_transform([student_str, required_str])
            vectors = vectorizer.toarray()
            sim = cosine_similarity([vectors[0]], [vectors[1]])[0][0]
            return float(sim)
        except Exception as ex:
            print(f"Error calculating similarity with sklearn: {ex}. Falling back...")
            
    # 2. Pure-python Boolean Vector Cosine Similarity
    all_skills = list(set(student_skills + required_skills))
    v1 = [1 if skill in student_skills else 0 for skill in all_skills]
    v2 = [1 if skill in required_skills else 0 for skill in all_skills]
    
    dot_product = sum(a * b for a, b in zip(v1, v2))
    norm_a = math.sqrt(sum(a * a for a in v1))
    norm_b = math.sqrt(sum(b * b for b in v2))
    
    if norm_a == 0 or norm_b == 0:
        return 0.0
        
    return dot_product / (norm_a * norm_b)


@app.route('/api/extract-skills', methods=['POST'])
def handle_extract_skills():
    data = request.get_json() or {}
    text = data.get('text', '')
    if not text:
        return jsonify({'skills': []})
    
    if nlp:
        skills = extract_skills_spacy(text)
    else:
        skills = extract_skills_regex(text)
        
    return jsonify({'skills': list(set(skills))})


@app.route('/api/match-skills', methods=['POST'])
def handle_match_skills():
    data = request.get_json() or {}
    student_skills = data.get('student_skills', [])
    required_skills = data.get('required_skills', [])
    
    # Normalize inputs
    student_skills = [s.strip() for s in student_skills if s.strip()]
    required_skills = [s.strip() for s in required_skills if s.strip()]
    
    similarity = calculate_cosine_similarity(student_skills, required_skills)
    
    # Scale similarity score to a 0-100 score
    match_score = int(similarity * 100)
    
    # Determine missing skills
    student_set = set(s.lower() for s in student_skills)
    missing = [s for s in required_skills if s.lower() not in student_set]
    
    return jsonify({
        'match_score': match_score,
        'missing_skills': missing
    })


@app.route('/api/roadmap-recommendation', methods=['POST'])
def handle_roadmap_recommendation():
    data = request.get_json() or {}
    missing_skills = data.get('missing_skills', [])
    
    # Simple catalog mapping missing skills to courses/topics
    roadmap_catalog = {
        'typescript': {
            'title': 'TypeScript Foundations',
            'lessons': 8,
            'time': '6 hrs',
            'resource': 'TypeScript Handbook'
        },
        'testing': {
            'title': 'Testing React applications',
            'lessons': 7,
            'time': '5 hrs',
            'resource': 'React Testing Library docs'
        },
        'node.js': {
            'title': 'Node.js & Express REST APIs',
            'lessons': 10,
            'time': '8 hrs',
            'resource': 'Node.js Dev Guide'
        },
        'mongodb': {
            'title': 'MongoDB Schema Design & Aggregations',
            'lessons': 6,
            'time': '4 hrs',
            'resource': 'MongoDB University'
        },
        'python': {
            'title': 'Python Programming Basics',
            'lessons': 9,
            'time': '7 hrs',
            'resource': 'Python.org Tutorial'
        },
        'machine learning': {
            'title': 'Introduction to ML & scikit-learn',
            'lessons': 12,
            'time': '10 hrs',
            'resource': 'Scikit-Learn Tutorials'
        },
        'figma': {
            'title': 'UI/UX Design in Figma',
            'lessons': 5,
            'time': '4 hrs',
            'resource': 'Figma Learning Portal'
        }
    }
    
    recommendations = []
    for skill in missing_skills:
        skill_lower = skill.lower()
        if skill_lower in roadmap_catalog:
            recommendations.append({
                'skill': skill,
                **roadmap_catalog[skill_lower]
            })
        else:
            recommendations.append({
                'skill': skill,
                'title': f'{skill} Essentials',
                'lessons': 5,
                'time': '3 hrs',
                'resource': f'Official {skill} Documentation'
            })
            
    return jsonify({'recommendations': recommendations})


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='127.0.0.1', port=port, debug=False)
