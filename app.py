import os
import re
import json
import sqlite3
import secrets
import tempfile
import urllib.request
from datetime import datetime, timedelta

from flask import Flask, jsonify, request, send_from_directory, session
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename


BASE_DIR = os.path.dirname(os.path.abspath(__file__))
VERCEL_RUNTIME = os.environ.get("VERCEL") == "1"
RUNTIME_DATA_DIR = (
    os.path.join(tempfile.gettempdir(), "campuscare")
    if VERCEL_RUNTIME
    else BASE_DIR
)
DB_PATH = os.environ.get(
    "COMPLAINT_DB_PATH",
    os.path.join(RUNTIME_DATA_DIR, "complaints.db"),
)
UPLOAD_DIR = os.path.join(RUNTIME_DATA_DIR, "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

app = Flask(
    __name__,
    static_folder=os.path.join(BASE_DIR, "static"),
    template_folder=os.path.join(BASE_DIR, "templates"),
)
app.config["SECRET_KEY"] = os.environ.get("FLASK_SECRET", secrets.token_hex(32))
app.config["PERMANENT_SESSION_LIFETIME"] = timedelta(days=30)
app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024


def db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def iso_now():
    return datetime.now().isoformat(timespec="seconds")


def init_db():
    conn = db()
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT UNIQUE,
            student_id TEXT UNIQUE,
            name TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('student','admin')),
            department TEXT,
            academic_year TEXT,
            status TEXT NOT NULL DEFAULT 'active',
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS departments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            email TEXT
        );
        CREATE TABLE IF NOT EXISTS complaints (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            tracking_id TEXT NOT NULL UNIQUE,
            student_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            description TEXT NOT NULL,
            category TEXT NOT NULL,
            department TEXT,
            location TEXT,
            priority TEXT NOT NULL DEFAULT 'Medium',
            is_anonymous INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'Pending',
            assigned_officer TEXT,
            attachment_name TEXT,
            resolution_notes TEXT,
            rejection_reason TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            resolved_at TEXT,
            FOREIGN KEY(student_id) REFERENCES users(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS complaint_updates (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            complaint_id INTEGER NOT NULL,
            status TEXT,
            comment TEXT,
            actor_id INTEGER,
            created_at TEXT NOT NULL,
            FOREIGN KEY(complaint_id) REFERENCES complaints(id) ON DELETE CASCADE,
            FOREIGN KEY(actor_id) REFERENCES users(id)
        );
        CREATE TABLE IF NOT EXISTS notifications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            complaint_id INTEGER,
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            is_read INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY(complaint_id) REFERENCES complaints(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS feedback (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            complaint_id INTEGER NOT NULL UNIQUE,
            student_id INTEGER NOT NULL,
            rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
            comments TEXT,
            created_at TEXT NOT NULL,
            FOREIGN KEY(complaint_id) REFERENCES complaints(id) ON DELETE CASCADE,
            FOREIGN KEY(student_id) REFERENCES users(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS announcements (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS password_reset_tokens (
            token TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL,
            expires_at TEXT NOT NULL,
            used INTEGER NOT NULL DEFAULT 0,
            FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
        );
        """
    )
    departments = [
        "Administration", "Computer Science", "Computer Lab", "Electrical",
        "Hostel", "Library", "Maintenance", "Security", "Transportation",
        "Water and Hygiene",
    ]
    conn.executemany(
        "INSERT OR IGNORE INTO departments(name) VALUES (?)",
        [(name,) for name in departments],
    )
    conn.execute(
        "INSERT OR IGNORE INTO announcements(title,message,created_at) "
        "VALUES(?,?,?)",
        ("Welcome to CampusCare", "Submit concerns clearly and track updates from your dashboard.", iso_now()),
    )
    conn.commit()

    admin_email = os.environ.get("ADMIN_EMAIL")
    admin_password = os.environ.get("ADMIN_PASSWORD")
    if admin_email and admin_password:
        existing = conn.execute("SELECT id FROM users WHERE email=?", (admin_email.lower(),)).fetchone()
        if not existing:
            conn.execute(
                "INSERT INTO users(email,name,password_hash,role,status,created_at) "
                "VALUES(?,?,?,?,?,?)",
                (admin_email.lower(), "College Administrator",
                 generate_password_hash(admin_password), "admin", "active", iso_now()),
            )
            conn.commit()
    conn.close()


init_db()


def current_user():
    user_id = session.get("complaint_user_id")
    if not user_id:
        return None
    conn = db()
    row = conn.execute("SELECT * FROM users WHERE id=? AND status='active'", (user_id,)).fetchone()
    conn.close()
    return dict(row) if row else None


def login_required(role=None):
    user = current_user()
    if not user:
        return None, (jsonify({"error": "Authentication required."}), 401)
    if role and user["role"] != role:
        return None, (jsonify({"error": "You do not have permission for this action."}), 403)
    return user, None


def public_user(row):
    return {
        "id": row["id"],
        "email": row["email"],
        "student_id": row["student_id"],
        "name": row["name"],
        "role": row["role"],
        "department": row["department"],
        "academic_year": row["academic_year"],
    }


def generate_tracking_id():
    return "CMP-" + datetime.now().strftime("%Y%m%d") + "-" + secrets.token_hex(3).upper()


def category_department(category):
    mapping = {
        "Laboratory Equipment": "Computer Science",
        "Computer Lab Issues": "Computer Lab",
        "Internet / Wi-Fi": "Computer Lab",
        "Hostel Problems": "Hostel",
        "Library Issues": "Library",
        "Electricity": "Electrical",
        "Water Supply": "Water and Hygiene",
        "Washroom and Hygiene": "Maintenance",
        "Transportation": "Transportation",
        "Security": "Security",
        "Campus Infrastructure": "Maintenance",
        "Classroom Issues": "Administration",
        "Faculty-Related Issues": "Administration",
    }
    return mapping.get(category, "Administration")


def priority_suggestion(title, description):
    text = (title + " " + description).lower()
    urgent = ("fire", "electrocution", "danger", "injury", "harassment", "gas leak",
              "security threat", "collapse", "flood", "emergency")
    if any(word in text for word in urgent):
        return "Urgent"
    if any(word in text for word in ("accident", "broken", "leak", "unsafe", "not working")):
        return "High"
    return "Medium"


def notify(conn, user_id, complaint_id, title, message):
    conn.execute(
        "INSERT INTO notifications(user_id,complaint_id,title,message,is_read,created_at) "
        "VALUES(?,?,?,?,0,?)",
        (user_id, complaint_id, title, message, iso_now()),
    )


@app.route("/")
def index():
    return send_from_directory(app.template_folder, "index.html")


@app.route("/api/health")
def health():
    return jsonify({"status": "ok", "database": "sqlite", "ai": "fallback"})


@app.route("/api/auth/register", methods=["POST"])
def register():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    student_id = str(data.get("studentId", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    department = str(data.get("department", "")).strip()
    academic_year = str(data.get("academicYear", "")).strip()
    password = str(data.get("password", ""))
    confirm = str(data.get("confirmPassword", ""))

    if len(name) < 2:
        return jsonify({"error": "Enter your full name."}), 400
    if len(student_id) < 3:
        return jsonify({"error": "Enter a valid student ID."}), 400
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        return jsonify({"error": "Enter a valid college email."}), 400
    if len(password) < 8:
        return jsonify({"error": "Password must be at least 8 characters."}), 400
    if password != confirm:
        return jsonify({"error": "Passwords do not match."}), 400

    conn = db()
    if conn.execute("SELECT id FROM users WHERE email=? OR student_id=?", (email, student_id)).fetchone():
        conn.close()
        return jsonify({"error": "An account with this email or student ID already exists."}), 409
    cursor = conn.execute(
        "INSERT INTO users(email,student_id,name,password_hash,role,department,academic_year,status,created_at) "
        "VALUES(?,?,?,?,?,?,?,?,?)",
        (email, student_id, name, generate_password_hash(password), "student",
         department, academic_year, "active", iso_now()),
    )
    conn.commit()
    user = conn.execute("SELECT * FROM users WHERE id=?", (cursor.lastrowid,)).fetchone()
    conn.close()
    session.permanent = True
    session["complaint_user_id"] = user["id"]
    return jsonify({"success": True, "user": public_user(user), "redirect": "student"}), 201


@app.route("/api/auth/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}
    identifier = str(data.get("identifier", data.get("email", ""))).strip().lower()
    password = str(data.get("password", ""))
    remember = bool(data.get("remember", True))
    if not identifier or not password:
        return jsonify({"error": "Enter your email or student ID and password."}), 400

    conn = db()
    row = conn.execute(
        "SELECT * FROM users WHERE lower(email)=? OR lower(student_id)=?",
        (identifier, identifier),
    ).fetchone()
    conn.close()
    if not row or not check_password_hash(row["password_hash"], password):
        return jsonify({"error": "Invalid login credentials."}), 401
    if row["status"] != "active":
        return jsonify({"error": "This account is inactive."}), 403
    session.permanent = remember
    session["complaint_user_id"] = row["id"]
    return jsonify({
        "success": True,
        "user": public_user(row),
        "redirect": "admin" if row["role"] == "admin" else "student",
    })


@app.route("/api/auth/session")
def auth_session():
    if not session.get("complaint_user_id"):
        return jsonify({"authenticated": False}), 401
    user = current_user()
    if not user:
        session.clear()
        return jsonify({
            "authenticated": False,
            "error": "Your account profile is unavailable. Please sign in again or contact support.",
        }), 401
    return jsonify({
        "authenticated": True,
        "user": public_user(user),
        "redirect": "admin" if user["role"] == "admin" else "student",
    })


@app.route("/api/auth/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"success": True})


@app.route("/api/auth/forgot", methods=["POST"])
def forgot_password():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    conn = db()
    row = conn.execute("SELECT id FROM users WHERE lower(email)=?", (email,)).fetchone()
    response = {"success": True, "message": "If the account exists, reset instructions have been prepared."}
    if row:
        token = secrets.token_urlsafe(32)
        conn.execute(
            "INSERT INTO password_reset_tokens(token,user_id,expires_at,used) VALUES(?,?,?,0)",
            (token, row["id"], (datetime.now() + timedelta(minutes=30)).isoformat()),
        )
        conn.commit()
        response["demo_reset_token"] = token
    conn.close()
    return jsonify(response)


@app.route("/api/auth/reset", methods=["POST"])
def reset_password():
    data = request.get_json(silent=True) or {}
    token = str(data.get("token", "")).strip()
    password = str(data.get("password", ""))
    confirm = str(data.get("confirmPassword", ""))
    if len(password) < 8:
        return jsonify({"error": "Password must be at least 8 characters."}), 400
    if password != confirm:
        return jsonify({"error": "Passwords do not match."}), 400
    conn = db()
    row = conn.execute(
        "SELECT * FROM password_reset_tokens WHERE token=? AND used=0", (token,)
    ).fetchone()
    if not row:
        conn.close()
        return jsonify({"error": "This reset link is invalid or has already been used."}), 400
    if datetime.fromisoformat(row["expires_at"]) < datetime.now():
        conn.close()
        return jsonify({"error": "This reset link has expired."}), 400
    conn.execute("UPDATE users SET password_hash=? WHERE id=?",
                 (generate_password_hash(password), row["user_id"]))
    conn.execute("UPDATE password_reset_tokens SET used=1 WHERE token=?", (token,))
    conn.commit()
    conn.close()
    return jsonify({"success": True, "message": "Password reset successfully."})


@app.route("/api/profile", methods=["GET", "PUT"])
def profile():
    user, error = login_required()
    if error:
        return error
    conn = db()
    if request.method == "PUT":
        data = request.get_json(silent=True) or {}
        name = str(data.get("name", "")).strip()
        department = str(data.get("department", "")).strip()
        academic_year = str(data.get("academicYear", "")).strip()
        if len(name) < 2:
            conn.close()
            return jsonify({"error": "Enter your full name."}), 400
        conn.execute(
            "UPDATE users SET name=?,department=?,academic_year=? WHERE id=?",
            (name, department, academic_year, user["id"]),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM users WHERE id=?", (user["id"],)).fetchone()
        conn.close()
        return jsonify({"success": True, "user": public_user(row)})
    row = conn.execute("SELECT * FROM users WHERE id=?", (user["id"],)).fetchone()
    conn.close()
    return jsonify({"user": public_user(row)})


@app.route("/api/options")
def options():
    conn = db()
    departments = [row["name"] for row in conn.execute("SELECT name FROM departments ORDER BY name")]
    announcements = [dict(row) for row in conn.execute(
        "SELECT id,title,message,created_at FROM announcements ORDER BY created_at DESC"
    )]
    conn.close()
    categories = [
        "Classroom Issues", "Laboratory Equipment", "Computer Lab Issues", "Internet / Wi-Fi",
        "Hostel Problems", "Library Issues", "Washroom and Hygiene", "Electricity",
        "Water Supply", "Faculty-Related Issues", "Campus Infrastructure", "Transportation",
        "Security", "Other",
    ]
    return jsonify({"departments": departments, "categories": categories,
                    "announcements": announcements})


@app.route("/api/ai/analyze", methods=["POST"])
def ai_analyze():
    user, error = login_required()
    if error:
        return error
    data = request.get_json(silent=True) or {}
    title = str(data.get("title", "")).strip()
    description = str(data.get("description", "")).strip()
    category = str(data.get("category", "")).strip()
    lower = (title + " " + description).lower()
    suggested_category = category or "Other"
    category_keywords = {
        "Internet / Wi-Fi": ("wifi", "internet", "network"),
        "Hostel Problems": ("hostel", "room", "mess"),
        "Laboratory Equipment": ("lab", "equipment", "apparatus"),
        "Computer Lab Issues": ("computer", "pc", "system"),
        "Library Issues": ("library", "book", "issue desk"),
        "Washroom and Hygiene": ("washroom", "restroom", "toilet", "hygiene"),
        "Electricity": ("power", "electric", "light", "fan"),
        "Water Supply": ("water", "tap", "leak"),
        "Transportation": ("bus", "transport", "shuttle"),
        "Security": ("security", "theft", "harassment"),
    }
    for name, keywords in category_keywords.items():
        if any(keyword in lower for keyword in keywords):
            suggested_category = name
            break
    priority = priority_suggestion(title, description)
    department = category_department(suggested_category)
    score = 100
    if len(description) < 20:
        score -= 35
    elif len(description) < 50:
        score -= 15
    return jsonify({
        "category": suggested_category,
        "department": department,
        "priority": priority,
        "qualityScore": max(25, score),
        "mode": "rule-based",
    })


@app.route("/api/ai/chat", methods=["POST"])
def ai_chat():
    user, error = login_required()
    if error:
        return error
    data = request.get_json(silent=True) or {}
    question = str(data.get("message", "")).strip().lower()
    api_key = os.environ.get("AI_API_KEY")
    api_url = os.environ.get("AI_API_URL")
    if api_key and api_url:
        payload = {
            "model": os.environ.get("AI_MODEL", "gpt-4o-mini"),
            "messages": [
                {"role": "system", "content": "You are Campus AI Assistant for a college complaint system. Guide users, never claim to submit or resolve complaints."},
                {"role": "user", "content": question},
            ],
        }
        req = urllib.request.Request(
            api_url,
            data=json.dumps(payload).encode("utf-8"),
            method="POST",
            headers={"Content-Type": "application/json", "Authorization": "Bearer " + api_key},
        )
        try:
            with urllib.request.urlopen(req, timeout=12) as response:
                result = json.loads(response.read().decode("utf-8"))
            answer = result["choices"][0]["message"]["content"]
            return jsonify({"answer": answer, "mode": "provider"})
        except Exception:
            pass

    if "submit" in question:
        answer = "Open Submit Complaint, add a clear title and specific description, select the category, location and priority, then review the confirmation. You will receive a unique tracking ID."
    elif "track" in question or "where is" in question:
        answer = "Use My Complaints or Track Complaint and enter the CMP tracking ID. The page shows status updates, assigned department and the latest timeline."
    elif "category" in question:
        answer = "Choose the category that describes the problem best: Wi-Fi, hostel, equipment, library, electricity, water, security or another listed option. I can also suggest a category from your complaint details."
    elif "in progress" in question:
        answer = "In Progress means an assigned officer has started work. A resolution timeline and student-visible comments appear as updates are recorded."
    elif "write" in question or "clear" in question:
        answer = "Include what happened, where it happened, when it occurred and the impact. Add exact equipment or location details and avoid personal data not needed to investigate."
    elif "urgent" in question or "emergency" in question:
        answer = "For immediate danger, contact campus emergency/security services. Then report the issue here with Urgent priority so the administration can review and escalate it."
    elif "history" in question or "resolved" in question:
        answer = "My Complaints summarizes your submitted history. Resolved complaints may receive feedback and rating once the resolution is confirmed."
    else:
        answer = "I can explain submission, tracking, categories, complaint statuses, writing effective reports and urgent escalation. Add more details to your question."
    return jsonify({"answer": answer, "mode": "fallback"})


@app.route("/api/complaints", methods=["GET", "POST"])
def complaints():
    user, error = login_required()
    if error:
        return error
    conn = db()
    if request.method == "POST":
        data = request.form if request.form else (request.get_json(silent=True) or {})
        title = str(data.get("title", "")).strip()
        description = str(data.get("description", "")).strip()
        category = str(data.get("category", "")).strip()
        department = str(data.get("department", "")).strip()
        location = str(data.get("location", "")).strip()
        priority = str(data.get("priority", "")).strip()
        anonymous = str(data.get("anonymous", "false")).lower() in ("1", "true", "on")
        if len(title) < 5:
            conn.close()
            return jsonify({"error": "Complaint title must be at least 5 characters."}), 400
        if len(description) < 20:
            conn.close()
            return jsonify({"error": "Describe the issue in at least 20 characters."}), 400
        if not category:
            conn.close()
            return jsonify({"error": "Select a complaint category."}), 400
        if not department:
            department = category_department(category)
        if not priority:
            priority = priority_suggestion(title, description)

        attachment_name = None
        upload = request.files.get("attachment")
        if upload and upload.filename:
            filename = secure_filename(upload.filename)
            if filename:
                stored_name = secrets.token_hex(8) + "_" + filename
                upload.save(os.path.join(UPLOAD_DIR, stored_name))
                attachment_name = stored_name

        tracking_id = generate_tracking_id()
        while conn.execute("SELECT id FROM complaints WHERE tracking_id=?", (tracking_id,)).fetchone():
            tracking_id = generate_tracking_id()
        now = iso_now()
        cursor = conn.execute(
            "INSERT INTO complaints(tracking_id,student_id,title,description,category,department,"
            "location,priority,is_anonymous,status,attachment_name,created_at,updated_at) "
            "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (tracking_id, user["id"], title, description, category, department, location,
             priority, int(anonymous), "Pending", attachment_name, now, now),
        )
        complaint_id = cursor.lastrowid
        conn.execute(
            "INSERT INTO complaint_updates(complaint_id,status,comment,actor_id,created_at) "
            "VALUES(?,?,?,?,?)",
            (complaint_id, "Pending", "Complaint submitted", user["id"], now),
        )
        notify(conn, user["id"], complaint_id, "Complaint submitted",
               f"Your complaint {tracking_id} was submitted successfully.")
        conn.commit()
        complaint = conn.execute("SELECT * FROM complaints WHERE id=?", (complaint_id,)).fetchone()
        conn.close()
        return jsonify({"success": True, "complaint": dict(complaint)}), 201

    status = request.args.get("status", "All")
    search = request.args.get("search", "").strip()
    sql = "SELECT c.* FROM complaints c WHERE 1=1"
    params = []
    if user["role"] != "admin":
        sql += " AND c.student_id=?"
        params.append(user["id"])
    if status != "All":
        sql += " AND c.status=?"
        params.append(status)
    if search:
        sql += " AND (c.tracking_id LIKE ? OR c.title LIKE ? OR c.category LIKE ?)"
        term = "%" + search + "%"
        params.extend([term, term, term])
    sql += " ORDER BY c.created_at DESC"
    rows = conn.execute(sql, params).fetchall()
    result = [dict(row) for row in rows]
    conn.close()
    return jsonify({"complaints": result})


@app.route("/api/complaints/<tracking_id>")
def complaint_detail(tracking_id):
    user, error = login_required()
    if error:
        return error
    conn = db()
    complaint = conn.execute(
        "SELECT * FROM complaints WHERE tracking_id=?", (tracking_id,)
    ).fetchone()
    if not complaint:
        conn.close()
        return jsonify({"error": "Complaint not found."}), 404
    if user["role"] != "admin" and complaint["student_id"] != user["id"]:
        conn.close()
        return jsonify({"error": "You do not have permission to view this complaint."}), 403
    updates = [dict(row) for row in conn.execute(
        "SELECT id,status,comment,created_at FROM complaint_updates "
        "WHERE complaint_id=? ORDER BY created_at ASC", (complaint["id"],)
    )]
    feedback = conn.execute(
        "SELECT * FROM feedback WHERE complaint_id=?", (complaint["id"],)
    ).fetchone()
    student = conn.execute("SELECT name,email,student_id FROM users WHERE id=?",
                           (complaint["student_id"],)).fetchone()
    conn.close()
    result = dict(complaint)
    result["updates"] = updates
    result["feedback"] = dict(feedback) if feedback else None
    result["student"] = dict(student) if student and not result["is_anonymous"] else None
    return jsonify({"complaint": result})


@app.route("/api/admin/complaints/<tracking_id>", methods=["PUT"])
def admin_update_complaint(tracking_id):
    user, error = login_required("admin")
    if error:
        return error
    data = request.get_json(silent=True) or {}
    status = str(data.get("status", "")).strip()
    department = str(data.get("department", "")).strip()
    officer = str(data.get("assignedOfficer", "")).strip()
    comment = str(data.get("comment", "")).strip()
    resolution_notes = str(data.get("resolutionNotes", "")).strip()
    rejection_reason = str(data.get("rejectionReason", "")).strip()
    allowed = ("Pending", "In Review", "Assigned", "In Progress", "Resolved", "Rejected")
    if status not in allowed:
        return jsonify({"error": "Invalid complaint status."}), 400

    conn = db()
    complaint = conn.execute(
        "SELECT * FROM complaints WHERE tracking_id=?", (tracking_id,)
    ).fetchone()
    if not complaint:
        conn.close()
        return jsonify({"error": "Complaint not found."}), 404
    now = iso_now()
    resolved_at = now if status == "Resolved" else complaint["resolved_at"]
    conn.execute(
        "UPDATE complaints SET status=?,department=?,assigned_officer=?,resolution_notes=?,"
        "rejection_reason=?,resolved_at=?,updated_at=? WHERE id=?",
        (status, department or complaint["department"], officer or complaint["assigned_officer"],
         resolution_notes or complaint["resolution_notes"],
         rejection_reason or complaint["rejection_reason"], resolved_at, now, complaint["id"]),
    )
    conn.execute(
        "INSERT INTO complaint_updates(complaint_id,status,comment,actor_id,created_at) "
        "VALUES(?,?,?,?,?)",
        (complaint["id"], status, comment or f"Status changed to {status}", user["id"], now),
    )
    notify(
        conn, complaint["student_id"], complaint["id"],
        f"Complaint {tracking_id} updated",
        f"Status changed to {status}.{(' ' + comment) if comment else ''}",
    )
    conn.commit()
    conn.close()
    return jsonify({"success": True, "message": "Complaint updated and student notified."})


@app.route("/api/complaints/<tracking_id>/feedback", methods=["POST"])
def submit_feedback(tracking_id):
    user, error = login_required("student")
    if error:
        return error
    data = request.get_json(silent=True) or {}
    rating = int(data.get("rating", 0))
    comments = str(data.get("comments", "")).strip()
    if rating < 1 or rating > 5:
        return jsonify({"error": "Rating must be between 1 and 5."}), 400
    conn = db()
    complaint = conn.execute(
        "SELECT * FROM complaints WHERE tracking_id=?", (tracking_id,)
    ).fetchone()
    if not complaint:
        conn.close()
        return jsonify({"error": "Complaint not found."}), 404
    if complaint["student_id"] != user["id"]:
        conn.close()
        return jsonify({"error": "You cannot submit feedback for this complaint."}), 403
    if complaint["status"] != "Resolved":
        conn.close()
        return jsonify({"error": "Feedback is only available for resolved complaints."}), 400
    if conn.execute("SELECT id FROM feedback WHERE complaint_id=?", (complaint["id"],)).fetchone():
        conn.close()
        return jsonify({"error": "Feedback has already been submitted."}), 409
    conn.execute(
        "INSERT INTO feedback(complaint_id,student_id,rating,comments,created_at) "
        "VALUES(?,?,?,?,?)",
        (complaint["id"], user["id"], rating, comments, iso_now()),
    )
    conn.commit()
    conn.close()
    return jsonify({"success": True, "message": "Feedback submitted."})


@app.route("/api/notifications")
def notifications():
    user, error = login_required()
    if error:
        return error
    conn = db()
    rows = conn.execute(
        "SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC",
        (user["id"],),
    ).fetchall()
    unread = conn.execute(
        "SELECT COUNT(*) AS count FROM notifications WHERE user_id=? AND is_read=0",
        (user["id"],),
    ).fetchone()["count"]
    conn.close()
    return jsonify({"notifications": [dict(row) for row in rows], "unread": unread})


@app.route("/api/notifications/read", methods=["POST"])
def read_notifications():
    user, error = login_required()
    if error:
        return error
    data = request.get_json(silent=True) or {}
    notification_id = data.get("id")
    conn = db()
    if notification_id:
        conn.execute(
            "UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?",
            (notification_id, user["id"]),
        )
    else:
        conn.execute(
            "UPDATE notifications SET is_read=1 WHERE user_id=?", (user["id"],)
        )
    conn.commit()
    conn.close()
    return jsonify({"success": True})


@app.route("/api/dashboard")
def dashboard():
    user, error = login_required()
    if error:
        return error
    conn = db()
    if user["role"] == "admin":
        total = conn.execute("SELECT COUNT(*) FROM complaints").fetchone()[0]
        statuses = {}
        for status in ("Pending", "In Review", "Assigned", "In Progress", "Resolved", "Rejected"):
            statuses[status] = conn.execute(
                "SELECT COUNT(*) FROM complaints WHERE status=?", (status,)
            ).fetchone()[0]
        avg_row = conn.execute(
            "SELECT AVG(julianday(resolved_at)-julianday(created_at)) AS avg_days "
            "FROM complaints WHERE resolved_at IS NOT NULL"
        ).fetchone()
        satisfaction = conn.execute("SELECT AVG(rating) FROM feedback").fetchone()[0]
        categories = [dict(row) for row in conn.execute(
            "SELECT category, COUNT(*) AS count FROM complaints "
            "GROUP BY category ORDER BY count DESC"
        )]
        recent = [dict(row) for row in conn.execute(
            "SELECT * FROM complaints ORDER BY created_at DESC LIMIT 8"
        )]
        conn.close()
        return jsonify({
            "role": "admin",
            "total": total,
            "statuses": statuses,
            "averageResolutionDays": round(avg_row["avg_days"] or 0, 1),
            "satisfaction": round(satisfaction or 0, 1),
            "categories": categories,
            "recent": recent,
        })

    total = conn.execute(
        "SELECT COUNT(*) FROM complaints WHERE student_id=?", (user["id"],)
    ).fetchone()[0]
    statuses = {}
    for status in ("Pending", "In Progress", "Resolved", "Rejected"):
        statuses[status] = conn.execute(
            "SELECT COUNT(*) FROM complaints WHERE student_id=? AND status=?", (user["id"], status)
        ).fetchone()[0]
    recent = [dict(row) for row in conn.execute(
        "SELECT * FROM complaints WHERE student_id=? ORDER BY created_at DESC LIMIT 6",
        (user["id"],),
    )]
    announcements = [dict(row) for row in conn.execute(
        "SELECT * FROM announcements ORDER BY created_at DESC LIMIT 3"
    )]
    conn.close()
    return jsonify({
        "role": "student",
        "total": total,
        "statuses": statuses,
        "recent": recent,
        "announcements": announcements,
    })


@app.route("/api/admin/students")
def admin_students():
    user, error = login_required("admin")
    if error:
        return error
    conn = db()
    rows = conn.execute(
        "SELECT id,email,student_id,name,department,academic_year,status,created_at "
        "FROM users WHERE role='student' ORDER BY created_at DESC"
    ).fetchall()
    conn.close()
    return jsonify({"students": [dict(row) for row in rows]})


@app.route("/api/admin/students/<int:student_id>", methods=["PUT"])
def admin_update_student(student_id):
    user, error = login_required("admin")
    if error:
        return error
    data = request.get_json(silent=True) or {}
    status = str(data.get("status", "")).strip()
    if status not in ("active", "inactive"):
        return jsonify({"error": "Invalid account status."}), 400
    conn = db()
    conn.execute("UPDATE users SET status=? WHERE id=? AND role='student'", (status, student_id))
    conn.commit()
    conn.close()
    return jsonify({"success": True})


@app.route("/api/admin/analytics")
def admin_analytics():
    user, error = login_required("admin")
    if error:
        return error
    conn = db()
    categories = [dict(row) for row in conn.execute(
        "SELECT category, COUNT(*) AS count FROM complaints GROUP BY category ORDER BY count DESC"
    )]
    departments = [dict(row) for row in conn.execute(
        "SELECT COALESCE(department,'Unassigned') AS department, COUNT(*) AS count "
        "FROM complaints GROUP BY department ORDER BY count DESC"
    )]
    statuses = [dict(row) for row in conn.execute(
        "SELECT status, COUNT(*) AS count FROM complaints GROUP BY status"
    )]
    monthly = [dict(row) for row in conn.execute(
        "SELECT substr(created_at,1,7) AS month, COUNT(*) AS count "
        "FROM complaints GROUP BY month ORDER BY month"
    )]
    satisfaction = conn.execute(
        "SELECT AVG(rating) AS average, COUNT(*) AS count FROM feedback"
    ).fetchone()
    conn.close()
    return jsonify({
        "categories": categories,
        "departments": departments,
        "statuses": statuses,
        "monthly": monthly,
        "satisfaction": round(satisfaction["average"] or 0, 1),
        "feedbackCount": satisfaction["count"],
    })


@app.route("/api/admin/announcements", methods=["POST"])
def create_announcement():
    user, error = login_required("admin")
    if error:
        return error
    data = request.get_json(silent=True) or {}
    title = str(data.get("title", "")).strip()
    message = str(data.get("message", "")).strip()
    if len(title) < 3 or len(message) < 5:
        return jsonify({"error": "Provide both a title and announcement message."}), 400
    conn = db()
    conn.execute(
        "INSERT INTO announcements(title,message,created_at) VALUES(?,?,?)",
        (title, message, iso_now()),
    )
    conn.commit()
    conn.close()
    return jsonify({"success": True})


@app.route("/api/admin/reports/csv")
def csv_report():
    user, error = login_required("admin")
    if error:
        return error
    conn = db()
    rows = conn.execute(
        "SELECT tracking_id,title,category,department,location,priority,status,"
        "assigned_officer,created_at,resolved_at FROM complaints ORDER BY created_at DESC"
    ).fetchall()
    conn.close()
    output = ["tracking_id,title,category,department,location,priority,status,assigned_officer,created_at,resolved_at"]
    for row in rows:
        values = [str(row[key] or "") for key in row.keys()]
        output.append(",".join('"' + value.replace('"', '""') + '"' for value in values))
    return app.response_class(
        "\n".join(output),
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=campus-complaints.csv"},
    )


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
