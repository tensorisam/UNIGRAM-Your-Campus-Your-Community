import os
import re
import secrets
from datetime import datetime, timedelta
from pathlib import Path
from typing import Optional, List

from fastapi import (
    FastAPI, HTTPException, Depends, status, Request,
    UploadFile, File, Form, Query
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse, FileResponse
from pydantic import BaseModel, EmailStr

from database import get_db_connection, BASE_DIR, UPLOADS_DIR
from auth import (
    hash_password, verify_password, create_session_token,
    revoke_session_token, get_current_user, get_current_user_optional,
    require_role, log_audit
)

app = FastAPI(
    title="UniGram API",
    description="University-Only Social Media Platform Backend",
    version="1.0.0"
)

# CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

FRONTEND_DIR = BASE_DIR.parent / "frontend"

# Serve Uploads
app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")

# Pydantic Request Models
class DomainVerifyRequest(BaseModel):
    email: str

class SendOTPRequest(BaseModel):
    email: str

class RegisterRequest(BaseModel):
    full_name: str
    username: Optional[str] = ""
    email: str
    password: str
    student_id: Optional[str] = ""
    otp: Optional[str] = ""
    dob: Optional[str] = ""
    department: Optional[str] = "Computer Science"
    course: Optional[str] = "B.Tech"
    year: Optional[str] = "1st Year"
    avatar: Optional[str] = "/uploads/avatars/default.png"
    avatar_url: Optional[str] = None

class LoginRequest(BaseModel):
    login: str  # email or username
    password: str

class ForgotPasswordRequest(BaseModel):
    email: str

class ResetPasswordRequest(BaseModel):
    email: str
    otp: str
    new_password: str

class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = None
    username: Optional[str] = None
    bio: Optional[str] = None
    department: Optional[str] = None
    course: Optional[str] = None
    year: Optional[str] = None
    avatar: Optional[str] = None
    is_private: Optional[int] = None
    allow_messages_from: Optional[str] = None
    show_online_status: Optional[int] = None

class CreatePostRequest(BaseModel):
    caption: str
    location: Optional[str] = ""
    visibility: Optional[str] = "university"
    club_id: Optional[int] = None
    is_announcement: Optional[int] = 0
    media_urls: Optional[List[dict]] = [] # [{'url': '...', 'type': 'image'}]

class CreateCommentRequest(BaseModel):
    content: str
    parent_id: Optional[int] = None

class CreateStoryRequest(BaseModel):
    media_url: str
    media_type: Optional[str] = "image"
    text_overlay: Optional[str] = ""
    emoji: Optional[str] = ""
    department_tag: Optional[str] = ""

class CreateEventRequest(BaseModel):
    title: str
    description: str
    date: str
    time: str
    venue: str
    category: Optional[str] = "Academic"
    poster_url: Optional[str] = ""
    registration_link: Optional[str] = ""
    max_participants: Optional[int] = 0

class CreateClubRequest(BaseModel):
    name: str
    description: str
    category: Optional[str] = "General"
    logo_url: Optional[str] = ""
    banner_url: Optional[str] = ""

class CreateReportRequest(BaseModel):
    content_type: str  # post, comment, user, message
    content_id: int
    reported_user_id: Optional[int] = None
    reason: str
    details: Optional[str] = ""

class SendMessageRequest(BaseModel):
    conversation_id: Optional[int] = None
    recipient_id: Optional[int] = None
    content: Optional[str] = ""
    media_url: Optional[str] = ""
    media_type: Optional[str] = ""

class CreateDomainRequest(BaseModel):
    domain: str
    university_name: str

class UpdateSettingsRequest(BaseModel):
    university_name: Optional[str] = None
    campus_location: Optional[str] = None
    registration_enabled: Optional[str] = None
    require_email_verification: Optional[str] = None
    app_name: Optional[str] = None
    tagline: Optional[str] = None
    maintenance_mode: Optional[str] = None

# Helper: Check Allowed Email (Allows all standard valid emails)
def check_email_domain(email: str) -> tuple[bool, Optional[str]]:
    if not email or "@" not in email:
        return False, None
    email = email.strip().lower()
    # Validate standard email format
    email_pattern = r'^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$'
    if not re.match(email_pattern, email):
        return False, None
        
    domain_part = email.split("@")[1].strip().lower()
    conn = get_db_connection()
    row = conn.execute("SELECT university_name FROM allowed_domains WHERE domain = ? AND is_active = 1", (domain_part,)).fetchone()
    conn.close()
    if row:
        return True, row["university_name"]
    return True, "Valid Email"

# Helper: Create Notification
def create_notification(user_id: int, actor_id: int, ntype: str, entity_type: str, entity_id: int, message: str, conn=None):
    if user_id == actor_id:
        return
    should_close = False
    if conn is None:
        conn = get_db_connection()
        should_close = True
    try:
        conn.execute("""
            INSERT INTO notifications (user_id, actor_id, type, entity_type, entity_id, message)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (user_id, actor_id, ntype, entity_type, entity_id, message))
        if should_close:
            conn.commit()
    except Exception as e:
        print("Notification creation error (ignored):", e)
    finally:
        if should_close:
            try:
                conn.close()
            except Exception:
                pass

# -------------------------------------------------------------
# 1. AUTHENTICATION & REGISTRATION ENDPOINTS
# -------------------------------------------------------------

@app.post("/api/auth/verify-domain")
def verify_domain(data: DomainVerifyRequest):
    is_valid, uni_name = check_email_domain(data.email)
    if not is_valid:
        return {
            "valid": False,
            "message": "Please enter a valid email address (e.g. name@gmail.com)."
        }
    return {
        "valid": True,
        "university_name": uni_name,
        "message": "Valid email address verified"
    }

@app.post("/api/auth/send-otp")
def send_otp(data: SendOTPRequest):
    email = data.email.strip().lower()
    is_valid, _ = check_email_domain(email)
    if not is_valid:
        raise HTTPException(status_code=400, detail="Please enter a valid email address (e.g. yourname@gmail.com).")

    # Generate 6-digit OTP
    otp = f"{secrets.randbelow(900000) + 100000}"
    expires_at = (datetime.utcnow() + timedelta(minutes=15)).strftime('%Y-%m-%d %H:%M:%S')

    conn = get_db_connection()
    conn.execute("""
        INSERT INTO email_verifications (email, otp, expires_at)
        VALUES (?, ?, ?)
    """, (email, otp, expires_at))
    conn.commit()
    conn.close()

    # In production this would trigger SMTP email send.
    # For instant demo testing, we provide the code in preview & console.
    print(f"==========================================")
    print(f" [UniGram Security] Verification OTP for {email}: {otp}")
    print(f"==========================================")

    return {
        "success": True,
        "message": f"Verification OTP code sent to {email}. (Check notification preview banner)",
        "demo_otp": otp
    }

@app.get("/api/auth/check-username")
def check_username(username: str = Query("")):
    u = username.strip().lower()
    if not u or len(u) < 3:
        return {"available": False, "message": "Username must be at least 3 characters."}
    if not re.match(r'^[a-zA-Z0-9_]+$', u):
        return {"available": False, "message": "Username can only contain letters, numbers, and underscores."}
    
    conn = get_db_connection()
    exist = conn.execute("SELECT id FROM users WHERE LOWER(username) = ?", (u,)).fetchone()
    conn.close()
    if exist:
        return {"available": False, "message": f"@{u} is already taken."}
    return {"available": True, "message": f"@{u} is available!"}

@app.post("/api/auth/register")
def register(data: RegisterRequest):
    email = data.email.strip().lower()
    is_valid, _ = check_email_domain(email)
    if not is_valid:
        raise HTTPException(status_code=400, detail="Please enter a valid email address (e.g. yourname@gmail.com).")

    conn = get_db_connection()

    # Check registration enabled setting
    reg_setting = conn.execute("SELECT value FROM university_settings WHERE key = 'registration_enabled'").fetchone()
    if reg_setting and reg_setting["value"] == "false":
        conn.close()
        raise HTTPException(status_code=403, detail="New registrations are currently paused by the administrator.")

    # Check existing email
    exist_email = conn.execute("SELECT id FROM users WHERE LOWER(email) = ?", (email,)).fetchone()
    if exist_email:
        conn.close()
        raise HTTPException(status_code=400, detail="An account with this email address already exists. Please sign in.")

    # Handle custom username or fallback
    custom_u = (data.username or "").strip().lower().lstrip('@')
    if custom_u:
        if len(custom_u) < 3 or not re.match(r'^[a-zA-Z0-9_]+$', custom_u):
            conn.close()
            raise HTTPException(status_code=400, detail="Username must be 3-30 characters with letters, numbers, or underscores only.")
        exist_u = conn.execute("SELECT id FROM users WHERE LOWER(username) = ?", (custom_u,)).fetchone()
        if exist_u:
            conn.close()
            raise HTTPException(status_code=400, detail=f"The username @{custom_u} is already taken. Please choose another username.")
        username = custom_u
    else:
        base_username = re.sub(r'[^a-zA-Z0-9_]', '', data.full_name.lower().replace(" ", "_"))
        if not base_username:
            base_username = email.split("@")[0].replace(".", "_")
        
        username = base_username
        counter = 1
        while conn.execute("SELECT id FROM users WHERE LOWER(username) = ?", (username,)).fetchone():
            username = f"{base_username}_{counter}"
            counter += 1

    pwd_hash = hash_password(data.password)

    conn.execute("""
        INSERT INTO users (
            email, username, full_name, password_hash, student_id, dob,
            department, course, year, avatar, role, is_verified
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'student', 1)
    """, (
        email, username, data.full_name.strip(), pwd_hash, (data.student_id or "").strip(),
        (data.dob or "").strip(), (data.department or "Computer Science").strip(),
        (data.course or "B.Tech").strip(), (data.year or "1st Year").strip(),
        (data.avatar_url or data.avatar or "/uploads/avatars/default.png")
    ))
    new_user_id = conn.execute("SELECT last_insert_rowid() as id").fetchone()["id"]

    # Auto join general club if exists
    gen_club = conn.execute("SELECT id FROM clubs LIMIT 1").fetchone()
    if gen_club:
        conn.execute("INSERT OR IGNORE INTO club_members (club_id, user_id, role) VALUES (?, ?, 'member')", (gen_club["id"], new_user_id))

    conn.commit()

    # Fetch user row and create signed session token with embedded claim
    user_row = conn.execute("SELECT * FROM users WHERE id = ?", (new_user_id,)).fetchone()
    conn.close()

    user_dict = dict(user_row)
    del user_dict["password_hash"]
    del user_dict["student_id"]  # Never expose Student ID

    token = create_session_token(new_user_id, user_dict=user_dict)

    return {
        "success": True,
        "token": token,
        "user": user_dict,
        "message": f"Welcome to UniGram, {user_dict['full_name']}! Your account is ready."
    }

@app.post("/api/auth/login")
def login(data: LoginRequest):
    raw_login = (data.login or "").strip()
    login_val = raw_login.lower()
    clean_u = login_val.lstrip('@').strip()
    conn = get_db_connection()
    user = conn.execute("""
        SELECT * FROM users 
        WHERE LOWER(email) = ? OR LOWER(username) = ? OR LOWER(username) = ?
    """, (login_val, login_val, clean_u)).fetchone()
    conn.close()

    if not user:
        raise HTTPException(status_code=400, detail="Invalid username/email or password.")

    if not (verify_password(data.password, user["password_hash"]) or verify_password(data.password.strip(), user["password_hash"])):
        raise HTTPException(status_code=400, detail="Invalid username/email or password.")

    if user["is_banned"]:
        raise HTTPException(status_code=403, detail="Your account has been permanently banned from UniGram.")

    if user["is_suspended"]:
        raise HTTPException(status_code=403, detail="Your account is temporarily suspended. Contact campus moderation.")

    user_dict = dict(user)
    del user_dict["password_hash"]
    del user_dict["student_id"]

    token = create_session_token(user["id"], user_dict=user_dict)

    return {
        "success": True,
        "token": token,
        "user": user_dict,
        "message": f"Welcome back, {user['full_name']}!"
    }

@app.get("/api/auth/me")
def get_me(user: dict = Depends(get_current_user)):
    user_dict = dict(user)
    if "password_hash" in user_dict:
        del user_dict["password_hash"]
    if "student_id" in user_dict:
        del user_dict["student_id"]
    return user_dict

@app.post("/api/auth/logout")
def logout(request: Request, user: dict = Depends(get_current_user)):
    auth_header = request.headers.get("authorization")
    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header.split(" ")[1]
        revoke_session_token(token)
    return {"success": True, "message": "Logged out successfully."}

@app.post("/api/auth/forgot-password")
def forgot_password(data: ForgotPasswordRequest):
    email = data.email.strip().lower()
    conn = get_db_connection()
    user = conn.execute("SELECT id FROM users WHERE LOWER(email) = ?", (email,)).fetchone()
    if not user:
        conn.close()
        return {"success": True, "message": "If an account exists, a reset code was sent."}

    otp = f"{secrets.randbelow(900000) + 100000}"
    expires_at = (datetime.utcnow() + timedelta(minutes=15)).strftime('%Y-%m-%d %H:%M:%S')
    conn.execute("INSERT INTO email_verifications (email, otp, expires_at) VALUES (?, ?, ?)", (email, otp, expires_at))
    conn.commit()
    conn.close()

    print(f"==========================================")
    print(f" [UniGram Password Reset] Code for {email}: {otp}")
    print(f"==========================================")

    return {"success": True, "message": "Password reset code sent to your university email.", "demo_otp": otp}

@app.post("/api/auth/reset-password")
def reset_password(data: ResetPasswordRequest):
    email = data.email.strip().lower()
    conn = get_db_connection()
    v_row = conn.execute("""
        SELECT * FROM email_verifications 
        WHERE email = ? AND otp = ? AND is_used = 0 
        ORDER BY id DESC LIMIT 1
    """, (email, data.otp.strip())).fetchone()

    if not v_row:
        conn.close()
        raise HTTPException(status_code=400, detail="Invalid or expired reset code.")

    new_hash = hash_password(data.new_password)
    conn.execute("UPDATE users SET password_hash = ? WHERE LOWER(email) = ?", (new_hash, email))
    conn.execute("UPDATE email_verifications SET is_used = 1 WHERE id = ?", (v_row["id"],))
    conn.commit()
    conn.close()

    return {"success": True, "message": "Password updated successfully. Please log in with your new password."}

# -------------------------------------------------------------
# 2. FILE UPLOADS
# -------------------------------------------------------------

@app.post("/api/upload")
async def upload_file(
    file: UploadFile = File(...),
    folder: str = Form("posts"),
    user: Optional[dict] = Depends(get_current_user_optional)
):
    valid_folders = ["avatars", "posts", "stories", "events", "clubs", "messages"]
    target_folder = folder if folder in valid_folders else "posts"

    # Validate file extensions & types
    ext = Path(file.filename).suffix.lower()
    allowed_extensions = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".mp4", ".webm", ".mov"}
    if ext not in allowed_extensions:
        raise HTTPException(status_code=400, detail="Unsupported file format. Please upload JPG, PNG, WEBP, or MP4.")

    filename = f"{secrets.token_hex(16)}{ext}"
    dest_path = UPLOADS_DIR / target_folder / filename
    
    contents = await file.read()
    if len(contents) > 25 * 1024 * 1024:  # 25MB max
        raise HTTPException(status_code=400, detail="File size exceeds maximum allowed limit (25MB).")

    with open(dest_path, "wb") as f:
        f.write(contents)

    media_type = "video" if ext in {".mp4", ".webm", ".mov"} else "image"
    public_url = f"/uploads/{target_folder}/{filename}"

    return {
        "success": True,
        "url": public_url,
        "media_type": media_type,
        "filename": filename
    }

@app.get("/uploads/{folder}/{filename}")
def serve_upload(folder: str, filename: str):
    valid_folders = ["avatars", "posts", "stories", "events", "clubs", "messages"]
    if folder not in valid_folders:
        raise HTTPException(status_code=404, detail="Folder not found")
    
    file_path = UPLOADS_DIR / folder / filename
    if not file_path.exists():
        file_path = FRONTEND_DIR / "uploads" / folder / filename

    if not file_path.exists():
        if folder == "avatars":
            fallback = UPLOADS_DIR / "avatars" / "default.png"
            if fallback.exists():
                return FileResponse(fallback)
            fallback_f = FRONTEND_DIR / "uploads" / "avatars" / "default.png"
            if fallback_f.exists():
                return FileResponse(fallback_f)
        raise HTTPException(status_code=404, detail="File not found")

    return FileResponse(file_path)

# -------------------------------------------------------------
# 3. USER PROFILES & SOCIAL GRAPH
# -------------------------------------------------------------

@app.get("/api/users/profile/{username}")
def get_user_profile(username: str, current_user: Optional[dict] = Depends(get_current_user_optional)):
    clean_username = username.strip().lstrip('@').lower()
    if clean_username == "me" and current_user:
        clean_username = current_user["username"].lower()

    conn = get_db_connection()
    target_user = conn.execute("SELECT * FROM users WHERE LOWER(username) = ?", (clean_username,)).fetchone()
    
    # If not found in this serverless container DB, check if it's current_user and rehydrate!
    if not target_user and current_user and (clean_username == current_user.get("username", "").lower()):
        try:
            conn.execute("""
                INSERT OR IGNORE INTO users (id, email, username, full_name, password_hash, student_id, dob, department, course, year, avatar, bio, role)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                current_user["id"],
                current_user.get("email", f"{clean_username}@campus.edu"),
                current_user["username"],
                current_user.get("full_name", current_user["username"]),
                "",
                f"ST-{current_user['id']}",
                "2003-01-01",
                current_user.get("department", "Computer Science"),
                current_user.get("course", "B.Tech"),
                current_user.get("year", "1st Year"),
                current_user.get("avatar", "/uploads/avatars/default.png"),
                current_user.get("bio", ""),
                current_user.get("role", "student")
            ))
            conn.commit()
            target_user = conn.execute("SELECT * FROM users WHERE LOWER(username) = ?", (clean_username,)).fetchone()
        except Exception:
            pass

    if not target_user:
        conn.close()
        # Fallback for current_user if DB is still unavailable
        if current_user and (clean_username == current_user.get("username", "").lower()):
            u_dict = dict(current_user)
            u_dict.pop("password_hash", None)
            u_dict.pop("student_id", None)
            return {
                "user": u_dict,
                "followers_count": 0,
                "following_count": 0,
                "posts_count": 0,
                "is_following": False,
                "follow_status": None,
                "is_self": True
            }
        raise HTTPException(status_code=404, detail="Student profile not found.")

    target_id = target_user["id"]
    
    # Check block status
    if current_user:
        is_blocked = conn.execute("""
            SELECT id FROM blocks 
            WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)
        """, (current_user["id"], target_id, target_id, current_user["id"])).fetchone()
        if is_blocked:
            conn.close()
            raise HTTPException(status_code=403, detail="User profile unavailable.")

    # Followers / Following / Posts Counts
    followers_count = conn.execute("SELECT COUNT(*) as cnt FROM follows WHERE following_id = ? AND status = 'accepted'", (target_id,)).fetchone()["cnt"]
    following_count = conn.execute("SELECT COUNT(*) as cnt FROM follows WHERE follower_id = ? AND status = 'accepted'", (target_id,)).fetchone()["cnt"]
    posts_count = conn.execute("SELECT COUNT(*) as cnt FROM posts WHERE user_id = ? AND is_deleted = 0", (target_id,)).fetchone()["cnt"]

    is_following = False
    follow_status = None
    if current_user:
        f_row = conn.execute("SELECT status FROM follows WHERE follower_id = ? AND following_id = ?", (current_user["id"], target_id)).fetchone()
        if f_row:
            is_following = (f_row["status"] == "accepted")
            follow_status = f_row["status"]

    user_dict = dict(target_user)
    del user_dict["password_hash"]
    del user_dict["student_id"]  # Security requirement

    conn.close()
    return {
        "user": user_dict,
        "followers_count": followers_count,
        "following_count": following_count,
        "posts_count": posts_count,
        "is_following": is_following,
        "follow_status": follow_status,
        "is_self": bool(current_user and current_user["id"] == target_id)
    }

