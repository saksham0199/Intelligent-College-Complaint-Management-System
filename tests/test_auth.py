import os
import secrets
import unittest
from werkzeug.security import generate_password_hash

from support import TEST_DB_DIRECTORY

STUDENT_PASSWORD = secrets.token_urlsafe(24)
ADMIN_PASSWORD = secrets.token_urlsafe(24)
INCORRECT_PASSWORD = secrets.token_urlsafe(16)
os.environ["ADMIN_EMAIL"] = "admin@campuscare.local"
os.environ["ADMIN_PASSWORD"] = ADMIN_PASSWORD
import app as campus_app


class CampusCareTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        campus_app.app.config["TESTING"] = True

    @classmethod
    def tearDownClass(cls):
        TEST_DB_DIRECTORY.cleanup()

    def setUp(self):
        self.client = campus_app.app.test_client()
        conn = campus_app.db()
        existing_admin = conn.execute(
            "SELECT id FROM users WHERE email=?", ("admin@campuscare.local",)
        ).fetchone()
        if not existing_admin:
            conn.execute(
                "INSERT INTO users(email,name,password_hash,role,status,created_at) "
                "VALUES(?,?,?,?,?,?)",
                ("admin@campuscare.local", "College Administrator",
                 generate_password_hash(ADMIN_PASSWORD), "admin", "active",
                 campus_app.iso_now()),
            )
        else:
            conn.execute(
                "UPDATE users SET password_hash=? WHERE email=?",
                (generate_password_hash(ADMIN_PASSWORD), "admin@campuscare.local"),
            )
        conn.execute("DELETE FROM complaint_updates")
        conn.execute("DELETE FROM feedback")
        conn.execute("DELETE FROM notifications")
        conn.execute("DELETE FROM complaints")
        conn.execute("DELETE FROM users WHERE role='student'")
        conn.commit()
        conn.close()

    def register_student(self, email="student@campus.edu", student_id="STU100"):
        return self.client.post("/api/auth/register", json={
            "name": "Test Student",
            "studentId": student_id,
            "email": email,
            "department": "Computer Science",
            "academicYear": "Second Year",
            "password": STUDENT_PASSWORD,
            "confirmPassword": STUDENT_PASSWORD,
        })

    def login(self, identifier, password):
        return self.client.post("/api/auth/login", json={
            "identifier": identifier,
            "password": password,
            "remember": True,
        })

    def test_student_registration_login_logout(self):
        registered = self.register_student()
        self.assertEqual(registered.status_code, 201)
        student = registered.get_json()["user"]
        self.assertEqual(student["role"], "student")
        self.assertEqual(self.login("student@campus.edu", INCORRECT_PASSWORD).status_code, 401)
        self.client.post("/api/auth/logout")
        response = self.login("STU100", STUDENT_PASSWORD)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["user"]["role"], "student")
        self.assertEqual(self.client.get("/api/auth/session").status_code, 200)
        self.client.post("/api/auth/logout")
        self.assertEqual(self.client.get("/api/auth/session").status_code, 401)

    def test_missing_session_user_and_admin_access_are_denied(self):
        self.register_student()
        self.client.post("/api/auth/logout")
        self.login("STU100", STUDENT_PASSWORD)
        with self.client.session_transaction() as browser_session:
            student_id = browser_session["complaint_user_id"]
        conn = campus_app.db()
        conn.execute("DELETE FROM users WHERE id=?", (student_id,))
        conn.commit()
        conn.close()
        missing_profile = self.client.get("/api/auth/session")
        self.assertEqual(missing_profile.status_code, 401)
        self.assertIn("profile is unavailable", missing_profile.get_json()["error"])
        self.assertEqual(self.client.get("/api/admin/students").status_code, 401)

    def test_student_is_denied_admin_routes(self):
        self.register_student()
        self.assertEqual(self.client.get("/api/admin/students").status_code, 403)

    def test_public_registration_cannot_assign_admin_role(self):
        response = self.client.post("/api/auth/register", json={
            "name": "Role Probe",
            "studentId": "ROLE100",
            "email": "role-probe@campus.edu",
            "password": STUDENT_PASSWORD,
            "confirmPassword": STUDENT_PASSWORD,
            "role": "admin",
        })
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.get_json()["user"]["role"], "student")

    def test_student_submit_and_track_owns_complaint(self):
        self.register_student()
        response = self.client.post("/api/complaints", json={
            "title": "Library Wi-Fi is not working",
            "description": "The library internet has been unavailable during the afternoon.",
            "category": "Internet / Wi-Fi",
            "department": "Computer Lab",
            "location": "Central Library",
            "priority": "High",
        })
        self.assertEqual(response.status_code, 201)
        tracking_id = response.get_json()["complaint"]["tracking_id"]
        detail = self.client.get("/api/complaints/" + tracking_id)
        self.assertEqual(detail.status_code, 200)
        list_response = self.client.get("/api/complaints")
        self.assertEqual(len(list_response.get_json()["complaints"]), 1)

    def test_admin_update_notifies_student_and_resolved_feedback(self):
        self.register_student()
        submitted = self.client.post("/api/complaints", json={
            "title": "Broken classroom fan",
            "description": "The fan in classroom 302 is broken and unsafe.",
            "category": "Electricity",
            "location": "Room 302",
        })
        tracking_id = submitted.get_json()["complaint"]["tracking_id"]
        student_id = submitted.get_json()["complaint"]["student_id"]
        self.client.post("/api/auth/logout")
        admin_login = self.login("admin@campuscare.local", ADMIN_PASSWORD)
        self.assertEqual(admin_login.status_code, 200)
        update = self.client.put("/api/admin/complaints/" + tracking_id, json={
            "status": "Resolved",
            "department": "Maintenance",
            "assignedOfficer": "Facility Officer",
            "comment": "The fan has been repaired.",
            "resolutionNotes": "Replacement and safety test completed.",
        })
        self.assertEqual(update.status_code, 200)
        self.client.post("/api/auth/logout")
        self.login("STU100", STUDENT_PASSWORD)
        detail = self.client.get("/api/complaints/" + tracking_id).get_json()["complaint"]
        self.assertEqual(detail["status"], "Resolved")
        notifications = self.client.get("/api/notifications").get_json()["notifications"]
        self.assertTrue(any("Status changed to Resolved" in n["message"] for n in notifications))
        feedback = self.client.post("/api/complaints/" + tracking_id + "/feedback", json={
            "rating": 5,
            "comments": "Issue resolved quickly.",
        })
        self.assertEqual(feedback.status_code, 200)

    def test_student_cannot_view_another_students_complaint(self):
        self.register_student("one@campus.edu", "STU101")
        submitted = self.client.post("/api/complaints", json={
            "title": "Water leakage near entrance",
            "description": "There is continuous water leakage near the main entrance.",
            "category": "Water Supply",
        })
        tracking_id = submitted.get_json()["complaint"]["tracking_id"]
        self.client.post("/api/auth/logout")
        self.register_student("two@campus.edu", "STU102")
        detail = self.client.get("/api/complaints/" + tracking_id)
        self.assertEqual(detail.status_code, 403)


if __name__ == "__main__":
    unittest.main()
