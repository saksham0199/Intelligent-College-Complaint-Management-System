import unittest
import support
import app as campus_app


class IntelligentRulesTests(unittest.TestCase):
    def test_category_department_rules(self):
        self.assertEqual(campus_app.category_department("Internet / Wi-Fi"), "Computer Lab")
        self.assertEqual(campus_app.category_department("Hostel Problems"), "Hostel")

    def test_priority_rules(self):
        self.assertEqual(
            campus_app.priority_suggestion("Fire in laboratory", "Smoke and flames"),
            "Urgent",
        )
        self.assertEqual(
            campus_app.priority_suggestion("Broken chair", "The chair is damaged"),
            "High",
        )
        self.assertEqual(
            campus_app.priority_suggestion("Library lighting", "A light is dim"),
            "Medium",
        )

    def test_ai_analyze_requires_authentication(self):
        client = campus_app.app.test_client()
        response = client.post("/api/ai/analyze", json={
            "title": "Wi-Fi issue",
            "description": "Internet is unavailable in the computer lab.",
        })
        self.assertEqual(response.status_code, 401)


if __name__ == "__main__":
    unittest.main()
