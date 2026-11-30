import os
import sys
import uvicorn
from pathlib import Path

# Add backend to sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent / "backend"))

from database import init_db
from seed_data import seed

if __name__ == "__main__":
    db_file = Path(__file__).resolve().parent / "backend" / "unigram.db"
    if not db_file.exists():
        print("[UniGram] Initializing database and populating demo seed data...")
        seed()

    print("=" * 60)
    print("  >> UniGram Server Starting on http://127.0.0.1:8000")
    print("  >> 'Your Campus. Your Community.'")
    print("  >> Fast Demo Accounts:")
    print("     - Student:    alex_chen / Student@123")
    print("     - Moderator:  campus_mod / Mod@123")
    print("     - Admin:      campus_admin / Admin@123")
    print("     - SuperAdmin: superadmin / SuperAdmin@123")
    print("=" * 60)

    uvicorn.run("backend.app:app", host="127.0.0.1", port=8000, reload=True)