@app.put("/api/users/profile")
def update_profile(data: ProfileUpdateRequest, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    user_id = current_user["id"]

    # Check username uniqueness if changed
    if data.username and data.username.lower() != current_user["username"].lower():
        clean_user = re.sub(r'[^a-zA-Z0-9_]', '', data.username.strip().lower())
        exist = conn.execute("SELECT id FROM users WHERE username = ? AND id != ?", (clean_user, user_id)).fetchone()
        if exist:
            conn.close()
            raise HTTPException(status_code=400, detail="Username is already taken.")
        conn.execute("UPDATE users SET username = ? WHERE id = ?", (clean_user, user_id))

    updates = []
    params = []
    
    if data.full_name is not None:
        updates.append("full_name = ?")
        params.append(data.full_name.strip())
    if data.bio is not None:
        updates.append("bio = ?")
        params.append(data.bio.strip())
    if data.department is not None:
        updates.append("department = ?")
        params.append(data.department.strip())
    if data.course is not None:
        updates.append("course = ?")
        params.append(data.course.strip())
    if data.year is not None:
        updates.append("year = ?")
        params.append(data.year.strip())
    if data.avatar is not None:
        updates.append("avatar = ?")
        params.append(data.avatar)
    if data.is_private is not None:
        updates.append("is_private = ?")
        params.append(data.is_private)
    if data.allow_messages_from is not None:
        updates.append("allow_messages_from = ?")
        params.append(data.allow_messages_from)
    if data.show_online_status is not None:
        updates.append("show_online_status = ?")
        params.append(data.show_online_status)

    if updates:
        params.append(user_id)
        conn.execute(f"UPDATE users SET {', '.join(updates)}, updated_at = CURRENT_TIMESTAMP WHERE id = ?", params)
        conn.commit()

    updated = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    conn.close()

    u_dict = dict(updated)
    del u_dict["password_hash"]
    del u_dict["student_id"]

    return {"success": True, "user": u_dict, "message": "Profile updated successfully."}

@app.post("/api/users/{user_id}/follow")
def toggle_follow(user_id: int, current_user: dict = Depends(get_current_user)):
    if user_id == current_user["id"]:
        raise HTTPException(status_code=400, detail="You cannot follow yourself.")

    conn = get_db_connection()
    target_user = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if not target_user:
        conn.close()
        raise HTTPException(status_code=404, detail="User not found.")

    existing = conn.execute("SELECT * FROM follows WHERE follower_id = ? AND following_id = ?", (current_user["id"], user_id)).fetchone()

    if existing:
        conn.execute("DELETE FROM follows WHERE id = ?", (existing["id"],))
        # Remove follow notification when unfollowed
        conn.execute("DELETE FROM notifications WHERE user_id = ? AND actor_id = ? AND type = 'follow'", (user_id, current_user["id"]))
        conn.commit()
        f_count = conn.execute("SELECT COUNT(*) as c FROM follows WHERE following_id = ? AND status = 'accepted'", (user_id,)).fetchone()["c"]
        conn.close()
        return {
            "success": True,
            "following": False,
            "status": "unfollowed",
            "followers_count": f_count,
            "message": f"Unfollowed @{target_user['username']}."
        }
    else:
        status_val = "pending" if target_user["is_private"] else "accepted"
        conn.execute("INSERT INTO follows (follower_id, following_id, status) VALUES (?, ?, ?)", (current_user["id"], user_id, status_val))

        msg = f"{current_user['full_name']} sent you a follow request." if status_val == "pending" else f"{current_user['full_name']} started following you."
        create_notification(user_id, current_user["id"], "follow", "user", current_user["id"], msg, conn=conn)
        conn.commit()

        f_count = conn.execute("SELECT COUNT(*) as c FROM follows WHERE following_id = ? AND status = 'accepted'", (user_id,)).fetchone()["c"]
        conn.close()
        return {
            "success": True,
            "following": (status_val == "accepted"),
            "status": status_val,
            "followers_count": f_count,
            "message": f"You are now following @{target_user['username']}!"
        }

@app.post("/api/users/{user_id}/block")
def toggle_block(user_id: int, current_user: dict = Depends(get_current_user)):
    if user_id == current_user["id"]:
        raise HTTPException(status_code=400, detail="You cannot block yourself.")

    conn = get_db_connection()
    existing = conn.execute("SELECT * FROM blocks WHERE blocker_id = ? AND blocked_id = ?", (current_user["id"], user_id)).fetchone()
    if existing:
        conn.execute("DELETE FROM blocks WHERE id = ?", (existing["id"],))
        conn.commit()
        conn.close()
        return {"success": True, "blocked": False, "message": "User unblocked."}
    else:
        conn.execute("INSERT INTO blocks (blocker_id, blocked_id) VALUES (?, ?)", (current_user["id"], user_id))
        # Also remove follow relationships
        conn.execute("DELETE FROM follows WHERE (follower_id = ? AND following_id = ?) OR (follower_id = ? AND following_id = ?)", (current_user["id"], user_id, user_id, current_user["id"]))
        conn.commit()
        conn.close()
        return {"success": True, "blocked": True, "message": "User blocked."}

@app.get("/api/users/suggested")
def get_suggested_users(limit: int = 5, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    users = conn.execute("""
        SELECT id, username, full_name, avatar, department, course, year, role, is_verified
        FROM users
        WHERE id != ? 
          AND is_banned = 0 
          AND id NOT IN (SELECT following_id FROM follows WHERE follower_id = ?)
          AND id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
          AND id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ?)
        ORDER BY CASE WHEN department = ? THEN 0 ELSE 1 END, RANDOM()
        LIMIT ?
    """, (current_user["id"], current_user["id"], current_user["id"], current_user["id"], current_user.get("department", ""), limit)).fetchall()
    conn.close()
    return [dict(u) for u in users]

# -------------------------------------------------------------
# 4. HOME FEED & POSTS
# -------------------------------------------------------------

@app.get("/api/posts")
def get_posts(
    tab: str = Query("all"),  # all, following, department, announcements, saved, user
    username: Optional[str] = None,
    hashtag: Optional[str] = None,
    club_id: Optional[int] = None,
    offset: int = 0,
    limit: int = 15,
    current_user: Optional[dict] = Depends(get_current_user_optional)
):
    conn = get_db_connection()
    user_id = current_user["id"] if current_user else 0

    query = """
        SELECT p.*, 
               u.username, u.full_name, u.avatar, u.department as user_department, u.role as user_role, u.is_verified,
               c.name as club_name, c.logo_url as club_logo,
               (SELECT COUNT(*) FROM likes WHERE post_id = p.id) as likes_count,
               (SELECT COUNT(*) FROM comments WHERE post_id = p.id AND is_deleted = 0) as comments_count,
               (SELECT COUNT(*) FROM likes WHERE post_id = p.id AND user_id = ?) as is_liked,
               (SELECT COUNT(*) FROM saved_posts WHERE post_id = p.id AND user_id = ?) as is_saved
        FROM posts p
        JOIN users u ON p.user_id = u.id
        LEFT JOIN clubs c ON p.club_id = c.id
        WHERE p.is_deleted = 0 AND u.is_banned = 0
    """
    params = [user_id, user_id]

    # Block filter
    if user_id:
        query += """
            AND p.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
            AND p.user_id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ?)
        """
        params.extend([user_id, user_id])

    # Tab filters
    if tab == "following" and user_id:
        query += " AND (p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ? AND status = 'accepted') OR p.user_id = ?)"
        params.extend([user_id, user_id])
    elif tab == "department" and current_user:
        query += " AND u.department = ?"
        params.append(current_user["department"])
    elif tab == "announcements":
        query += " AND p.is_announcement = 1"
    elif tab == "saved" and user_id:
        query += " AND p.id IN (SELECT post_id FROM saved_posts WHERE user_id = ?)"
        params.append(user_id)
    elif tab == "user" and username:
        clean_u = username.strip().lstrip('@').lower()
        if clean_u == "me" and current_user:
            clean_u = current_user.get("username", "").lower()
        query += " AND LOWER(u.username) = ?"
        params.append(clean_u)
    
    if club_id:
        query += " AND p.club_id = ?"
        params.append(club_id)

    if hashtag:
        query += " AND p.caption LIKE ?"
        params.append(f"%#{hashtag}%")

    query += " ORDER BY p.is_pinned DESC, p.created_at DESC LIMIT ? OFFSET ?"
    params.extend([limit, offset])

    rows = conn.execute(query, params).fetchall()
    
    posts = []
    for r in rows:
        p_dict = dict(r)
        # Fetch media
        media_rows = conn.execute("SELECT id, media_url, media_type, order_index FROM post_media WHERE post_id = ? ORDER BY order_index ASC", (p_dict["id"],)).fetchall()
        p_dict["media"] = [dict(m) for m in media_rows]
        p_dict["is_liked"] = bool(p_dict["is_liked"])
        p_dict["is_saved"] = bool(p_dict["is_saved"])
        posts.append(p_dict)

    conn.close()
    return {"posts": posts, "count": len(posts)}

@app.post("/api/posts")
def create_post(data: CreatePostRequest, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    user_id = current_user["id"]
    user_role = current_user.get("role", "student")

    is_announcement = 1 if (data.is_announcement and user_role in ["admin", "super_admin", "moderator"]) else 0

    conn.execute("""
        INSERT INTO posts (user_id, caption, location, visibility, club_id, is_announcement)
        VALUES (?, ?, ?, ?, ?, ?)
    """, (user_id, data.caption.strip(), data.location.strip(), data.visibility, data.club_id, is_announcement))
    
    post_id = conn.execute("SELECT last_insert_rowid() as id").fetchone()["id"]

    for idx, m in enumerate(data.media_urls):
        m_url = m.get("url")
        m_type = m.get("type", "image")
        if m_url:
            conn.execute("""
                INSERT INTO post_media (post_id, media_url, media_type, order_index)
                VALUES (?, ?, ?, ?)
            """, (post_id, m_url, m_type, idx))

    # Notify mentioned users
    mentions = re.findall(r'@([a-zA-Z0-9_]+)', data.caption)
    for m_user in set(mentions):
        target = conn.execute("SELECT id FROM users WHERE LOWER(username) = ?", (m_user.lower(),)).fetchone()
        if target and target["id"] != user_id:
            create_notification(target["id"], user_id, "mention", "post", post_id, f"{current_user['full_name']} mentioned you in a post.", conn=conn)

    conn.commit()
    conn.close()

    return {"success": True, "post_id": post_id, "message": "Post published to campus feed!"}

@app.delete("/api/posts/{post_id}")
def delete_post(post_id: int, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    post = conn.execute("SELECT * FROM posts WHERE id = ?", (post_id,)).fetchone()
    if not post:
        conn.close()
        raise HTTPException(status_code=404, detail="Post not found.")

    is_owner = (post["user_id"] == current_user["id"])
    is_staff = current_user.get("role") in ["admin", "super_admin", "moderator"]

    if not (is_owner or is_staff):
        conn.close()
        raise HTTPException(status_code=403, detail="You do not have permission to delete this post.")

    conn.execute("UPDATE posts SET is_deleted = 1 WHERE id = ?", (post_id,))
    conn.commit()

    if is_staff and not is_owner:
        log_audit(current_user["id"], "DELETE_POST", "posts", post_id, "Moderation post removal", f"Post #{post_id} removed by staff.")

    conn.close()
    return {"success": True, "message": "Post deleted successfully."}

@app.post("/api/posts/{post_id}/like")
def toggle_like(post_id: int, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    post = conn.execute("SELECT user_id FROM posts WHERE id = ?", (post_id,)).fetchone()
    if not post:
        conn.close()
        raise HTTPException(status_code=404, detail="Post not found.")

    existing = conn.execute("SELECT id FROM likes WHERE user_id = ? AND post_id = ?", (current_user["id"], post_id)).fetchone()
    if existing:
        conn.execute("DELETE FROM likes WHERE id = ?", (existing["id"],))
        conn.commit()
        liked = False
    else:
        conn.execute("INSERT INTO likes (user_id, post_id) VALUES (?, ?)", (current_user["id"], post_id))
        liked = True
        create_notification(post["user_id"], current_user["id"], "like", "post", post_id, f"{current_user['full_name']} liked your post.", conn=conn)
        conn.commit()

    count = conn.execute("SELECT COUNT(*) as cnt FROM likes WHERE post_id = ?", (post_id,)).fetchone()["cnt"]
    conn.close()

    return {"success": True, "liked": liked, "likes_count": count}

@app.post("/api/posts/{post_id}/save")
def toggle_save_post(post_id: int, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    existing = conn.execute("SELECT id FROM saved_posts WHERE user_id = ? AND post_id = ?", (current_user["id"], post_id)).fetchone()
    if existing:
        conn.execute("DELETE FROM saved_posts WHERE id = ?", (existing["id"],))
        saved = False
    else:
        conn.execute("INSERT INTO saved_posts (user_id, post_id) VALUES (?, ?)", (current_user["id"], post_id))
        saved = True
    conn.commit()
    conn.close()
    return {"success": True, "saved": saved, "message": "Post saved to your bookmarks." if saved else "Post removed from bookmarks."}

# -------------------------------------------------------------
# 5. COMMENTS & NESTED REPLIES
# -------------------------------------------------------------

@app.get("/api/posts/{post_id}/comments")
def get_comments(post_id: int, current_user: Optional[dict] = Depends(get_current_user_optional)):
    conn = get_db_connection()
    uid = current_user["id"] if current_user else 0
    rows = conn.execute("""
        SELECT c.*, 
               u.username, u.full_name, u.avatar, u.role as user_role, u.is_verified,
               (SELECT COUNT(*) FROM comment_likes WHERE comment_id = c.id) as likes_count,
               (SELECT COUNT(*) FROM comment_likes WHERE comment_id = c.id AND user_id = ?) as is_liked
        FROM comments c
        JOIN users u ON c.user_id = u.id
        WHERE c.post_id = ? AND c.is_deleted = 0
        ORDER BY c.created_at ASC
    """, (uid, post_id)).fetchall()
    conn.close()

    # Structure into top-level and replies
    all_comments = [dict(r) for r in rows]
    for c in all_comments:
        c["is_liked"] = bool(c["is_liked"])
        c["replies"] = []

    comment_map = {c["id"]: c for c in all_comments}
    root_comments = []

    for c in all_comments:
        if c["parent_id"] and c["parent_id"] in comment_map:
            comment_map[c["parent_id"]]["replies"].append(c)
        else:
            root_comments.append(c)

    return {"comments": root_comments, "total": len(all_comments)}

@app.post("/api/posts/{post_id}/comments")
def add_comment(post_id: int, data: CreateCommentRequest, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    post = conn.execute("SELECT user_id FROM posts WHERE id = ? AND is_deleted = 0", (post_id,)).fetchone()
    if not post:
        conn.close()
        raise HTTPException(status_code=404, detail="Post not found.")

    conn.execute("""
        INSERT INTO comments (user_id, post_id, parent_id, content)
        VALUES (?, ?, ?, ?)
    """, (current_user["id"], post_id, data.parent_id, data.content.strip()))
    
    cid = conn.execute("SELECT last_insert_rowid() as id").fetchone()["id"]

    # Notification
    if data.parent_id:
        parent = conn.execute("SELECT user_id FROM comments WHERE id = ?", (data.parent_id,)).fetchone()
        if parent:
            create_notification(parent["user_id"], current_user["id"], "reply", "comment", cid, f"{current_user['full_name']} replied to your comment.", conn=conn)
    else:
        create_notification(post["user_id"], current_user["id"], "comment", "post", post_id, f"{current_user['full_name']} commented on your post.", conn=conn)

    conn.commit()
    conn.close()

    return {"success": True, "comment_id": cid, "message": "Comment posted."}

@app.delete("/api/comments/{comment_id}")
def delete_comment(comment_id: int, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    comment = conn.execute("SELECT * FROM comments WHERE id = ?", (comment_id,)).fetchone()
    if not comment:
        conn.close()
        raise HTTPException(status_code=404, detail="Comment not found.")

    post = conn.execute("SELECT user_id FROM posts WHERE id = ?", (comment["post_id"],)).fetchone()
    is_author = (comment["user_id"] == current_user["id"])
    is_post_owner = post and (post["user_id"] == current_user["id"])
    is_staff = current_user.get("role") in ["admin", "super_admin", "moderator"]

    if not (is_author or is_post_owner or is_staff):
        conn.close()
        raise HTTPException(status_code=403, detail="You do not have permission to delete this comment.")

    conn.execute("UPDATE comments SET is_deleted = 1 WHERE id = ?", (comment_id,))
    conn.commit()
    conn.close()
    return {"success": True, "message": "Comment removed."}

# -------------------------------------------------------------
# 6. STORIES (24H AUTO-EXPIRY & VIEWER TRACKING)
# -------------------------------------------------------------

@app.get("/api/stories")
def get_stories(current_user: Optional[dict] = Depends(get_current_user_optional)):
    conn = get_db_connection()
    now_str = datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S')
    user_id = current_user["id"] if current_user else 0

    rows = conn.execute("""
        SELECT s.*, 
               u.username, u.full_name, u.avatar, u.department as user_department, u.role as user_role,
               (SELECT COUNT(*) FROM story_views WHERE story_id = s.id AND user_id = ?) as is_viewed,
               (SELECT COUNT(*) FROM story_views WHERE story_id = s.id) as viewers_count
        FROM stories s
        JOIN users u ON s.user_id = u.id
        WHERE s.expires_at > ? AND u.is_banned = 0
        ORDER BY s.created_at ASC
    """, (user_id, now_str)).fetchall()
    conn.close()

    # Group stories by user
    user_stories = {}
    for r in rows:
        s_dict = dict(r)
        s_dict["is_viewed"] = bool(s_dict["is_viewed"])
        uid = s_dict["user_id"]
        if uid not in user_stories:
            user_stories[uid] = {
                "user_id": uid,
                "username": s_dict["username"],
                "full_name": s_dict["full_name"],
                "avatar": s_dict["avatar"],
                "department": s_dict["user_department"],
                "all_viewed": True,
                "stories": []
            }
        user_stories[uid]["stories"].append(s_dict)
        if not s_dict["is_viewed"]:
            user_stories[uid]["all_viewed"] = False

    return {"grouped_stories": list(user_stories.values())}

@app.post("/api/stories")
def create_story(data: CreateStoryRequest, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    expires_at = (datetime.utcnow() + timedelta(hours=24)).strftime('%Y-%m-%d %H:%M:%S')

    conn.execute("""
        INSERT INTO stories (user_id, media_url, media_type, text_overlay, emoji, department_tag, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    """, (
        current_user["id"], data.media_url, data.media_type or "image",
        data.text_overlay.strip(), data.emoji.strip(),
        data.department_tag or current_user.get("department", ""),
        expires_at
    ))
    conn.commit()
    conn.close()
    return {"success": True, "message": "Story published (expires in 24 hours)."}

@app.post("/api/stories/{story_id}/view")
def view_story(story_id: int, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    conn.execute("INSERT OR IGNORE INTO story_views (story_id, user_id) VALUES (?, ?)", (story_id, current_user["id"]))
    conn.commit()
    conn.close()
    return {"success": True}

@app.get("/api/stories/{story_id}/viewers")
def get_story_viewers(story_id: int, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    story = conn.execute("SELECT user_id FROM stories WHERE id = ?", (story_id,)).fetchone()
    if not story:
        conn.close()
        raise HTTPException(status_code=404, detail="Story not found.")
    if story["user_id"] != current_user["id"] and current_user.get("role") not in ["admin", "super_admin", "moderator"]:
        conn.close()
        raise HTTPException(status_code=403, detail="Only story creator can view the viewer list.")

    viewers = conn.execute("""
        SELECT u.id, u.username, u.full_name, u.avatar, u.department, sv.created_at as viewed_at
        FROM story_views sv
        JOIN users u ON sv.user_id = u.id
        WHERE sv.story_id = ?
        ORDER BY sv.created_at DESC
    """, (story_id,)).fetchall()
    conn.close()
    return {"viewers": [dict(v) for v in viewers], "count": len(viewers)}

@app.delete("/api/stories/{story_id}")
def delete_story(story_id: int, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    story = conn.execute("SELECT user_id FROM stories WHERE id = ?", (story_id,)).fetchone()
    if not story:
        conn.close()
        raise HTTPException(status_code=404, detail="Story not found.")

    if story["user_id"] != current_user["id"] and current_user.get("role") not in ["admin", "super_admin", "moderator"]:
        conn.close()
        raise HTTPException(status_code=403, detail="Permission denied.")

    conn.execute("DELETE FROM stories WHERE id = ?", (story_id,))
    conn.commit()
    conn.close()
    return {"success": True, "message": "Story deleted."}

# -------------------------------------------------------------
# 7. DIRECT & GROUP MESSAGING
# -------------------------------------------------------------

@app.get("/api/messages/conversations")
def get_conversations(current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    uid = current_user["id"]

    convs = conn.execute("""
        SELECT c.*, 
               cm.last_read_message_id,
               (SELECT COUNT(*) FROM messages WHERE conversation_id = c.id AND id > cm.last_read_message_id AND sender_id != ?) as unread_count,
               (SELECT content FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) as last_message_content,
               (SELECT created_at FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) as last_message_time,
               (SELECT sender_id FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) as last_message_sender
        FROM conversations c
        JOIN conversation_members cm ON c.id = cm.conversation_id
        WHERE cm.user_id = ?
        ORDER BY c.updated_at DESC
    """, (uid, uid)).fetchall()

    result = []
    for c in convs:
        c_dict = dict(c)
        # Fetch other members
        members = conn.execute("""
            SELECT u.id, u.username, u.full_name, u.avatar, u.department, u.show_online_status
            FROM conversation_members cm
            JOIN users u ON cm.user_id = u.id
            WHERE cm.conversation_id = ?
        """, (c_dict["id"],)).fetchall()
        c_dict["members"] = [dict(m) for m in members]

        # For 1-on-1 chats, populate recipient title & avatar
        if not c_dict["is_group"]:
            other = next((m for m in c_dict["members"] if m["id"] != uid), None)
            if other:
                c_dict["display_name"] = other["full_name"]
                c_dict["display_avatar"] = other["avatar"]
                c_dict["display_username"] = other["username"]
            else:
                c_dict["display_name"] = "Saved Messages"
                c_dict["display_avatar"] = current_user["avatar"]
        else:
            c_dict["display_name"] = c_dict["name"] or "Group Chat"
            c_dict["display_avatar"] = c_dict["avatar"] or "https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=200&auto=format&fit=crop&q=80"

        result.append(c_dict)

    conn.close()
    return {"conversations": result}

@app.get("/api/messages/{conversation_id}")
def get_messages(conversation_id: int, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    # Check membership
    is_member = conn.execute("SELECT id FROM conversation_members WHERE conversation_id = ? AND user_id = ?", (conversation_id, current_user["id"])).fetchone()
    if not is_member:
        conn.close()
        raise HTTPException(status_code=403, detail="You are not a member of this conversation.")

    messages = conn.execute("""
        SELECT m.*, u.username, u.full_name, u.avatar
        FROM messages m
        JOIN users u ON m.sender_id = u.id
        WHERE m.conversation_id = ? AND m.is_deleted = 0
        ORDER BY m.created_at ASC
    """, (conversation_id,)).fetchall()

    # Update last read message
    if messages:
        last_id = messages[-1]["id"]
        conn.execute("UPDATE conversation_members SET last_read_message_id = ? WHERE conversation_id = ? AND user_id = ?", (last_id, conversation_id, current_user["id"]))
        conn.commit()

    conn.close()
    return {"messages": [dict(m) for m in messages]}

@app.post("/api/messages/send")
def send_message(data: SendMessageRequest, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    cid = data.conversation_id
    uid = current_user["id"]

    # If recipient_id specified, find or create 1-on-1 conversation
    if not cid and data.recipient_id:
        try:
            rid = int(data.recipient_id)
        except (ValueError, TypeError):
            conn.close()
            raise HTTPException(status_code=400, detail="Invalid recipient ID.")

        if rid == uid:
            conn.close()
            raise HTTPException(status_code=400, detail="You cannot message yourself.")

        # Check if conversation already exists between these 2 users
        existing = conn.execute("""
            SELECT c.id FROM conversations c
            JOIN conversation_members cm1 ON c.id = cm1.conversation_id AND cm1.user_id = ?
            JOIN conversation_members cm2 ON c.id = cm2.conversation_id AND cm2.user_id = ?
            WHERE c.is_group = 0
        """, (uid, rid)).fetchone()

        if existing:
            cid = existing["id"]
        else:
            conn.execute("INSERT INTO conversations (is_group, created_by) VALUES (0, ?)", (uid,))
            cid = conn.execute("SELECT last_insert_rowid() as id").fetchone()["id"]
            conn.execute("INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)", (cid, uid))
            conn.execute("INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)", (cid, rid))
            conn.commit()

    if not cid:
        conn.close()
        raise HTTPException(status_code=400, detail="Conversation or recipient required.")

    # Verify conversation exists
    conv_check = conn.execute("SELECT id FROM conversations WHERE id = ?", (cid,)).fetchone()
    if not conv_check:
        conn.close()
        raise HTTPException(status_code=404, detail="Conversation not found.")

    # Ensure sender is a member of this conversation
    is_mem = conn.execute("SELECT id FROM conversation_members WHERE conversation_id = ? AND user_id = ?", (cid, uid)).fetchone()
    if not is_mem:
        conn.execute("INSERT OR IGNORE INTO conversation_members (conversation_id, user_id) VALUES (?, ?)", (cid, uid))

    content_str = (data.content or "").strip()
    media_url_str = (data.media_url or "").strip()
    media_type_str = (data.media_type or "").strip()

    # If no message content or media provided, just return conversation_id (e.g. opening a chat)
    if not content_str and not media_url_str:
        conn.commit()
        conn.close()
        return {"success": True, "conversation_id": cid, "message_id": None}

    conn.execute("""
        INSERT INTO messages (conversation_id, sender_id, content, media_url, media_type)
        VALUES (?, ?, ?, ?, ?)
    """, (cid, uid, content_str, media_url_str, media_type_str))

    msg_id = conn.execute("SELECT last_insert_rowid() as id").fetchone()["id"]
    conn.execute("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", (cid,))
    conn.execute("UPDATE conversation_members SET last_read_message_id = ? WHERE conversation_id = ? AND user_id = ?", (msg_id, cid, uid))

    # Notify other members using same open connection
    members = conn.execute("SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id != ?", (cid, uid)).fetchall()
    for m in members:
        try:
            create_notification(m["user_id"], uid, "message", "conversation", cid, f"New message from {current_user['full_name']}", conn=conn)
        except Exception:
            pass

    conn.commit()
    conn.close()

    return {"success": True, "message_id": msg_id, "conversation_id": cid}

# -------------------------------------------------------------
# 8. NOTIFICATIONS
# -------------------------------------------------------------

@app.get("/api/notifications")
def get_user_notifications(current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    rows = conn.execute("""
        SELECT n.*, u.username as actor_username, u.full_name as actor_name, u.avatar as actor_avatar
        FROM notifications n
        JOIN users u ON n.actor_id = u.id
        WHERE n.user_id = ?
        ORDER BY n.created_at DESC
        LIMIT 40
    """, (current_user["id"],)).fetchall()
    
    unread_count = conn.execute("SELECT COUNT(*) as cnt FROM notifications WHERE user_id = ? AND is_read = 0", (current_user["id"],)).fetchone()["cnt"]
    conn.close()

    return {"notifications": [dict(r) for r in rows], "unread_count": unread_count}

@app.post("/api/notifications/read-all")
def mark_all_notifications_read(current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    conn.execute("UPDATE notifications SET is_read = 1 WHERE user_id = ?", (current_user["id"],))
    conn.commit()
    conn.close()
    return {"success": True}

# -------------------------------------------------------------
# 9. UNIVERSITY EVENTS
# -------------------------------------------------------------

@app.get("/api/events")
def get_events(category: Optional[str] = None, current_user: Optional[dict] = Depends(get_current_user_optional)):
    conn = get_db_connection()
    uid = current_user["id"] if current_user else 0
    query = """
        SELECT e.*,
               (SELECT COUNT(*) FROM event_registrations WHERE event_id = e.id AND status = 'going') as participants_count,
               (SELECT COUNT(*) FROM event_registrations WHERE event_id = e.id AND user_id = ? AND status = 'going') as is_registered
        FROM events e
    """
    params = [uid]
    if category and category != "All":
        query += " WHERE e.category = ?"
        params.append(category)

    query += " ORDER BY e.date ASC"
    rows = conn.execute(query, params).fetchall()
    conn.close()

    events = []
    for r in rows:
        e_dict = dict(r)
        e_dict["is_registered"] = bool(e_dict["is_registered"])
        events.append(e_dict)

    return {"events": events}

@app.post("/api/events")
def create_event(data: CreateEventRequest, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    conn.execute("""
        INSERT INTO events (title, description, date, time, venue, organizer_id, organizer_name, poster_url, category, registration_link, max_participants)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        data.title.strip(), data.description.strip(), data.date.strip(), data.time.strip(),
        data.venue.strip(), current_user["id"], current_user["full_name"],
        data.poster_url or "", data.category or "Academic",
        data.registration_link.strip(), data.max_participants or 0
    ))
    eid = conn.execute("SELECT last_insert_rowid() as id").fetchone()["id"]
    conn.commit()
    conn.close()
    return {"success": True, "event_id": eid, "message": "Campus event created successfully!"}

@app.post("/api/events/{event_id}/rsvp")
def rsvp_event(event_id: int, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    existing = conn.execute("SELECT id FROM event_registrations WHERE event_id = ? AND user_id = ?", (event_id, current_user["id"])).fetchone()
    if existing:
        conn.execute("DELETE FROM event_registrations WHERE id = ?", (existing["id"],))
        registered = False
    else:
        conn.execute("INSERT INTO event_registrations (event_id, user_id, status) VALUES (?, ?, 'going')", (event_id, current_user["id"]))
        registered = True
    conn.commit()

    count = conn.execute("SELECT COUNT(*) as cnt FROM event_registrations WHERE event_id = ? AND status = 'going'", (event_id,)).fetchone()["cnt"]
    conn.close()

    return {"success": True, "registered": registered, "participants_count": count}

# -------------------------------------------------------------
# 10. CLUBS & COMMUNITIES
# -------------------------------------------------------------

@app.get("/api/clubs")
def get_clubs(current_user: Optional[dict] = Depends(get_current_user_optional)):
    conn = get_db_connection()
    uid = current_user["id"] if current_user else 0
    rows = conn.execute("""
        SELECT c.*, 
               u.full_name as leader_name, u.avatar as leader_avatar,
               (SELECT COUNT(*) FROM club_members WHERE club_id = c.id) as members_count,
               (SELECT COUNT(*) FROM club_members WHERE club_id = c.id AND user_id = ?) as is_member
        FROM clubs c
        LEFT JOIN users u ON c.leader_id = u.id
        WHERE c.is_approved = 1
        ORDER BY members_count DESC
    """, (uid,)).fetchall()
    conn.close()

    clubs = []
    for r in rows:
        c_dict = dict(r)
        c_dict["is_member"] = bool(c_dict["is_member"])
        clubs.append(c_dict)

    return {"clubs": clubs}

@app.post("/api/clubs")
def create_club(data: CreateClubRequest, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    conn.execute("""
        INSERT INTO clubs (name, description, logo_url, banner_url, leader_id, category, is_approved)
        VALUES (?, ?, ?, ?, ?, ?, 1)
    """, (data.name.strip(), data.description.strip(), data.logo_url, data.banner_url, current_user["id"], data.category or "General"))
    
    cid = conn.execute("SELECT last_insert_rowid() as id").fetchone()["id"]
    conn.execute("INSERT INTO club_members (club_id, user_id, role) VALUES (?, ?, 'admin')", (cid, current_user["id"]))
    conn.commit()
    conn.close()
    return {"success": True, "club_id": cid, "message": "Community created successfully!"}

@app.post("/api/clubs/{club_id}/join")
def join_club(club_id: int, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    existing = conn.execute("SELECT id FROM club_members WHERE club_id = ? AND user_id = ?", (club_id, current_user["id"])).fetchone()
    if existing:
        conn.execute("DELETE FROM club_members WHERE id = ?", (existing["id"],))
        joined = False
    else:
        conn.execute("INSERT INTO club_members (club_id, user_id, role) VALUES (?, ?, 'member')", (club_id, current_user["id"]))
        joined = True
    conn.commit()

    count = conn.execute("SELECT COUNT(*) as cnt FROM club_members WHERE club_id = ?", (club_id,)).fetchone()["cnt"]
    conn.close()

    return {"success": True, "joined": joined, "members_count": count}

# -------------------------------------------------------------
# 11. SEARCH & DISCOVER
# -------------------------------------------------------------

@app.get("/api/search")
def search_all(q: str = Query(""), filter_type: str = Query("all"), current_user: Optional[dict] = Depends(get_current_user_optional)):
    search_q = f"%{q.strip().lower()}%"
    conn = get_db_connection()
    results = {"users": [], "posts": [], "events": [], "clubs": []}

    if filter_type in ["all", "users"]:
        users = conn.execute("""
            SELECT id, username, full_name, avatar, department, course, year, role, is_verified
            FROM users
            WHERE (LOWER(username) LIKE ? OR LOWER(full_name) LIKE ? OR LOWER(department) LIKE ? OR LOWER(course) LIKE ?)
              AND is_banned = 0
            LIMIT 15
        """, (search_q, search_q, search_q, search_q)).fetchall()
        results["users"] = [dict(u) for u in users]

    if filter_type in ["all", "posts", "hashtags"]:
        posts = conn.execute("""
            SELECT p.*, u.username, u.full_name, u.avatar, u.department as user_department,
                   (SELECT COUNT(*) FROM likes WHERE post_id = p.id) as likes_count,
                   (SELECT COUNT(*) FROM comments WHERE post_id = p.id AND is_deleted = 0) as comments_count
            FROM posts p
            JOIN users u ON p.user_id = u.id
            WHERE (LOWER(p.caption) LIKE ? OR LOWER(p.location) LIKE ?) AND p.is_deleted = 0 AND u.is_banned = 0
            ORDER BY p.created_at DESC LIMIT 15
        """, (search_q, search_q)).fetchall()
        p_list = []
        for p in posts:
            pd = dict(p)
            media = conn.execute("SELECT media_url, media_type FROM post_media WHERE post_id = ? ORDER BY order_index ASC", (pd["id"],)).fetchall()
            pd["media"] = [dict(m) for m in media]
            p_list.append(pd)
        results["posts"] = p_list

    if filter_type in ["all", "events"]:
        events = conn.execute("""
            SELECT * FROM events
            WHERE LOWER(title) LIKE ? OR LOWER(description) LIKE ? OR LOWER(venue) LIKE ?
            LIMIT 10
        """, (search_q, search_q, search_q)).fetchall()
        results["events"] = [dict(e) for e in events]

    if filter_type in ["all", "clubs"]:
        clubs = conn.execute("""
            SELECT c.*, (SELECT COUNT(*) FROM club_members WHERE club_id = c.id) as members_count
            FROM clubs c
            WHERE (LOWER(name) LIKE ? OR LOWER(description) LIKE ? OR LOWER(category) LIKE ?) AND is_approved = 1
            LIMIT 10
        """, (search_q, search_q, search_q)).fetchall()
        results["clubs"] = [dict(c) for c in clubs]

    conn.close()
    return results

@app.get("/api/discover/trending")
def get_trending():
    conn = get_db_connection()
    # Extract popular hashtags from recent posts
    posts = conn.execute("SELECT caption FROM posts WHERE is_deleted = 0 ORDER BY created_at DESC LIMIT 50").fetchall()
    tag_counts = {}
    for p in posts:
        tags = re.findall(r'#([a-zA-Z0-9_]+)', p["caption"])
        for t in tags:
            tag_counts[t] = tag_counts.get(t, 0) + 1

    trending_tags = sorted([{"tag": k, "count": v} for k, v in tag_counts.items()], key=lambda x: x["count"], reverse=True)[:8]

    # Trending posts (highest likes/comments)
    top_posts = conn.execute("""
        SELECT p.*, u.username, u.full_name, u.avatar,
               (SELECT COUNT(*) FROM likes WHERE post_id = p.id) as likes_count,
               (SELECT COUNT(*) FROM comments WHERE post_id = p.id AND is_deleted = 0) as comments_count
        FROM posts p
        JOIN users u ON p.user_id = u.id
        WHERE p.is_deleted = 0
        ORDER BY likes_count DESC, comments_count DESC
        LIMIT 6
    """, ()).fetchall()

    trending_posts = []
    for r in top_posts:
        rd = dict(r)
        media = conn.execute("SELECT media_url, media_type FROM post_media WHERE post_id = ? ORDER BY order_index ASC", (rd["id"],)).fetchall()
        rd["media"] = [dict(m) for m in media]
        trending_posts.append(rd)

    conn.close()
    return {"trending_tags": trending_tags, "trending_posts": trending_posts}

# -------------------------------------------------------------
# 12. REPORTS & MODERATION
# -------------------------------------------------------------

@app.post("/api/reports")
def create_report(data: CreateReportRequest, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    conn.execute("""
        INSERT INTO reports (reporter_id, reported_user_id, content_type, content_id, reason, details, status)
        VALUES (?, ?, ?, ?, ?, ?, 'pending')
    """, (current_user["id"], data.reported_user_id, data.content_type, data.content_id, data.reason, data.details.strip()))
    conn.commit()
    conn.close()
    return {"success": True, "message": "Report submitted. Campus moderators will review it promptly."}

@app.get("/api/moderation/reports")
def get_reports(status_filter: Optional[str] = None, current_user: dict = Depends(require_role(["moderator", "admin", "super_admin"]))):
    conn = get_db_connection()
    query = """
        SELECT r.*,
               u1.username as reporter_username, u1.full_name as reporter_name,
               u2.username as reported_username, u2.full_name as reported_name
        FROM reports r
        JOIN users u1 ON r.reporter_id = u1.id
        LEFT JOIN users u2 ON r.reported_user_id = u2.id
    """
    params = []
    if status_filter and status_filter != "all":
        query += " WHERE r.status = ?"
        params.append(status_filter)
    query += " ORDER BY r.created_at DESC"

    reports = conn.execute(query, params).fetchall()
    
    # Enrich reports with preview content if post or comment
    result = []
    for r in reports:
        rd = dict(r)
        if rd["content_type"] == "post":
            p = conn.execute("SELECT caption, is_deleted FROM posts WHERE id = ?", (rd["content_id"],)).fetchone()
            rd["content_preview"] = dict(p) if p else {"caption": "[Post not found/deleted]", "is_deleted": 1}
        elif rd["content_type"] == "comment":
            c = conn.execute("SELECT content, is_deleted FROM comments WHERE id = ?", (rd["content_id"],)).fetchone()
            rd["content_preview"] = dict(c) if c else {"content": "[Comment not found/deleted]", "is_deleted": 1}
        result.append(rd)

    conn.close()
    return {"reports": result}

@app.put("/api/moderation/reports/{report_id}")
def update_report_status(
    report_id: int, 
    status: str = Form(...), 
    notes: str = Form(""), 
    current_user: dict = Depends(require_role(["moderator", "admin", "super_admin"]))
):
    conn = get_db_connection()
    conn.execute("""
        UPDATE reports 
        SET status = ?, reviewed_by = ?, resolution_notes = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    """, (status, current_user["id"], notes.strip(), report_id))
    conn.commit()
    conn.close()

    log_audit(current_user["id"], "UPDATE_REPORT", "reports", report_id, f"Changed status to {status}", notes)
    return {"success": True, "message": f"Report marked as {status}."}

@app.post("/api/moderation/action")
def moderation_action(
    action_type: str = Form(...), # delete_post, delete_comment, suspend_user, warn_user
    target_id: int = Form(...),
    reason: str = Form(...),
    current_user: dict = Depends(require_role(["moderator", "admin", "super_admin"]))
):
    conn = get_db_connection()

    if action_type == "delete_post":
        conn.execute("UPDATE posts SET is_deleted = 1 WHERE id = ?", (target_id,))
    elif action_type == "delete_comment":
        conn.execute("UPDATE comments SET is_deleted = 1 WHERE id = ?", (target_id,))
    elif action_type == "suspend_user":
        conn.execute("UPDATE users SET is_suspended = 1 WHERE id = ?", (target_id,))
    elif action_type == "warn_user":
        create_notification(target_id, current_user["id"], "announcement", "moderation", 0, f"⚠️ Moderation Notice: {reason}")

    conn.commit()
    conn.close()

    log_audit(current_user["id"], f"MOD_{action_type.upper()}", "moderation", target_id, reason, f"Action executed by {current_user['role']}")
    return {"success": True, "message": f"Moderation action '{action_type}' executed successfully."}

# -------------------------------------------------------------
# 13. ADMIN DASHBOARD, USER MANAGEMENT & SETTINGS
# -------------------------------------------------------------

@app.get("/api/admin/stats")
def get_admin_stats(current_user: dict = Depends(require_role(["admin", "super_admin"]))):
    conn = get_db_connection()
    total_users = conn.execute("SELECT COUNT(*) as cnt FROM users").fetchone()["cnt"]
    active_today = conn.execute("SELECT COUNT(DISTINCT user_id) as cnt FROM auth_tokens WHERE created_at >= date('now')").fetchone()["cnt"] or total_users
    total_posts = conn.execute("SELECT COUNT(*) as cnt FROM posts WHERE is_deleted = 0").fetchone()["cnt"]
    total_comments = conn.execute("SELECT COUNT(*) as cnt FROM comments WHERE is_deleted = 0").fetchone()["cnt"]
    pending_reports = conn.execute("SELECT COUNT(*) as cnt FROM reports WHERE status = 'pending'").fetchone()["cnt"]
    total_events = conn.execute("SELECT COUNT(*) as cnt FROM events").fetchone()["cnt"]
    total_clubs = conn.execute("SELECT COUNT(*) as cnt FROM clubs WHERE is_approved = 1").fetchone()["cnt"]

    # Roles distribution
    roles = conn.execute("SELECT role, COUNT(*) as count FROM users GROUP BY role").fetchall()
    departments = conn.execute("SELECT department, COUNT(*) as count FROM users GROUP BY department ORDER BY count DESC LIMIT 6").fetchall()

    conn.close()
    return {
        "kpis": {
            "total_users": total_users,
            "active_today": active_today,
            "total_posts": total_posts,
            "total_comments": total_comments,
            "pending_reports": pending_reports,
            "total_events": total_events,
            "total_clubs": total_clubs
        },
        "roles_distribution": [dict(r) for r in roles],
        "departments_distribution": [dict(d) for d in departments]
    }

@app.get("/api/admin/users")
def get_admin_users(
    search: str = Query(""),
    role: str = Query("all"),
    status_filter: str = Query("all"),
    current_user: dict = Depends(require_role(["admin", "super_admin"]))
):
    conn = get_db_connection()
    query = "SELECT id, email, username, full_name, department, course, year, role, is_verified, is_suspended, is_banned, is_private, created_at FROM users WHERE 1=1"
    params = []

    if search:
        s = f"%{search.strip().lower()}%"
        query += " AND (LOWER(username) LIKE ? OR LOWER(full_name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(department) LIKE ?)"
        params.extend([s, s, s, s])

    if role != "all":
        query += " AND role = ?"
        params.append(role)

    if status_filter == "suspended":
        query += " AND is_suspended = 1"
    elif status_filter == "banned":
        query += " AND is_banned = 1"
    elif status_filter == "verified":
        query += " AND is_verified = 1"

    query += " ORDER BY id DESC"
    users = conn.execute(query, params).fetchall()
    conn.close()

    return {"users": [dict(u) for u in users]}

@app.put("/api/admin/users/{user_id}")
def update_user_status(
    user_id: int,
    role: Optional[str] = Form(None),
    is_verified: Optional[int] = Form(None),
    is_suspended: Optional[int] = Form(None),
    is_banned: Optional[int] = Form(None),
    reason: Optional[str] = Form(""),
    current_user: dict = Depends(require_role(["admin", "super_admin"]))
):
    conn = get_db_connection()
    updates = []
    params = []

    if role is not None:
        if role in ["student", "moderator", "admin", "super_admin"]:
            # Only super_admin can create super_admin
            if role == "super_admin" and current_user.get("role") != "super_admin":
                conn.close()
                raise HTTPException(status_code=403, detail="Only Super Admin can grant Super Admin role.")
            updates.append("role = ?")
            params.append(role)

    if is_verified is not None:
        updates.append("is_verified = ?")
        params.append(is_verified)

    if is_suspended is not None:
        updates.append("is_suspended = ?")
        params.append(is_suspended)

    if is_banned is not None:
        updates.append("is_banned = ?")
        params.append(is_banned)

    if updates:
        params.append(user_id)
        conn.execute(f"UPDATE users SET {', '.join(updates)} WHERE id = ?", params)
        conn.commit()

    conn.close()
    log_audit(current_user["id"], "UPDATE_USER_PERMISSIONS", "users", user_id, reason, f"Updated user #{user_id}: {', '.join(updates)}")
    return {"success": True, "message": "User status and role updated."}

@app.get("/api/admin/domains")
def get_allowed_domains(current_user: dict = Depends(require_role(["admin", "super_admin"]))):
    conn = get_db_connection()
    domains = conn.execute("SELECT * FROM allowed_domains ORDER BY id ASC").fetchall()
    conn.close()
    return {"domains": [dict(d) for d in domains]}

@app.post("/api/admin/domains")
def add_allowed_domain(data: CreateDomainRequest, current_user: dict = Depends(require_role(["admin", "super_admin"]))):
    domain = data.domain.strip().lower().replace("@", "")
    conn = get_db_connection()
    try:
        conn.execute("INSERT INTO allowed_domains (domain, university_name) VALUES (?, ?)", (domain, data.university_name.strip()))
        conn.commit()
    except Exception:
        conn.close()
        raise HTTPException(status_code=400, detail="Domain is already registered.")
    
    conn.close()
    log_audit(current_user["id"], "ADD_DOMAIN", "allowed_domains", 0, "Domain Policy", f"Added domain: @{domain}")
    return {"success": True, "message": f"Domain @{domain} added to allowed university registrations."}

@app.delete("/api/admin/domains/{domain_id}")
def delete_allowed_domain(domain_id: int, current_user: dict = Depends(require_role(["admin", "super_admin"]))):
    conn = get_db_connection()
    conn.execute("DELETE FROM allowed_domains WHERE id = ?", (domain_id,))
    conn.commit()
    conn.close()
    log_audit(current_user["id"], "DELETE_DOMAIN", "allowed_domains", domain_id, "Domain Policy", f"Removed domain ID #{domain_id}")
    return {"success": True, "message": "Domain removed from allowed list."}

@app.get("/api/admin/settings")
def get_settings():
    conn = get_db_connection()
    rows = conn.execute("SELECT key, value, description FROM university_settings").fetchall()
    conn.close()
    return {"settings": {r["key"]: r["value"] for r in rows}}

@app.put("/api/admin/settings")
def update_settings(data: UpdateSettingsRequest, current_user: dict = Depends(require_role(["admin", "super_admin"]))):
    conn = get_db_connection()
    fields = data.dict(exclude_unset=True)
    for k, v in fields.items():
        if v is not None:
            conn.execute("INSERT INTO university_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = ?", (k, str(v), str(v)))
    conn.commit()
    conn.close()
    log_audit(current_user["id"], "UPDATE_SETTINGS", "university_settings", 0, "Settings Configuration", "Updated platform configuration")
    return {"success": True, "message": "University settings updated."}

@app.get("/api/admin/audit-logs")
def get_audit_logs(current_user: dict = Depends(require_role(["admin", "super_admin"]))):
    conn = get_db_connection()
    logs = conn.execute("""
        SELECT a.*, u.username as admin_username, u.full_name as admin_name
        FROM audit_logs a
        JOIN users u ON a.admin_id = u.id
        ORDER BY a.created_at DESC
        LIMIT 50
    """, ()).fetchall()
    conn.close()
    return {"logs": [dict(l) for l in logs]}

# -------------------------------------------------------------
# 14. FRONTEND STATIC ASSETS & SPA ROUTING
# -------------------------------------------------------------

# Mount Frontend CSS and JS
if (FRONTEND_DIR / "css").exists():
    app.mount("/css", StaticFiles(directory=str(FRONTEND_DIR / "css")), name="css")
if (FRONTEND_DIR / "js").exists():
    app.mount("/js", StaticFiles(directory=str(FRONTEND_DIR / "js")), name="js")
if (FRONTEND_DIR / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIR / "assets")), name="assets")

@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    # If file exists in frontend, serve it
    potential_file = FRONTEND_DIR / full_path
    if full_path and potential_file.exists() and potential_file.is_file():
        return FileResponse(potential_file)
    # Default to index.html for SPA
    index_file = FRONTEND_DIR / "index.html"
    if index_file.exists():
        return FileResponse(index_file)
    return JSONResponse(status_code=404, content={"detail": "UniGram Frontend not built yet."})

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app:app", host="127.0.0.1", port=8000, reload=True)
