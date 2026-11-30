import os
import sys
from datetime import datetime, timedelta
from database import init_db, get_db_connection
from auth import hash_password

def seed():
    init_db()
    conn = get_db_connection()
    cursor = conn.cursor()

    # Clear existing data for clean seed
    tables = [
        "audit_logs", "reports", "event_registrations", "events", 
        "notifications", "messages", "conversation_members", "conversations",
        "story_views", "stories", "mutes", "blocks", "follows",
        "saved_posts", "comment_likes", "comments", "post_media", "likes",
        "posts", "club_members", "clubs", "auth_tokens", "email_verifications",
        "users", "allowed_domains", "university_settings"
    ]
    for tbl in tables:
        cursor.execute(f"DELETE FROM {tbl};")
        cursor.execute(f"DELETE FROM sqlite_sequence WHERE name='{tbl}';")

    # 1. Allowed Domains
    domains = [
        ("student.university.edu", "Apex State University - Student Body"),
        ("university.edu", "Apex State University - Faculty & Administration"),
        ("alumni.university.edu", "Apex State University - Alumni Network")
    ]
    for dom, uname in domains:
        cursor.execute(
            "INSERT INTO allowed_domains (domain, university_name) VALUES (?, ?)",
            (dom, uname)
        )

    # 2. University Settings
    settings = [
        ("university_name", "Apex University", "Official University Name"),
        ("campus_location", "North & Science Quad, Metropolitan Campus", "Campus physical address"),
        ("registration_enabled", "true", "Whether new student registration is currently open"),
        ("require_email_verification", "true", "Mandatory OTP / Domain verification"),
        ("app_name", "UniGram", "Platform branding name"),
        ("tagline", "Your Campus. Your Community.", "Campus social slogan"),
        ("maintenance_mode", "false", "Platform maintenance mode switch")
    ]
    for k, v, d in settings:
        cursor.execute(
            "INSERT INTO university_settings (key, value, description) VALUES (?, ?, ?)",
            (k, v, d)
        )

    # 3. Users
    pwd_student = hash_password("Student@123")
    pwd_mod = hash_password("Mod@123")
    pwd_admin = hash_password("Admin@123")
    pwd_super = hash_password("SuperAdmin@123")

    users_data = [
        # Super Admin
        ("superadmin@university.edu", "superadmin", "System Super Admin", pwd_super, "SU-0001", "1990-01-01", "Administration", "System Oversight", "Faculty", "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80", "UniGram System & Core Infrastructure Lead.", "super_admin", 1, 0, 0, 0),
        
        # Admin
        ("admin@university.edu", "campus_admin", "Dr. Jonathan Hayes", pwd_admin, "FA-1042", "1982-05-14", "Dean of Student Affairs", "University Administration", "Staff", "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80", "Dean of Student Affairs | Official University Notices & Community Management.", "admin", 1, 0, 0, 0),

        # Moderator
        ("moderator@university.edu", "campus_mod", "Prof. Clara Vance", pwd_mod, "FA-2291", "1988-11-20", "Computer Science & Ethics", "Faculty", "Faculty", "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=400&auto=format&fit=crop&q=80", "CS Faculty & Student Community Moderator | Ensuring safe & constructive discourse.", "moderator", 1, 0, 0, 0),

        # Students
        ("alex.chen@student.university.edu", "alex_chen", "Alex Chen", pwd_student, "ST-2023-8821", "2003-04-12", "Computer Science", "B.S. Computer Science", "3rd Year", "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=400&auto=format&fit=crop&q=80", "CS Junior 🤖 | President of AI & Robotics Club | Building autonomous rovers & web apps 💻", "student", 1, 0, 0, 0),
        
        ("sarah.jenkins@student.university.edu", "sarah_j", "Sarah Jenkins", pwd_student, "ST-2024-3319", "2004-09-22", "Design & Media Arts", "B.A. Digital Arts", "2nd Year", "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&auto=format&fit=crop&q=80", "Visual Designer & Campus Photographer 🎨 | Coffee + Late Night Figma sessions ☕ | Let's collab!", "student", 1, 0, 0, 0),

        ("david.kumar@student.university.edu", "david_k", "David Kumar", pwd_student, "ST-2022-7740", "2002-01-30", "Mechanical Engineering", "B.S. Mechanical Eng.", "4th Year", "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&auto=format&fit=crop&q=80", "MechEng Senior 🏎️ | Formula Student Team Captain | Addicted to 3D printing & drone racing.", "student", 1, 0, 0, 0),

        ("elena.rostova@student.university.edu", "elena_r", "Elena Rostova", pwd_student, "ST-2025-1104", "2005-06-18", "Biomedical Sciences", "B.S. Pre-Med", "1st Year", "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&auto=format&fit=crop&q=80", "Pre-Med Freshman 🧬 | Campus Volunteer Guild | Tennis player 🎾 | Exploring the campus one cafe at a time.", "student", 1, 0, 0, 0),

        ("marcus.vance@student.university.edu", "marcus_v", "Marcus Vance", pwd_student, "ST-2023-9902", "2003-12-05", "Business & Economics", "B.S. Finance", "3rd Year", "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=400&auto=format&fit=crop&q=80", "Fintech & Entrepreneurship Society VP 📈 | Debate Team 🎙️ | Always down for startup brainstorming.", "student", 1, 0, 0, 0)
    ]

    for u in users_data:
        cursor.execute("""
            INSERT INTO users (
                email, username, full_name, password_hash, student_id, dob,
                department, course, year, avatar, bio, role, is_verified,
                is_suspended, is_banned, is_private
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, u)

    # 4. Follows
    # alex (id:4), sarah (id:5), david (id:6), elena (id:7), marcus (id:8)
    follows_pairs = [
        (4, 5), (4, 6), (4, 8),
        (5, 4), (5, 7), (5, 8),
        (6, 4), (6, 5),
        (7, 4), (7, 5), (7, 8),
        (8, 4), (8, 5), (8, 6)
    ]
    for f, t in follows_pairs:
        cursor.execute("INSERT INTO follows (follower_id, following_id, status) VALUES (?, ?, 'accepted')", (f, t))

    # 5. Clubs / Communities
    clubs_data = [
        ("AI & Robotics Society", "Pioneering intelligent machines, computer vision, and autonomous rover competitions at Apex University.", "https://images.unsplash.com/photo-1485827404703-89b55fcc595e?w=400&auto=format&fit=crop&q=80", "https://images.unsplash.com/photo-1518770660439-4636190af475?w=1200&auto=format&fit=crop&q=80", 4, "Technology & Robotics"),
        ("Apex Photography Collective", "Capturing campus moments, student stories, architectural beauty, and analog/digital visual artistry.", "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=400&auto=format&fit=crop&q=80", "https://images.unsplash.com/photo-1452587925148-ce544e77e70d?w=1200&auto=format&fit=crop&q=80", 5, "Arts & Media"),
        ("Uni Hackathon Society", "Organizing 24-48 hour hackathons, mentorship sessions, and open-source project sprints.", "https://images.unsplash.com/photo-1504384308090-c894fdcc538d?w=400&auto=format&fit=crop&q=80", "https://images.unsplash.com/photo-1515187029135-18ee286d815b?w=1200&auto=format&fit=crop&q=80", 4, "Computer Science"),
        ("Apex Formula Student & Motorsports", "Designing, manufacturing, and racing single-seat formula electric racecars representing Apex.", "https://images.unsplash.com/photo-1568605117036-5fe5e7bab0b7?w=400&auto=format&fit=crop&q=80", "https://images.unsplash.com/photo-1511919884226-fd3cad34687c?w=1200&auto=format&fit=crop&q=80", 6, "Engineering & Motorsports"),
        ("Fintech & Entrepreneurship Hub", "Incubating student startups, venture capital workshops, and financial market modeling sessions.", "https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=400&auto=format&fit=crop&q=80", "https://images.unsplash.com/photo-1551836022-d5d88e9218df?w=1200&auto=format&fit=crop&q=80", 8, "Business & Startups")
    ]
    for name, desc, logo, banner, leader, cat in clubs_data:
        cursor.execute("""
            INSERT INTO clubs (name, description, logo_url, banner_url, leader_id, category, is_approved)
            VALUES (?, ?, ?, ?, ?, ?, 1)
        """, (name, desc, logo, banner, leader, cat))

    # Add Club Members
    club_memberships = [
        (1, 4, 'admin'), (1, 6, 'member'), (1, 5, 'member'),
        (2, 5, 'admin'), (2, 7, 'member'), (2, 4, 'member'),
        (3, 4, 'admin'), (3, 8, 'member'), (3, 5, 'member'),
        (4, 6, 'admin'), (4, 4, 'member'), (4, 8, 'member'),
        (5, 8, 'admin'), (5, 4, 'member'), (5, 7, 'member')
    ]
    for cid, uid, role in club_memberships:
        cursor.execute("INSERT INTO club_members (club_id, user_id, role) VALUES (?, ?, ?)", (cid, uid, role))

    # 6. University Events
    now = datetime.utcnow()
    events_data = [
        ("Apex Annual Hackathon 2026", "Join 300+ university engineers, designers, and innovators for 36 hours of relentless creation. $15,000 in grand prizes, cloud credits, and top-tier tech sponsor mentorship!", (now + timedelta(days=5)).strftime('%Y-%m-%d'), "09:00 AM", "Student Innovation Center & Grand Ballroom", 4, "Alex Chen (Hackathon Club)", "https://images.unsplash.com/photo-1504384308090-c894fdcc538d?w=1000&auto=format&fit=crop&q=80", "Technology", "https://hackathon.apex.edu/register", 300),
        
        ("Spring Campus Music & Art Festival", "Live acoustic sets, student indie rock bands, visual art gallery showcases, and food trucks all across the North Lawn!", (now + timedelta(days=9)).strftime('%Y-%m-%d'), "05:30 PM", "North Quad Amphitheatre", 5, "Sarah Jenkins (Arts Collective)", "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=1000&auto=format&fit=crop&q=80", "Culture & Arts", "https://events.apex.edu/springfest", 500),

        ("University Tech & Career Fair 2026", "Connect with 60+ premier hiring partners for summer internships and graduate full-time positions in tech, finance, biomedical, and engineering.", (now + timedelta(days=14)).strftime('%Y-%m-%d'), "10:00 AM", "University Sports Arena", 2, "Office of Career Services", "https://images.unsplash.com/photo-1511578314322-379afb476865?w=1000&auto=format&fit=crop&q=80", "Career", "https://careers.apex.edu/fair-2026", 1000),

        ("Apex RoboWars & Rover Demonstration", "Live autonomous obstacle navigation showdown and high-torque combat robot arena battles designed by our Mech & CS student teams.", (now + timedelta(days=18)).strftime('%Y-%m-%d'), "02:00 PM", "Engineering Atrium & Outdoor Track", 6, "David Kumar (Formula & Robotics)", "https://images.unsplash.com/photo-1485827404703-89b55fcc595e?w=1000&auto=format&fit=crop&q=80", "Engineering", "https://robotics.apex.edu/robowars", 250)
    ]
    for ev in events_data:
        cursor.execute("""
            INSERT INTO events (title, description, date, time, venue, organizer_id, organizer_name, poster_url, category, registration_link, max_participants)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, ev)

    # Event Registrations
    cursor.execute("INSERT INTO event_registrations (event_id, user_id, status) VALUES (1, 4, 'going')")
    cursor.execute("INSERT INTO event_registrations (event_id, user_id, status) VALUES (1, 5, 'going')")
    cursor.execute("INSERT INTO event_registrations (event_id, user_id, status) VALUES (1, 6, 'going')")
    cursor.execute("INSERT INTO event_registrations (event_id, user_id, status) VALUES (2, 7, 'going')")
    cursor.execute("INSERT INTO event_registrations (event_id, user_id, status) VALUES (3, 8, 'going')")

    # 7. Posts (Official Announcements + Student Content)
    posts_data = [
        # Official Admin Post (Announcement)
        (2, "📢 OFFICIAL ANNOUNCEMENT: Spring Semester 2026 Midterm Exam Schedule has officially been published on the Academic Portal. \n\nLibraries will remain open 24/7 with complimentary coffee stations starting next Monday. Good luck with your preparations! 📚✨ #ApexAnnouncements #Midterms2026 #CampusUpdates", "Dean's Office, Administration Hall", "university", None, 1, 1, (now - timedelta(hours=2)).strftime('%Y-%m-%d %H:%M:%S'), [
            ("https://images.unsplash.com/photo-1521587760476-6c12a4b040da?w=1200&auto=format&fit=crop&q=80", "image")
        ]),

        # Alex Chen - Robotics Post
        (4, "First outdoor trial with our autonomous rover sensor array! 🤖 Passed obstacle avoidance tests with 99.4% precision on the North Quad terrain. Huge shoutout to the robotics team for pulling two all-nighters! 🚀\n\nWho is ready for the RoboWars next month? #Robotics #AI #ApexEngineering #CampusLife #TechInnovation", "North Quad Robotics Field", "university", 1, 0, 0, (now - timedelta(hours=4)).strftime('%Y-%m-%d %H:%M:%S'), [
            ("https://images.unsplash.com/photo-1518770660439-4636190af475?w=1200&auto=format&fit=crop&q=80", "image"),
            ("https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=1200&auto=format&fit=crop&q=80", "image")
        ]),

        # Sarah Jenkins - Golden Hour Photography
        (5, "Golden hour hitting the Old Memorial Library tower just right today. 🌅 Sometimes you just have to pause between lectures and appreciate how cinematic our campus is.\n\nPrints available for the student art charity drive next Friday! 📸✨ #Photography #CampusVibes #ApexUniversity #GoldenHour #DesignArts", "Memorial Library Quad", "university", 2, 0, 0, (now - timedelta(hours=7)).strftime('%Y-%m-%d %H:%M:%S'), [
            ("https://images.unsplash.com/photo-1541339907198-e08756dedf3f?w=1200&auto=format&fit=crop&q=80", "image")
        ]),

        # David Kumar - Formula Car Assembly
        (6, "Suspension geometry locked in! 🏎️ Carbon fiber wings are cured and mounted on our 2026 EV single-seater. Track test at the motorsports circuit this Sunday. Huge energy in the garage! ⚡🔧\n\n#FormulaStudent #MechanicalEngineering #ApexMotorsports #EVRacing #EngineeringLife", "Formula Garage Bay 4", "university", 4, 0, 0, (now - timedelta(hours=14)).strftime('%Y-%m-%d %H:%M:%S'), [
            ("https://images.unsplash.com/photo-1568605117036-5fe5e7bab0b7?w=1200&auto=format&fit=crop&q=80", "image")
        ]),

        # Elena Rostova - Study Session
        (7, "Freshman year survival kit: 3 iced Americanos, flashcards, and a quiet corner in the Science Library atrium ☕🧬 Biology quiz tomorrow morning, send good energy! 🍀 #PreMedLife #FreshmanYear #ScienceLibrary #StudyGram #LateNightStudy", "Science Library 3rd Floor", "university", None, 0, 0, (now - timedelta(hours=18)).strftime('%Y-%m-%d %H:%M:%S'), [
            ("https://images.unsplash.com/photo-1434030216411-0b793f4b4173?w=1200&auto=format&fit=crop&q=80", "image")
        ]),

        # Marcus Vance - Fintech Pitch
        (8, "Thrilled to host our first VC Pitch Simulation with 40+ student startup founders! 💡 Incredible ideas ranging from campus micro-deliveries to decentralized student credentialing. The future is being built right here at Apex. 🚀 #Fintech #Startups #Entrepreneurship #VentureCapital #ApexBusiness", "Business School Lecture Hall A", "university", 5, 0, 0, (now - timedelta(days=1)).strftime('%Y-%m-%d %H:%M:%S'), [
            ("https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?w=1200&auto=format&fit=crop&q=80", "image")
        ])
    ]

    for uid, cap, loc, vis, cid, is_ann, is_pin, ctime, media in posts_data:
        cursor.execute("""
            INSERT INTO posts (user_id, caption, location, visibility, club_id, is_announcement, is_pinned, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (uid, cap, loc, vis, cid, is_ann, is_pin, ctime))
        post_id = cursor.lastrowid
        for idx, (m_url, m_type) in enumerate(media):
            cursor.execute("""
                INSERT INTO post_media (post_id, media_url, media_type, order_index)
                VALUES (?, ?, ?, ?)
            """, (post_id, m_url, m_type, idx))

    # 8. Likes
    likes_seed = [
        (4, 1), (5, 1), (6, 1), (7, 1), (8, 1), # On announcement
        (5, 2), (6, 2), (7, 2), (8, 2),         # On alex's rover
        (4, 3), (6, 3), (7, 3), (8, 3),         # On sarah's photo
        (4, 4), (5, 4), (8, 4),                 # On david's formula car
        (4, 5), (5, 5), (8, 5)                  # On elena's study gram
    ]
    for uid, pid in likes_seed:
        cursor.execute("INSERT INTO likes (user_id, post_id) VALUES (?, ?)", (uid, pid))

    # 9. Comments & Nested Replies
    comments_seed = [
        (4, 1, None, "Thank you for the 24/7 library hours! Essential for hackathon prep week."),
        (5, 1, 1, "Awesome! See you all at the library cafe."),
        (5, 2, None, "This looks unreal Alex! The obstacle evasion latency is super snappy."),
        (6, 2, 3, "Bro the chassis torque handling is looking solid too."),
        (4, 3, None, "Incredible framing Sarah! Looks like a movie poster."),
        (7, 3, 5, "I want a print for my dorm room wall! 😍"),
        (4, 4, None, "Can we mount our lidar sensor on the wing during the test run? 😂"),
        (6, 4, 7, "@alex_chen If you can keep it under 300 grams, deal! 🤝")
    ]
    for uid, pid, parent_id, content in comments_seed:
        cursor.execute("""
            INSERT INTO comments (user_id, post_id, parent_id, content)
            VALUES (?, ?, ?, ?)
        """, (uid, pid, parent_id, content))

    # 10. Stories (Active <24 hours)
    stories_seed = [
        (4, "https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=800&auto=format&fit=crop&q=80", "image", "Soldering sensor boards until 3am ⚡🛠️", "🔥", "CS & Robotics", (now + timedelta(hours=16)).strftime('%Y-%m-%d %H:%M:%S')),
        (5, "https://images.unsplash.com/photo-1492691527719-9d1e07e534b4?w=800&auto=format&fit=crop&q=80", "image", "Morning sunlight on the Quad lawn 🌿✨", "📸", "Design Arts", (now + timedelta(hours=19)).strftime('%Y-%m-%d %H:%M:%S')),
        (6, "https://images.unsplash.com/photo-1511919884226-fd3cad34687c?w=800&auto=format&fit=crop&q=80", "image", "Telemetry diagnostics all green! 🏎️💨", "🚀", "Mech Eng", (now + timedelta(hours=22)).strftime('%Y-%m-%d %H:%M:%S')),
        (7, "https://images.unsplash.com/photo-1532094349884-543bc11b234d?w=800&auto=format&fit=crop&q=80", "image", "Organic Chemistry lab experiments 🧪🔬", "🧬", "Pre-Med", (now + timedelta(hours=12)).strftime('%Y-%m-%d %H:%M:%S')),
        (8, "https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=800&auto=format&fit=crop&q=80", "image", "Guest lecture by Apex alumni at Goldman Sachs 💼📈", "💡", "Business", (now + timedelta(hours=10)).strftime('%Y-%m-%d %H:%M:%S'))
    ]
    for uid, murl, mtype, txt, emoji, dept, exp in stories_seed:
        cursor.execute("""
            INSERT INTO stories (user_id, media_url, media_type, text_overlay, emoji, department_tag, expires_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (uid, murl, mtype, txt, emoji, dept, exp))
        sid = cursor.lastrowid
        # Story views
        for viewer_id in [4, 5, 6, 7, 8]:
            if viewer_id != uid:
                cursor.execute("INSERT INTO story_views (story_id, user_id) VALUES (?, ?)", (sid, viewer_id))

    # 11. Conversations & Messages
    cursor.execute("""
        INSERT INTO conversations (name, is_group, created_by)
        VALUES ('Direct Chat', 0, 4)
    """)
    conv_1 = cursor.lastrowid
    cursor.execute("INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)", (conv_1, 4))
    cursor.execute("INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)", (conv_1, 5))

    messages_seed = [
        (conv_1, 4, "Hey Sarah! Are you coming to the Hackathon design sync this afternoon?", 1, (now - timedelta(minutes=45)).strftime('%Y-%m-%d %H:%M:%S')),
        (conv_1, 5, "Yes! Working on the official poster UI and badges in Figma right now. Will bring the prototypes to the student lounge at 4! 🎨", 1, (now - timedelta(minutes=30)).strftime('%Y-%m-%d %H:%M:%S')),
        (conv_1, 4, "Awesome, David said he'll show the hardware telemetry dashboard too. See you there!", 0, (now - timedelta(minutes=15)).strftime('%Y-%m-%d %H:%M:%S'))
    ]
    for cid, sid, txt, is_r, ctime in messages_seed:
        cursor.execute("""
            INSERT INTO messages (conversation_id, sender_id, content, is_read, created_at)
            VALUES (?, ?, ?, ?, ?)
        """, (cid, sid, txt, is_r, ctime))

    # Group Conversation (Apex Robotics & Dev Core)
    cursor.execute("""
        INSERT INTO conversations (name, is_group, avatar, created_by)
        VALUES ('🤖 Apex Hackathon Core Leads', 1, 'https://images.unsplash.com/photo-1504384308090-c894fdcc538d?w=200&auto=format&fit=crop&q=80', 4)
    """)
    conv_group = cursor.lastrowid
    for uid in [4, 5, 6, 8]:
        cursor.execute("INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)", (conv_group, uid))

    group_msgs = [
        (conv_group, 4, "Welcome everyone! We currently have 280 verified student registrations for the Hackathon.", (now - timedelta(hours=5)).strftime('%Y-%m-%d %H:%M:%S')),
        (conv_group, 6, "Hardware lab has 30 Arduino and ESP32 kits reserved for participants ⚡", (now - timedelta(hours=4)).strftime('%Y-%m-%d %H:%M:%S')),
        (conv_group, 8, "Sponsorship packages are finalized! Big thanks to campus alumni network 🤝", (now - timedelta(hours=3)).strftime('%Y-%m-%d %H:%M:%S')),
        (conv_group, 5, "Check out the new dark mode lanyard design! 🎨✨", (now - timedelta(hours=2)).strftime('%Y-%m-%d %H:%M:%S'))
    ]
    for cid, sid, txt, ctime in group_msgs:
        cursor.execute("INSERT INTO messages (conversation_id, sender_id, content, is_read, created_at) VALUES (?, ?, ?, 1, ?)", (cid, sid, txt, ctime))

    # 12. Notifications
    notifs = [
        (4, 5, 'like', 'post', 2, 'Sarah Jenkins liked your post: "First outdoor trial with our autonomous rover..."'),
        (4, 6, 'comment', 'post', 2, 'David Kumar commented on your post: "Bro the chassis torque handling..."'),
        (4, 7, 'follow', 'user', 7, 'Elena Rostova started following you.'),
        (4, 2, 'announcement', 'post', 1, 'Official Announcement: Spring Semester 2026 Midterm Exam Schedule has been published.')
    ]
    for uid, aid, ntype, etype, eid, msg in notifs:
        cursor.execute("""
            INSERT INTO notifications (user_id, actor_id, type, entity_type, entity_id, message, is_read)
            VALUES (?, ?, ?, ?, ?, ?, 0)
        """, (uid, aid, ntype, etype, eid, msg))

    # 13. Reports (for Moderator & Admin testing)
    reports_seed = [
        (5, 8, 'comment', 4, 'Spam', 'Promoting external non-university promotional link in comment section.', 'pending', None, ''),
        (7, 6, 'post', 4, 'Inappropriate content', 'Unverified fast vehicle testing claims without safety gear.', 'reviewing', 3, 'Checking safety compliance with campus safety office.')
    ]
    for rep, r_user, ctype, cid, rsn, dtl, st, rev_by, notes in reports_seed:
        cursor.execute("""
            INSERT INTO reports (reporter_id, reported_user_id, content_type, content_id, reason, details, status, reviewed_by, resolution_notes)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (rep, r_user, ctype, cid, rsn, dtl, st, rev_by, notes))

    # 14. Audit Logs
    audit_seed = [
        (2, "DOMAIN_ADDED", "allowed_domains", 1, "Initial configuration", "Added @student.university.edu domain"),
        (2, "SETTINGS_UPDATED", "university_settings", 0, "Policy Update", "Enabled mandatory university domain verification"),
        (3, "REPORT_STATUS_CHANGED", "reports", 2, "Moderation Review", "Changed status of report #2 to reviewing")
    ]
    for aid, act, tt, tid, rsn, dtl in audit_seed:
        cursor.execute("""
            INSERT INTO audit_logs (admin_id, action, target_type, target_id, reason, details)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (aid, act, tt, tid, rsn, dtl))

    conn.commit()
    conn.close()
    print("UniGram Seed Data successfully populated!")

if __name__ == "__main__":
    seed()
