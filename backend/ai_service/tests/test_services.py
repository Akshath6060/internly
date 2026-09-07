import unittest
from app import create_app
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


class AppTests(unittest.TestCase):
    def setUp(self):
        self.client = create_app().test_client()

    def test_root_describes_healthy_service(self):
        response = self.client.get("/")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["success"])
        self.assertEqual(response.get_json()["data"]["health"], "/api/health")

    def test_unknown_route_remains_not_found(self):
        response = self.client.get("/missing")

        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.get_json()["error"]["code"], "NOT_FOUND")

if __name__ == "__main__":
    unittest.main()
