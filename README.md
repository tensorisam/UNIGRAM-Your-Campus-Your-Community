# UniGram — University-Only Social Media Platform
> **"Your Campus. Your Community."**

UniGram is a modern, high-performance, private university-exclusive social media platform engineered for students, faculty, campus organizations, and administration. It delivers social networking tailored to university life (campus feed, 24-hour stories, direct messaging, events, clubs, moderation, and domain verification).

---

## 🏛️ Key Features & Modules

1. **University-Only Registration & Domain Verification**
   - Restricts account creation strictly to authorized university email domains (e.g. `@student.university.edu`, `@university.edu`).
   - Dynamic domain whitelist configured and managed by university administrators.
   - Live OTP verification workflow with tamper-proof security.
   - Encrypted private Student ID storage (strictly hidden from public profiles).

2. **Role-Based Access Control (RBAC)**
   - **Student**: Share multi-media posts, publish 24h stories, join clubs, RSVP to campus events, comment/like/bookmark, send DMs, report violations.
   - **Moderator**: Review reported posts/comments, issue student warnings, suspend accounts, review safety queues.
   - **Admin**: Manage student directory, configure allowed university email domains, update campus settings, manage events/announcements, audit logs.
   - **Super Admin**: Full system and security infrastructure oversight.

3. **Campus Social Feed & Media**
   - Filterable feed: *Campus Wide*, *Following*, *My Department*, *Official University Notices*.
   - Multi-image and video carousel support with double-tap heart likes.
   - Nested comment discussions and replies.
   - Clickable campus hashtags (`#Hackathon2026`, `#Robotics`) and student mentions (`@sarah_j`).

4. **24-Hour Campus Stories**
   - Ephemeral 24h auto-expiry with visual countdown progress bar.
   - Text overlays, custom emoji stickers, and department badges.
   - Real-time story viewer list & count tracking for creators.

5. **Direct & Group Messaging**
   - Private 1-on-1 and student team group chats.
   - Real-time message stream polling with photo/media sharing, read receipts, and online status indicators.

6. **Campus Events & Clubs Hub**
   - Discover hackathons, workshops, cultural fests, and career fairs with "Going" RSVP tracking.
   - Campus clubs and student societies (AI & Robotics, Photography, Formula Racing, Fintech).

7. **Safety, Moderation & Audit Logs**
   - Multi-category content reporting (Spam, Harassment, Hate Speech, Inappropriate Media).
   - Real-time audit trail of all staff actions, domain updates, and moderation decisions.

---

## 📂 Project Architecture

```
HTML PROJECT/
├── backend/
│   ├── app.py              # FastAPI application with complete REST endpoints
│   ├── database.py         # SQLite database schema, connections & WAL mode
│   ├── auth.py             # Bcrypt hashing, session tokens & RBAC middleware
│   ├── seed_data.py        # Seed data generator with demo accounts & posts
│   └── uploads/            # Stored media (avatars, posts, stories, events)
├── frontend/
│   ├── index.html          # Semantic SPA container with desktop & mobile layout
│   ├── css/
│   │   ├── main.css        # Design tokens, typography, CSS variables, buttons
│   │   ├── layout.css      # Desktop sidebar + Mobile bottom navigation bar
│   │   ├── components.css  # Post cards, story rings, reaction buttons, modals
│   │   ├── feed.css        # Feed tabs, widgets, discover grid, quick post bar
│   │   ├── chat.css        # Real-time messenger layout, bubbles & media
│   │   ├── admin.css       # KPI cards, data tables, domain cards, audit log
│   │   └── darkmode.css    # Obsidian dark mode palette and glassmorphism
│   └── js/
│       ├── api.js          # API client with token management & toast alerts
│       ├── state.js        # Global reactive state & UI sync
│       ├── auth.js         # Authentication, live domain check & demo switcher
│       ├── feed.js         # Feed controller, carousels, likes, comments, save
│       ├── stories.js      # Story player, timer bar, viewers list & creator
│       ├── profile.js      # Profile viewer, academic tabs & edit profile
│       ├── search.js       # Live search across students, tags, clubs, events
│       ├── chat.js         # Messenger controller, bubbles & attachments
│       ├── notifications.js# Notifications center & unread badge counters
│       ├── events.js       # University events calendar & RSVP tracker
│       ├── clubs.js        # Campus clubs directory & join actions
│       ├── admin.js        # Admin console, user management & moderation desk
│       └── app.js          # Application router, theme switcher & modals
├── requirements.txt        # Python backend dependencies
├── run.py                  # Single-entrypoint server launcher
└── start.bat               # 1-Click Windows batch launcher
```

---

## 🔑 Pre-Configured Demo Accounts

| Role | Username / Email | Password | Description |
| :--- | :--- | :--- | :--- |
| **Student** | `alex_chen` / `alex.chen@student.university.edu` | `Student@123` | CS Junior, AI & Robotics Club Lead |
| **Student** | `sarah_j` / `sarah.jenkins@student.university.edu` | `Student@123` | Design Arts Sophomore, Campus Photographer |
| **Student** | `david_k` / `david.kumar@student.university.edu` | `Student@123` | MechEng Senior, Formula Racing Captain |
| **Moderator** | `campus_mod` / `moderator@university.edu` | `Mod@123` | Prof. Clara Vance (Community Safety) |
| **Admin** | `campus_admin` / `admin@university.edu` | `Admin@123` | Dr. Jonathan Hayes (Dean of Student Affairs) |
| **Super Admin** | `superadmin` / `superadmin@university.edu` | `SuperAdmin@123` | System Super Administrator |

*(You can also use the **Demo Role Switcher** in the desktop sidebar or on the sign-in modal for 1-click account switching!)*

---

## 🚀 Quick Setup & Run Instructions

### Prerequisites
- Python 3.10+ installed

### 1. Install Dependencies
```bash
pip install -r requirements.txt
```

### 2. Start the UniGram Server
```bash
python run.py
```
*Or simply double-click `start.bat` on Windows.*

### 3. Open in Browser
Visit **`http://127.0.0.1:8000`** in your browser.

- **Live Demo:** https://unigram-orpin.vercel.app/

---

## 🛡️ Security & Privacy Features

- **Private Student IDs**: Student IDs are encrypted and never exposed in public endpoints or user profiles.
- **Server-Side Authorization**: Every administrative and moderation action is enforced strictly on the backend with permission middlewares.
- **Bcrypt Password Security**: Passwords are salted and hashed with bcrypt.
- **Audit Logs**: Tamper-evident record of administrative changes, user role updates, domain additions, and moderation actions.
- **Session Tokens**: Cryptographically secure 48-byte URL-safe tokens stored in SQLite with expiration management.
