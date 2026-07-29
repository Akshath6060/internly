import unittest
from services.skill_extractor import extract_skills, normalize_skill
from services.matcher import calculate_match
from services.roadmap import generate_roadmap

class ServiceTests(unittest.TestCase):
    def test_alias_normalisation_and_extraction(self):
        self.assertEqual(normalize_skill("ReactJS"), "React")
        names = [item["name"] for item in extract_skills("Built a ReactJS app with NodeJS and Mongo.")]
        self.assertIn("React", names)
        self.assertIn("Node.js", names)

    def test_weighted_match_is_bounded_and_explained(self):
        result = calculate_match({"student_skills": [{"name": "JavaScript", "proficiencyLevel": "advanced"}], "required_skills": ["JavaScript", "React"], "preferred_skills": []})
        self.assertGreaterEqual(result["match_score"], 0)
        self.assertLessEqual(result["match_score"], 100)
        self.assertIn("45%", result["explanation"])

    def test_roadmap_uses_curated_urls(self):
        steps = generate_roadmap(["TypeScript"])
        self.assertTrue(steps[0]["learningResources"][0]["url"].startswith("https://"))

if __name__ == "__main__":
    unittest.main()
