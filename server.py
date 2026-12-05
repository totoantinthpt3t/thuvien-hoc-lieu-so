#!/usr/bin/env python3
"""
Thư viện Học liệu số - Tổ chuyên môn - Trường THPT Tôn Thất Tùng, TP. Đà Nẵng
Zero-dependency Python 3 backend (http.server + sqlite3 + multipart upload).
"""

import hashlib
import hmac
import html
import io
import json
import mimetypes
import os
import re
import secrets
import shutil
import sqlite3
import sys
import unicodedata
import urllib.parse
from datetime import datetime
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

try:
    from PIL import Image as PILImage, ImageOps as PILImageOps
    PIL_AVAILABLE = True
except Exception:
    PIL_AVAILABLE = False

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
DATA_DIR = BASE_DIR / "data"
UPLOAD_PHOTOS_DIR = DATA_DIR / "uploads" / "photos"
UPLOAD_DOCS_DIR = DATA_DIR / "uploads" / "docs"
UPLOAD_AVATARS_DIR = DATA_DIR / "uploads" / "avatars"
ACTIVITY_DIR = BASE_DIR / "Ảnh hoạt động"
DB_PATH = DATA_DIR / "thuvien.db"

for d in (DATA_DIR, UPLOAD_PHOTOS_DIR, UPLOAD_DOCS_DIR, UPLOAD_AVATARS_DIR):
    d.mkdir(parents=True, exist_ok=True)

ALLOWED_PHOTO_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".jfif"}
ALLOWED_DOC_EXT = {
    ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
    ".txt", ".md", ".csv", ".zip", ".rar", ".jpg", ".jpeg", ".png", ".webp"
}


def now_iso() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def get_realtime_school_year_info():
    """
    Real-time academic year & semester calculation:
    - Starting September 5 each year, academic year Y - (Y+1) becomes active.
    - Sept 5 -> Jan 15: Học kỳ I
    - Jan 16 -> Sept 4: Học kỳ II
    """
    now = datetime.now()
    if (now.month, now.day) >= (9, 5):
        start_y = now.year
    else:
        start_y = now.year - 1

    current_year = f"{start_y} - {start_y + 1}"
    if (now.month, now.day) >= (9, 5) or (now.month == 1 and now.day <= 15):
        current_sem = "Học kỳ I"
    else:
        current_sem = "Học kỳ II"

    base_start = min(2026, start_y)
    years = [f"{y} - {y + 1}" for y in range(start_y, base_start - 1, -1)]
    return current_year, current_sem, years


def strip_accents(text: str) -> str:
    s = text.replace("đ", "d").replace("Đ", "D")
    nfkd = unicodedata.normalize("NFKD", s)
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch))


def make_teacher_username(full_name: str, existing_usernames: set[str]) -> str:
    cleaned = full_name.strip()
    cleaned = re.sub(r"^(cô|thầy|ông|bà|ths\.?|ts\.?|cn\.?|pgs\.?)\s+", "", cleaned, flags=re.IGNORECASE)
    ascii_name = strip_accents(cleaned).lower()
    words = re.findall(r"[a-z0-9]+", ascii_name)
    if len(words) >= 2:
        base = words[-2] + words[-1]
    elif len(words) == 1:
        base = words[0]
    else:
        base = "giaovien"

    candidate = base
    n = 2
    while candidate in existing_usernames:
        candidate = f"{base}{n}"
        n += 1
    existing_usernames.add(candidate)
    return candidate


def hash_password(password: str, salt: str | None = None) -> str:
    if salt is None:
        salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return f"{salt}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt, hex_hash = stored.split("$", 1)
    except ValueError:
        return False
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return hmac.compare_digest(dk.hex(), hex_hash)


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def sync_teacher_accounts(conn: sqlite3.Connection):
    cur = conn.cursor()
    cur.execute(
        """
        DELETE FROM users
        WHERE role = 'teacher'
          AND member_id IS NULL
          AND username IN ('totruong', 'giaovien', 'cotam', 'cotung')
        """
    )

    existing_usernames = {r["username"].lower() for r in cur.execute("SELECT username FROM users").fetchall()}
    linked_member_ids = {
        r["member_id"]
        for r in cur.execute("SELECT member_id FROM users WHERE member_id IS NOT NULL").fetchall()
    }

    members = cur.execute("SELECT * FROM members ORDER BY role_rank ASC, id ASC").fetchall()
    for m in members:
        if m["id"] in linked_member_ids:
            continue
        uname = make_teacher_username(m["full_name"], existing_usernames)
        cur.execute(
            """
            INSERT INTO users(username, password_hash, full_name, role, title, email, member_id, active, created_at)
            VALUES (?, ?, ?, 'teacher', ?, ?, ?, 1, ?)
            """,
            (uname, hash_password("12345"), m["full_name"], m["position"], m["email"] or "", m["id"], now_iso()),
        )

    # Link documents' uploaded_by to matching user by full_name if uploaded_by is NULL
    users_by_name = {
        r["full_name"]: r["id"]
        for r in cur.execute("SELECT id, full_name FROM users").fetchall()
    }
    for doc in cur.execute("SELECT id, uploaded_by, uploaded_by_name FROM documents").fetchall():
        if doc["uploaded_by"] is None and doc["uploaded_by_name"] in users_by_name:
            cur.execute("UPDATE documents SET uploaded_by = ? WHERE id = ?", (users_by_name[doc["uploaded_by_name"]], doc["id"]))


def init_db():
    conn = get_db()
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS activities (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT UNIQUE NOT NULL,
            layout_type TEXT NOT NULL DEFAULT 'zigzag' CHECK(layout_type IN ('zigzag', 'lesson_group')),
            description TEXT DEFAULT '',
            sort_order INTEGER DEFAULT 10,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS doc_folders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT UNIQUE NOT NULL,
            sort_order INTEGER DEFAULT 10,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            full_name TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('admin', 'teacher', 'guest')),
            title TEXT DEFAULT '',
            email TEXT DEFAULT '',
            member_id INTEGER,
            active INTEGER DEFAULT 1,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS members (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            full_name TEXT NOT NULL,
            position TEXT NOT NULL,
            role_rank INTEGER DEFAULT 3,
            subject TEXT NOT NULL,
            qualification TEXT DEFAULT '',
            bio TEXT DEFAULT '',
            email TEXT DEFAULT '',
            avatar_url TEXT DEFAULT '',
            avatar_color TEXT DEFAULT '#1d4ed8',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS photos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            category TEXT NOT NULL,
            school_year TEXT DEFAULT '2026 - 2027',
            teacher_group TEXT DEFAULT '',
            description TEXT DEFAULT '',
            event_date TEXT DEFAULT '',
            image_url TEXT NOT NULL,
            is_featured INTEGER DEFAULT 1,
            uploaded_by INTEGER,
            uploaded_by_name TEXT DEFAULT 'Tổ chuyên môn',
            created_at TEXT NOT NULL,
            FOREIGN KEY(uploaded_by) REFERENCES users(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS documents (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT DEFAULT '',
            title TEXT NOT NULL,
            category TEXT NOT NULL,
            school_year TEXT DEFAULT '2026 - 2027',
            semester TEXT DEFAULT 'Học kỳ I',
            doc_date TEXT DEFAULT '',
            summary TEXT DEFAULT '',
            content TEXT DEFAULT '',
            file_name TEXT DEFAULT '',
            file_url TEXT DEFAULT '',
            file_size INTEGER DEFAULT 0,
            uploaded_by INTEGER,
            uploaded_by_name TEXT DEFAULT 'Tổ chuyên môn',
            created_at TEXT NOT NULL,
            FOREIGN KEY(uploaded_by) REFERENCES users(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_name TEXT NOT NULL,
            user_role TEXT NOT NULL,
            action TEXT NOT NULL,
            detail TEXT DEFAULT '',
            created_at TEXT NOT NULL
        );
        """
    )

    # Safe migrations
    member_cols = [r["name"] for r in cur.execute("PRAGMA table_info(members)").fetchall()]
    if "avatar_url" not in member_cols:
        cur.execute("ALTER TABLE members ADD COLUMN avatar_url TEXT DEFAULT ''")

    photo_cols = [r["name"] for r in cur.execute("PRAGMA table_info(photos)").fetchall()]
    if "school_year" not in photo_cols:
        cur.execute("ALTER TABLE photos ADD COLUMN school_year TEXT DEFAULT '2026 - 2027'")
    if "teacher_group" not in photo_cols:
        cur.execute("ALTER TABLE photos ADD COLUMN teacher_group TEXT DEFAULT ''")

    user_cols = [r["name"] for r in cur.execute("PRAGMA table_info(users)").fetchall()]
    if "member_id" not in user_cols:
        cur.execute("ALTER TABLE users ADD COLUMN member_id INTEGER")

    cur_sy, _, _ = get_realtime_school_year_info()
    cur.execute("UPDATE photos SET school_year = ? WHERE school_year IS NULL OR trim(school_year) = ''", (cur_sy,))

    # Seed activities table if empty
    if cur.execute("SELECT COUNT(*) FROM activities").fetchone()[0] == 0:
        seed_acts = [
            ("Khai giảng", "zigzag", "Không khí hân hoan ngày tựu trường của thầy và trò Trường THPT Tôn Thất Tùng.", 1),
            ("20/11", "zigzag", "Những khoảnh khắc rạng rỡ, ấm áp của tập thể giáo viên trong ngày hội tri ân 20/11.", 2),
            ("Hội nghị VC-NLĐ", "zigzag", "Tập thể tổ tham dự, đóng góp tham luận và đồng hành cùng nhiệm vụ năm học mới.", 3),
            ("Tiết dự giờ", "lesson_group", "Các tiết dạy minh họa, thao giảng đổi mới phương pháp của từng thầy cô trong tổ.", 4),
        ]
        for name, ltype, desc, order in seed_acts:
            cur.execute(
                "INSERT INTO activities(name, layout_type, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?)",
                (name, ltype, desc, order, now_iso()),
            )

    # Seed doc_folders table if empty
    if cur.execute("SELECT COUNT(*) FROM doc_folders").fetchone()[0] == 0:
        for idx, fname in enumerate(["Biên bản họp tổ", "Sinh hoạt chuyên đề", "Kế hoạch & Hồ sơ", "Học liệu số"], start=1):
            cur.execute(
                "INSERT INTO doc_folders(name, sort_order, created_at) VALUES (?, ?, ?)",
                (fname, idx, now_iso()),
            )

    # Seed settings
    clean_intro = (
        "Tổ Toán – Tin Trường THPT Tôn Thất Tùng là một mái nhà sư phạm gắn bó, chân thành và đầy nhiệt huyết. "
        "Nơi mỗi thầy cô cùng nhau sẻ chia kinh nghiệm giảng dạy, vun đắp tình yêu tri thức cho học trò và "
        "lưu giữ những khoảnh khắc đẹp bên nhau qua từng mùa khai giảng, ngày hội 20/11 hay những tiết thao giảng đầy tâm huyết."
    )
    default_settings = {
        "department_name": "Tổ Toán – Tin",
        "school_name": "Trường THPT Tôn Thất Tùng – Thành phố Đà Nẵng",
        "slogan": "KẾT NỐI TRI THỨC – LAN TỎA SÁNG TẠO – KIẾN TẠO TƯƠNG LAI",
        "school_year": cur_sy,
        "address": "200 Trần Nhân Tông, TP. Đà Nẵng",
        "phone": "02363 935 191 – 02363 935 201",
        "email": "[Chờ cung cấp]",
        "intro": clean_intro,
        "hero_desc": "Không gian giới thiệu tập thể tổ, lưu giữ hình ảnh hoạt động qua từng năm học và chia sẻ tài liệu chuyên môn phục vụ công tác giảng dạy.",
        "about_quote": "Mỗi tiết dạy là một hành trình sẻ chia tri thức, mỗi khoảnh khắc bên nhau là một kỷ niệm đẹp để cả tập thể cùng gìn giữ qua từng năm học.",
        "about_photo_url": "",
    }
    for k, v in default_settings.items():
        cur.execute("INSERT OR IGNORE INTO settings(key, value) VALUES(?, ?)", (k, v))

    # Core Admin (Kỹ thuật viên) & Guest
    if not cur.execute("SELECT 1 FROM users WHERE username = 'admin'").fetchone():
        cur.execute(
            """
            INSERT INTO users(username, password_hash, full_name, role, title, email, active, created_at)
            VALUES ('admin', ?, 'Kỹ thuật viên Quản trị', 'admin', 'Quản trị kỹ thuật hệ thống', 'kythuat.ttt@danang.edu.vn', 1, ?)
            """,
            (hash_password("admin123"), now_iso()),
        )
    if not cur.execute("SELECT 1 FROM users WHERE username = 'khach'").fetchone():
        cur.execute(
            """
            INSERT INTO users(username, password_hash, full_name, role, title, email, active, created_at)
            VALUES ('khach', ?, 'Tài khoản Khách', 'guest', 'Khách xem tài liệu', '', 1, ?)
            """,
            (hash_password("khach123"), now_iso()),
        )

    # Seed members if empty
    if cur.execute("SELECT COUNT(*) FROM members").fetchone()[0] == 0:
        seed_members = [
            ("Phạm Thị Lương", "Tổ trưởng chuyên môn", 1, "Toán học", "", "", "", "", "#b45309"),
            ("Phạm Thị Nga", "Tổ phó chuyên môn", 2, "Tin học", "", "", "", "", "#0284c7"),
            ("Huỳnh Thị Như Huệ", "Tổ viên", 3, "Toán học", "", "", "", "", "#1d4ed8"),
            ("Đàm Quốc Bảo Hùng", "Tổ viên", 3, "Toán học", "", "", "", "", "#0c2d57"),
            ("Nguyễn Thị Thu Huyền", "Tổ viên", 3, "Toán học", "", "", "", "", "#0f766e"),
            ("Trương Nữ Thu Hương", "Tổ viên", 3, "Toán học", "", "", "", "", "#4338ca"),
            ("Ngô Thị Hoài Phương", "Tổ viên", 3, "Toán học", "", "", "", "", "#0369a1"),
            ("Phan Thanh Phương", "Tổ viên", 3, "Toán học", "", "", "", "", "#1e40af"),
            ("Lê Thị Thuỳ Trang", "Tổ viên", 3, "Toán học", "", "", "", "", "#be123c"),
            ("Vũ Thanh Tùng", "Tổ viên", 3, "Toán học", "", "", "", "", "#b45309"),
            ("Phan Thị Tường Vy", "Tổ viên", 3, "Toán học", "", "", "", "", "#0d9488"),
            ("Lê Viết Hoàng", "Tổ viên", 3, "Toán học", "", "", "", "", "#1d4ed8"),
            ("Phạm Thị Ngọc Anh", "Tổ viên", 3, "Tin học", "", "", "", "", "#0284c7"),
            ("Dương Thị Minh Tâm", "Tổ viên", 3, "Tin học", "", "", "", "", "#0f766e"),
            ("Nguyễn Thị Tuyết Trâm", "Tổ viên", 3, "Tin học", "", "", "", "", "#4338ca"),
        ]
        for row in seed_members:
            cur.execute(
                """
                INSERT INTO members(full_name, position, role_rank, subject, qualification, bio, email, avatar_url, avatar_color, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (*row, now_iso()),
            )

    sync_teacher_accounts(conn)

    # Seed photos if empty
    if cur.execute("SELECT COUNT(*) FROM photos").fetchone()[0] == 0:
        curated_meta = {
            ("20.11", "20.11.jpg"): (
                "Tập thể Tổ chuyên môn kỷ niệm Ngày Nhà giáo Việt Nam 20/11",
                "20/11", cur_sy, "",
                "Các thầy cô trong tổ cùng nhau chụp ảnh lưu niệm trên sân khấu chính Trường THPT Tôn Thất Tùng trong không khí ấm áp, rạng rỡ của ngày hội tri ân 20/11.",
                "2026-11-20",
            ),
            ("20.11", "20.11 2.jpg"): (
                "Tập thể Hội đồng Sư phạm trước cổng Trường THPT Tôn Thất Tùng",
                "20/11", cur_sy, "",
                "Toàn thể cán bộ, giáo viên, nhân viên nhà trường rạng rỡ trong tà áo dài truyền thống lưu giữ khoảnh khắc đẹp trước cổng trường thân yêu.",
                "2026-11-20",
            ),
            ("Hội nghị VC-NLĐ", "Hội nghị.jpg"): (
                "Tập thể Tổ tham dự Hội nghị Viên chức, Người lao động",
                "Hội nghị VC-NLĐ", cur_sy, "",
                "Các thành viên trong tổ chụp ảnh lưu niệm tại Hội nghị Viên chức, Người lao động năm học 2026 – 2027 với tinh thần đoàn kết và quyết tâm cao.",
                "2026-10-17",
            ),
            ("Hội nghị VC-NLĐ", "Hội nghị 2.jpg"): (
                "Lãnh đạo Sở GD&ĐT TP. Đà Nẵng tặng hoa chúc mừng Hội nghị",
                "Hội nghị VC-NLĐ", cur_sy, "",
                "Đại diện lãnh đạo Sở Giáo dục và Đào tạo TP. Đà Nẵng trao lẵng hoa tươi thắm chúc mừng Hội nghị VC-NLĐ năm học 2026 – 2027.",
                "2026-10-17",
            ),
            ("Hội nghị VC-NLĐ", "Hội nghị 3.jpg"): (
                "Phát biểu tham luận tại Hội nghị Viên chức, Người lao động",
                "Hội nghị VC-NLĐ", cur_sy, "",
                "Giáo viên trình bày tham luận đóng góp giải pháp đổi mới phương pháp dạy học và đẩy mạnh ứng dụng công nghệ số trong nhà trường.",
                "2026-10-17",
            ),
            ("Các tiết dự giờ", "Trâm.jpg"): (
                "Tiết thao giảng Tin học: Thiết bị mạng Hub & Switch",
                "Tiết dự giờ", cur_sy, "Cô Lê Thị Bảo Trâm – Tin học",
                "Khởi động tình huống thực tế giúp học sinh phân biệt cơ chế truyền dữ liệu giữa Hub và Switch.",
                "2026-11-12",
            ),
            ("Các tiết dự giờ", "Tâm.jpg"): (
                "Tiết dự giờ thực hành Tin học: Liên kết trong Website",
                "Tiết dự giờ", cur_sy, "Cô Trần Thị Thanh Tâm – Tin học",
                "Học sinh thực hành tạo liên kết nội bộ bằng HTML trực tiếp trên phòng máy tính hiện đại.",
                "2026-11-14",
            ),
            ("Các tiết dự giờ", "Tùng.jpg"): (
                "Tiết dự giờ Toán học: Vectơ trong không gian",
                "Tiết dự giờ", cur_sy, "Cô Phạm Thị Thanh Tùng – Toán học",
                "Kết hợp bảng phấn truyền thống và màn hình tương tác trực quan trong bài học Vectơ trong không gian.",
                "2026-11-15",
            ),
        }

        if ACTIVITY_DIR.exists():
            for folder in sorted(ACTIVITY_DIR.iterdir()):
                if not folder.is_dir():
                    continue
                for img in sorted(folder.iterdir()):
                    if img.is_file() and img.suffix.lower() in ALLOWED_PHOTO_EXT:
                        rel_url = "/activity-media/" + urllib.parse.quote(f"{folder.name}/{img.name}")
                        meta = curated_meta.get((folder.name, img.name))
                        if meta:
                            title, cat, sy, tgroup, desc, ev_date = meta
                            cur.execute(
                                """
                                INSERT INTO photos(title, category, school_year, teacher_group, description, event_date, image_url, is_featured, uploaded_by, uploaded_by_name, created_at)
                                VALUES (?, ?, ?, ?, ?, ?, ?, 1, NULL, 'Cô Nguyễn Thị Minh Châu', ?)
                                """,
                                (title, cat, sy, tgroup, desc, ev_date, rel_url, now_iso()),
                            )

    # Ensure existing 'Tiết dự giờ' photos have teacher_group set AND each of the 3 presenters has 3 demo photos!
    cur.execute(
        "UPDATE photos SET teacher_group = 'Cô Lê Thị Bảo Trâm – Tin học' WHERE category = 'Tiết dự giờ' AND (teacher_group IS NULL OR teacher_group = '') AND (image_url LIKE '%Tr%C3%A2m%' OR title LIKE '%Bảo Trâm%')"
    )
    cur.execute(
        "UPDATE photos SET teacher_group = 'Cô Trần Thị Thanh Tâm – Tin học' WHERE category = 'Tiết dự giờ' AND (teacher_group IS NULL OR teacher_group = '') AND (image_url LIKE '%T%C3%A2m%' OR title LIKE '%Thanh Tâm%')"
    )
    cur.execute(
        "UPDATE photos SET teacher_group = 'Cô Phạm Thị Thanh Tùng – Toán học' WHERE category = 'Tiết dự giờ' AND (teacher_group IS NULL OR teacher_group = '') AND (image_url LIKE '%T%C3%B9ng%' OR title LIKE '%Thanh Tùng%')"
    )

    # Add extra illustration photos so each of the 3 observation presenters has 3 photos (as requested in item 6!)
    demo_lesson_presenters = [
        (
            "Cô Lê Thị Bảo Trâm – Tin học",
            "/activity-media/" + urllib.parse.quote("Các tiết dự giờ/Trâm.jpg"),
            "2026-11-12",
            [
                ("Thảo luận nhóm phân biệt Hub và Switch", "Học sinh sôi nổi thảo luận bài tập tình huống lựa chọn thiết bị mạng phù hợp cho phòng máy."),
                ("Tổng kết bài học và đánh giá sản phẩm nhóm", "Giáo viên nhận xét, chốt kiến thức trọng tâm giúp học sinh nắm vững bản chất kết nối mạng."),
            ],
        ),
        (
            "Cô Trần Thị Thanh Tâm – Tin học",
            "/activity-media/" + urllib.parse.quote("Các tiết dự giờ/Tâm.jpg"),
            "2026-11-14",
            [
                ("Hướng dẫn cú pháp thẻ liên kết nội bộ HTML", "Cô Thanh Tâm hướng dẫn từng bước tạo thuộc tính id và liên kết neo trên trang web thực tế."),
                ("Học sinh thực hành hoàn thiện sản phẩm tại phòng máy", "Các em học sinh tự tay kiểm thử liên kết mượt mà trên trình duyệt ngay trong giờ học."),
            ],
        ),
        (
            "Cô Phạm Thị Thanh Tùng – Toán học",
            "/activity-media/" + urllib.parse.quote("Các tiết dự giờ/Tùng.jpg"),
            "2026-11-15",
            [
                ("Minh họa trực quan hiệu hai vectơ trong không gian", "Mô phỏng hình học không gian rõ nét trên màn hình tương tác giúp học sinh dễ dàng hình dung."),
                ("Học sinh vận dụng giải bài tập ngay tại lớp", "Không khí lớp học tập trung, tích cực hưởng ứng đợt thao giảng chào mừng Ngày Nhà giáo Việt Nam 20/11."),
            ],
        ),
    ]
    for tgroup, img_url, ev_date, extras in demo_lesson_presenters:
        cnt = cur.execute(
            "SELECT COUNT(*) FROM photos WHERE category = 'Tiết dự giờ' AND teacher_group = ?",
            (tgroup,),
        ).fetchone()[0]
        if cnt == 1:
            for ex_title, ex_desc in extras:
                cur.execute(
                    """
                    INSERT INTO photos(title, category, school_year, teacher_group, description, event_date, image_url, is_featured, uploaded_by, uploaded_by_name, created_at)
                    VALUES (?, 'Tiết dự giờ', ?, ?, ?, ?, ?, 0, NULL, 'Cô Nguyễn Thị Minh Châu', ?)
                    """,
                    (ex_title, cur_sy, tgroup, ex_desc, ev_date, img_url, now_iso()),
                )

    conn.commit()
    conn.close()


def parse_multipart(content_type: str, body: bytes):
    m = re.search(r'boundary=(?:"([^"]+)"|([^\s;]+))', content_type)
    if not m:
        return {}, {}
    boundary = (m.group(1) or m.group(2)).encode("utf-8")
    delimiter = b"--" + boundary
    parts = body.split(delimiter)

    fields = {}
    files = {}
    for part in parts[1:]:
        if part.startswith(b"--"):
            break
        if part.startswith(b"\r\n"):
            part = part[2:]
        if part.endswith(b"\r\n"):
            part = part[:-2]
        sep_idx = part.find(b"\r\n\r\n")
        if sep_idx == -1:
            continue
        raw_headers = part[:sep_idx].decode("utf-8", errors="replace")
        content = part[sep_idx + 4:]

        disp = ""
        part_ct = "application/octet-stream"
        for line in raw_headers.split("\r\n"):
            low = line.lower()
            if low.startswith("content-disposition:"):
                disp = line
            elif low.startswith("content-type:"):
                part_ct = line.split(":", 1)[1].strip()

        name_m = re.search(r'name="([^"]+)"', disp)
        if not name_m:
            continue
        field_name = name_m.group(1)
        fn_m = re.search(r'filename="([^"]*)"', disp)
        if fn_m:
            filename = os.path.basename(fn_m.group(1))
            files.setdefault(field_name, []).append({
                "filename": filename,
                "content_type": part_ct,
                "data": content,
            })
        else:
            fields[field_name] = content.decode("utf-8", errors="replace")
    return fields, files


def first_file(files_dict: dict, key: str):
    arr = files_dict.get(key) or []
    for f in arr:
        if f.get("filename"):
            return f
    return None


def sanitize_filename(filename: str) -> str:
    stem = Path(filename).stem
    ext = Path(filename).suffix.lower()
    safe_stem = re.sub(r"[^a-zA-Z0-9_\-\u00C0-\u1EF9 ]+", "", stem).strip().replace(" ", "_")
    if not safe_stem:
        safe_stem = "file"
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S") + "_" + secrets.token_hex(3)
    return f"{stamp}_{safe_stem[:60]}{ext}"


def optimize_uploaded_image(raw_bytes: bytes, filename: str, kind: str = "photo") -> tuple[bytes, str]:
    """
    Balanced server-side image optimization (sharpness vs. storage):
    - Activity photos ('photo'): max 1920px long edge, WebP quality 84 (sharp Full HD, ~75-85% smaller).
    - Teacher avatars ('avatar'): max 512px long edge, WebP quality 88 (Retina crisp, ~15-35 KB).
    - Skips animated GIFs & avoids double-compressing already compact WebP files from the browser.
    """
    ext = Path(filename).suffix.lower()
    if not PIL_AVAILABLE or ext == ".gif" or not raw_bytes:
        return raw_bytes, filename

    max_side = 640 if kind == "avatar" else 1920
    quality = 92 if kind == "avatar" else 84
    passthrough_limit = 220 * 1024 if kind == "avatar" else 950 * 1024

    try:
        with PILImage.open(io.BytesIO(raw_bytes)) as img:
            img = PILImageOps.exif_transpose(img)
            w, h = img.size

            # Already compact WebP within target resolution (e.g. client-side compressed): keep untouched!
            if ext == ".webp" and max(w, h) <= max_side and len(raw_bytes) <= passthrough_limit:
                return raw_bytes, filename

            resized = False
            if max(w, h) > max_side:
                ratio = max_side / float(max(w, h))
                new_size = (max(1, round(w * ratio)), max(1, round(h * ratio)))
                img = img.resize(new_size, PILImage.Resampling.LANCZOS)
                resized = True

            # Preserve alpha only if actually transparent; otherwise flatten to crisp RGB
            has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)
            if has_alpha:
                img = img.convert("RGBA")
            elif img.mode != "RGB":
                img = img.convert("RGB")

            buf = io.BytesIO()
            img.save(buf, format="WEBP", quality=quality, method=5)
            out_bytes = buf.getvalue()

            # Never inflate an already-small image that didn't need resizing
            if not resized and len(out_bytes) >= len(raw_bytes):
                return raw_bytes, filename

            out_name = f"{Path(filename).stem}.webp"
            return out_bytes, out_name
    except Exception:
        return raw_bytes, filename


def safe_unlink_old_avatar(conn: sqlite3.Connection, old_avatar_url: str, exclude_member_id: int | None = None):
    if not old_avatar_url or not old_avatar_url.startswith("/uploads/avatars/"):
        return
    fname = os.path.basename(urllib.parse.unquote(old_avatar_url[len("/uploads/avatars/"):]))
    if fname.startswith("gv_avatar_"):
        return
    if exclude_member_id is not None:
        refs = conn.execute(
            "SELECT COUNT(*) FROM members WHERE avatar_url = ? AND id != ?",
            (old_avatar_url, exclude_member_id),
        ).fetchone()[0]
        if refs > 0:
            return
    old_path = UPLOAD_AVATARS_DIR / fname
    if old_path.exists():
        try:
            old_path.unlink()
        except Exception:
            pass


def log_action(conn: sqlite3.Connection, user: dict, action: str, detail: str = ""):
    conn.execute(
        "INSERT INTO audit_logs(user_name, user_role, action, detail, created_at) VALUES (?, ?, ?, ?, ?)",
        (user["full_name"], user["role"], action, detail, now_iso()),
    )


def get_join_years_map(conn) -> dict:
    row = conn.execute("SELECT value FROM settings WHERE key = 'member_join_years'").fetchone()
    if not row or not row["value"]:
        return {}
    try:
        obj = json.loads(row["value"])
        return obj if isinstance(obj, dict) else {}
    except Exception:
        return {}


def set_member_join_year(conn, member_id, join_year: str) -> str:
    m = get_join_years_map(conn)
    key = str(member_id)
    val = (join_year or "").strip()
    if val:
        m[key] = val
    else:
        m.pop(key, None)
    conn.execute(
        "INSERT INTO settings(key, value) VALUES ('member_join_years', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (json.dumps(m, ensure_ascii=False),),
    )
    return val


def parse_doc_files(doc: dict) -> list:
    if not doc:
        return []
    raw_url = (doc.get("file_url") or "").strip()
    if raw_url.startswith("["):
        try:
            arr = json.loads(raw_url)
            if isinstance(arr, list):
                out = []
                for x in arr:
                    if isinstance(x, dict) and x.get("url"):
                        out.append({
                            "name": str(x.get("name") or "Tệp đính kèm"),
                            "url": str(x.get("url")),
                            "size": int(x.get("size") or 0),
                        })
                return out
        except Exception:
            pass
    if raw_url:
        return [{
            "name": str(doc.get("file_name") or "Tệp đính kèm"),
            "url": raw_url,
            "size": int(doc.get("file_size") or 0),
        }]
    return []


def serialize_doc_files(files: list) -> tuple:
    clean = []
    for x in (files or []):
        if isinstance(x, dict) and x.get("url"):
            clean.append({
                "name": str(x.get("name") or "Tệp đính kèm").strip(),
                "url": str(x.get("url")).strip(),
                "size": int(x.get("size") or 0),
            })
    if not clean:
        return "", "", 0, []
    if len(clean) == 1:
        return clean[0]["name"], clean[0]["url"], clean[0]["size"], clean
    total_size = sum(f["size"] for f in clean)
    label = f"{clean[0]['name']} (+{len(clean) - 1} tệp)"
    return label, json.dumps(clean, ensure_ascii=False), total_size, clean


def build_doc_viewer_html(doc: dict, active_idx: int = 0) -> str:
    title = html.escape(doc["title"] or "Xem tài liệu")
    summary = html.escape(doc["summary"] or "")
    content = html.escape(doc["content"] or "")
    files = parse_doc_files(doc)
    idx = max(0, min(active_idx, len(files) - 1)) if files else 0
    active_file = files[idx] if files else None
    file_name = active_file["name"] if active_file else ""
    file_url = active_file["url"] if active_file else ""
    has_tabs = len(files) > 1

    viewer_body = ""
    if file_url:
        dl_href = f"{file_url}?download=1&name={urllib.parse.quote(file_name or 'tailieu')}"
        ext = Path(file_name).suffix.lower()
        if ext == ".pdf":
            viewer_body = f'<iframe class="pdf-frame" src="{html.escape(file_url)}"></iframe>'
        elif ext in {".jpg", ".jpeg", ".png", ".webp", ".gif"}:
            viewer_body = f'<div class="img-wrap"><img src="{html.escape(file_url)}" alt="{html.escape(file_name)}" /></div>'
        else:
            viewer_body = f"""
            <div class="sheet">
              <div class="file-banner">
                <div><strong>Tệp đính kèm:</strong> {html.escape(file_name)}</div>
                <a class="btn-dl" href="{html.escape(dl_href)}">⬇ Tải tệp về máy</a>
              </div>
              {f'<p class="summary"><strong>Tóm tắt:</strong> {summary}</p>' if summary else ''}
              <pre class="doc-text">{content or 'Nhấn nút "Tải tệp về máy" ở trên để mở tệp đính kèm trên máy tính.'}</pre>
            </div>
            """
    else:
        viewer_body = f"""
        <div class="sheet">
          <h2 style="margin:0 0 12px; color:#0b2c54;">{title}</h2>
          {f'<p class="summary"><strong>Tóm tắt:</strong> {summary}</p>' if summary else ''}
          <pre class="doc-text">{content or '(Chưa có nội dung văn bản chi tiết.)'}</pre>
        </div>
        """

    tabs_bar = ""
    if has_tabs:
        tab_links = "".join(
            f'<a class="file-tab {"active" if i == idx else ""}" href="/doc-viewer/{doc["id"]}?file={i}" title="{html.escape(f["name"])}">{i + 1}. {html.escape(f["name"])}</a>'
            for i, f in enumerate(files)
        )
        tabs_bar = f'<nav class="file-tabs">{tab_links}</nav>'

    vh_offset = "42px" if has_tabs else "0px"

    return f"""<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{title} – Xem tài liệu</title>
  <link rel="icon" type="image/png" href="/logo-ttt.png" />
  <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    * {{ box-sizing: border-box; }}
    html, body {{ margin: 0; padding: 0; width: 100%; height: 100%; font-family: "Be Vietnam Pro", sans-serif; background: #0f172a; color: #0f172a; }}
    body.text-only {{ background: #f1f5f9; }}
    .file-tabs {{ position: sticky; top: 0; z-index: 20; height: 42px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; padding: 0 12px; display: flex; align-items: center; gap: 6px; overflow-x: auto; }}
    .file-tab {{ flex-shrink: 0; max-width: 280px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 5px 12px; border-radius: 7px; font-size: 0.8rem; font-weight: 600; color: #334155; text-decoration: none; }}
    .file-tab:hover {{ background: #e2e8f0; }}
    .file-tab.active {{ background: #0b2c54; color: #fff; }}
    .btn-dl {{ background: #2563eb; color: #fff; text-decoration: none; padding: 9px 16px; border-radius: 8px; font-size: 0.85rem; font-weight: 600; display: inline-flex; align-items: center; gap: 6px; }}
    .btn-dl:hover {{ background: #1d4ed8; }}
    .pdf-frame {{ display: block; width: 100%; height: calc(100vh - {vh_offset}); border: none; background: #1e293b; }}
    .img-wrap {{ width: 100%; min-height: calc(100vh - {vh_offset}); display: grid; place-items: center; padding: 20px; background: #0f172a; }}
    .img-wrap img {{ max-width: 100%; max-height: calc(100vh - {'82px' if has_tabs else '40px'}); border-radius: 8px; }}
    .sheet {{ max-width: 860px; width: calc(100% - 32px); margin: 28px auto; background: #fff; border-radius: 12px; padding: 28px 32px; box-shadow: 0 8px 28px rgba(15,23,42,0.08); }}
    .file-banner {{ display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding: 14px 16px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 10px; margin-bottom: 18px; font-size: 0.9rem; }}
    .summary {{ background: #f8fafc; border-left: 3px solid #2563eb; padding: 12px 14px; border-radius: 6px; font-size: 0.92rem; color: #334155; }}
    .doc-text {{ white-space: pre-wrap; font-family: inherit; font-size: 0.96rem; line-height: 1.8; color: #0f172a; margin: 16px 0 0; }}
  </style>
</head>
<body class="{'text-only' if not file_url else ''}">
  {tabs_bar}
  {viewer_body}
</body>
</html>"""


class AppHandler(BaseHTTPRequestHandler):
    server_version = "ThuvienHLS/5.0"

    def log_message(self, format, *args):
        sys.stdout.write("[%s] %s\n" % (self.log_date_time_string(), format % args))

    def send_json(self, data, status=200, extra_headers=None):
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(payload)

    def send_html(self, html_str: str, status=200):
        payload = html_str.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def send_file(self, path: Path, as_attachment: bool = False, download_name: str | None = None):
        if not path.exists() or not path.is_file():
            self.send_error(404, "File not found")
            return
        ctype, _ = mimetypes.guess_type(str(path))
        if not ctype:
            ctype = "application/octet-stream"
        if path.suffix.lower() == ".css":
            ctype = "text/css; charset=utf-8"
        elif path.suffix.lower() == ".js":
            ctype = "application/javascript; charset=utf-8"
        elif path.suffix.lower() == ".html":
            ctype = "text/html; charset=utf-8"
        elif path.suffix.lower() == ".svg":
            ctype = "image/svg+xml"

        size = path.stat().st_size
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(size))
        fname = download_name or path.name
        quoted = urllib.parse.quote(fname)
        if as_attachment:
            self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{quoted}")
        else:
            self.send_header("Content-Disposition", f"inline; filename*=UTF-8''{quoted}")
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        self.end_headers()
        with open(path, "rb") as f:
            shutil.copyfileobj(f, self.wfile)

    def get_token(self) -> str | None:
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            return auth[7:].strip()
        cookie_header = self.headers.get("Cookie", "")
        if cookie_header:
            c = cookies.SimpleCookie()
            try:
                c.load(cookie_header)
                if "hls_token" in c:
                    return c["hls_token"].value
            except Exception:
                pass
        return None

    def get_current_user(self):
        token = self.get_token()
        if not token:
            return None
        conn = get_db()
        row = conn.execute(
            """
            SELECT u.id, u.username, u.full_name, u.role, u.title, u.email, u.member_id, u.active,
                   m.avatar_url, m.subject, m.qualification, m.bio, m.position
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            LEFT JOIN members m ON m.id = u.member_id
            WHERE s.token = ? AND u.active = 1
            """,
            (token,),
        ).fetchone()
        if not row:
            conn.close()
            return None
        u = dict(row)
        if u.get("member_id"):
            jy_map = get_join_years_map(conn)
            u["join_year"] = jy_map.get(str(u["member_id"]), "")
        conn.close()
        return u

    def read_json_body(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    # -------------------- GET --------------------
    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        query = urllib.parse.parse_qs(parsed.query)

        m_viewer = re.match(r"^/doc-viewer/(\d+)$", path)
        if m_viewer:
            user = self.get_current_user()
            if not user:
                self.send_html(
                    "<html><body style='font-family:sans-serif;padding:40px;text-align:center;'>"
                    "<h3>Vui lòng đăng nhập để xem tài liệu này.</h3>"
                    "<a href='/'>Quay về trang chủ</a></body></html>",
                    status=401,
                )
                return
            did = int(m_viewer.group(1))
            conn = get_db()
            row = conn.execute("SELECT * FROM documents WHERE id = ?", (did,)).fetchone()
            conn.close()
            if not row:
                self.send_error(404, "Không tìm thấy tài liệu")
                return
            try:
                file_idx = int((query.get("file") or ["0"])[0])
            except Exception:
                file_idx = 0
            self.send_html(build_doc_viewer_html(dict(row), file_idx))
            return

        if path.startswith("/activity-media/"):
            rel = urllib.parse.unquote(path[len("/activity-media/"):])
            target = (ACTIVITY_DIR / rel).resolve()
            if not str(target).startswith(str(ACTIVITY_DIR.resolve())):
                self.send_error(403)
                return
            self.send_file(target)
            return

        if path.startswith("/uploads/photos/"):
            rel = urllib.parse.unquote(path[len("/uploads/photos/"):])
            target = (UPLOAD_PHOTOS_DIR / os.path.basename(rel)).resolve()
            if not str(target).startswith(str(UPLOAD_PHOTOS_DIR.resolve())):
                self.send_error(403)
                return
            self.send_file(target)
            return

        if path.startswith("/uploads/avatars/"):
            rel = urllib.parse.unquote(path[len("/uploads/avatars/"):])
            target = (UPLOAD_AVATARS_DIR / os.path.basename(rel)).resolve()
            if not str(target).startswith(str(UPLOAD_AVATARS_DIR.resolve())):
                self.send_error(403)
                return
            self.send_file(target)
            return

        if path.startswith("/uploads/docs/"):
            user = self.get_current_user()
            if not user:
                self.send_json({"error": "Vui lòng đăng nhập để xem tài liệu."}, status=401)
                return
            rel = urllib.parse.unquote(path[len("/uploads/docs/"):])
            target = (UPLOAD_DOCS_DIR / os.path.basename(rel)).resolve()
            if not str(target).startswith(str(UPLOAD_DOCS_DIR.resolve())):
                self.send_error(403)
                return
            dl = query.get("download", ["0"])[0] == "1"
            dname = query.get("name", [None])[0]
            self.send_file(target, as_attachment=dl, download_name=dname)
            return

        if path == "/api/public/overview":
            cur_sy, cur_sem, avail_years = get_realtime_school_year_info()
            conn = get_db()
            settings = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM settings").fetchall()}
            settings["school_year"] = cur_sy
            activities = [
                dict(r)
                for r in conn.execute("SELECT * FROM activities ORDER BY sort_order ASC, id ASC").fetchall()
            ]
            doc_folders = [
                dict(r)
                for r in conn.execute("SELECT * FROM doc_folders ORDER BY sort_order ASC, id ASC").fetchall()
            ]
            jy_map = get_join_years_map(conn)
            members = []
            for r in conn.execute("SELECT * FROM members ORDER BY role_rank ASC, id ASC").fetchall():
                md = dict(r)
                md["join_year"] = jy_map.get(str(md["id"]), "")
                members.append(md)
            photos = [
                dict(r)
                for r in conn.execute("SELECT * FROM photos ORDER BY school_year DESC, event_date DESC, id ASC").fetchall()
            ]
            conn.close()
            self.send_json({
                "settings": settings,
                "activities": activities,
                "doc_folders": doc_folders,
                "members": members,
                "photos": photos,
                "categories": [a["name"] for a in activities],
                "realtime": {
                    "current_school_year": cur_sy,
                    "current_semester": cur_sem,
                    "available_school_years": avail_years,
                },
            })
            return

        if path == "/api/auth/me":
            user = self.get_current_user()
            self.send_json({"user": user})
            return

        if path == "/api/documents":
            user = self.get_current_user()
            if not user:
                self.send_json({"error": "Vui lòng đăng nhập để xem kho học liệu."}, status=401)
                return
            conn = get_db()
            docs = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT id, code, title, category, school_year, semester, doc_date,
                           summary, content, file_name, file_url, file_size,
                           uploaded_by, uploaded_by_name, created_at
                    FROM documents
                    ORDER BY school_year DESC, doc_date DESC, id DESC
                    """
                ).fetchall()
            ]
            conn.close()
            for d in docs:
                d["files"] = parse_doc_files(d)
            self.send_json({"documents": docs})
            return

        if path == "/api/admin/storage-stats":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền xem thống kê dung lượng."}, status=403)
                return

            def dir_stats(d: Path):
                if not d.exists():
                    return {"count": 0, "bytes": 0}
                fs = [p for p in d.rglob("*") if p.is_file()]
                return {"count": len(fs), "bytes": sum(p.stat().st_size for p in fs)}

            av_st = dir_stats(UPLOAD_AVATARS_DIR)
            ph_st = dir_stats(UPLOAD_PHOTOS_DIR)
            doc_st = dir_stats(UPLOAD_DOCS_DIR)
            static_st = dir_stats(ACTIVITY_DIR)
            db_bytes = DB_PATH.stat().st_size if DB_PATH.exists() else 0

            conn = get_db()
            counts = {
                "members": conn.execute("SELECT COUNT(*) FROM members").fetchone()[0],
                "users": conn.execute("SELECT COUNT(*) FROM users").fetchone()[0],
                "photos": conn.execute("SELECT COUNT(*) FROM photos").fetchone()[0],
                "documents": conn.execute("SELECT COUNT(*) FROM documents").fetchone()[0],
                "logs": conn.execute("SELECT COUNT(*) FROM audit_logs").fetchone()[0],
            }
            conn.close()

            self.send_json({
                "mode": "local",
                "storage_limit_bytes": 1024 * 1024 * 1024,
                "db_limit_bytes": 500 * 1024 * 1024,
                "buckets": {
                    "avatars": av_st,
                    "photos": ph_st,
                    "docs": doc_st,
                },
                "total_storage_bytes": av_st["bytes"] + ph_st["bytes"] + doc_st["bytes"],
                "static_media": static_st,
                "db_bytes": db_bytes,
                "counts": counts,
            })
            return

        if path == "/api/admin/users":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Quản trị viên (Admin) mới có quyền truy cập."}, status=403)
                return
            conn = get_db()
            users = [
                dict(r)
                for r in conn.execute(
                    "SELECT id, username, full_name, role, title, email, member_id, active, created_at FROM users ORDER BY CASE role WHEN 'admin' THEN 1 WHEN 'guest' THEN 2 ELSE 3 END, id ASC"
                ).fetchall()
            ]
            logs = [
                dict(r)
                for r in conn.execute("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 30").fetchall()
            ]
            conn.close()
            self.send_json({"users": users, "logs": logs})
            return

        if path == "/" or path == "":
            self.send_file(PUBLIC_DIR / "index.html")
            return

        static_target = (PUBLIC_DIR / path.lstrip("/")).resolve()
        if str(static_target).startswith(str(PUBLIC_DIR.resolve())) and static_target.is_file():
            self.send_file(static_target)
            return

        self.send_error(404, "Not found")

    # -------------------- POST --------------------
    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/auth/login":
            try:
                data = self.read_json_body()
            except Exception:
                self.send_json({"error": "Dữ liệu không hợp lệ."}, status=400)
                return
            username = (data.get("username") or "").strip().lower()
            password = data.get("password") or ""

            conn = get_db()
            row = conn.execute("SELECT * FROM users WHERE lower(username) = ?", (username,)).fetchone()
            if not row or not row["active"] or not verify_password(password, row["password_hash"]):
                conn.close()
                self.send_json({"error": "Tên đăng nhập hoặc mật khẩu không chính xác."}, status=401)
                return

            token = secrets.token_urlsafe(32)
            conn.execute(
                "INSERT INTO sessions(token, user_id, created_at) VALUES (?, ?, ?)",
                (token, row["id"], now_iso()),
            )
            full_user = dict(
                conn.execute(
                    """
                    SELECT u.id, u.username, u.full_name, u.role, u.title, u.email, u.member_id,
                           m.avatar_url, m.subject, m.qualification, m.bio, m.position
                    FROM users u LEFT JOIN members m ON m.id = u.member_id
                    WHERE u.id = ?
                    """,
                    (row["id"],),
                ).fetchone()
            )
            log_action(conn, full_user, "Đăng nhập hệ thống", f"Vai trò: {row['role']}")
            conn.commit()
            conn.close()

            self.send_json(
                {"token": token, "user": full_user},
                extra_headers={"Set-Cookie": f"hls_token={token}; Path=/; HttpOnly; SameSite=Lax"},
            )
            return

        if path == "/api/auth/logout":
            token = self.get_token()
            if token:
                conn = get_db()
                conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                conn.commit()
                conn.close()
            self.send_json(
                {"ok": True},
                extra_headers={"Set-Cookie": "hls_token=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax"},
            )
            return

        # Self-service Profile Update (GV / Admin can edit personal info & portrait; CANNOT change username!)
        if path == "/api/profile":
            user = self.get_current_user()
            if not user:
                self.send_json({"error": "Vui lòng đăng nhập."}, status=401)
                return
            ct = self.headers.get("Content-Type", "")
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length)
            if "multipart/form-data" in ct:
                fields, files = parse_multipart(ct, body)
            else:
                fields = json.loads(body.decode("utf-8")) if body else {}
                files = {}

            full_name = (fields.get("full_name") or user["full_name"]).strip()
            email = (fields.get("email") if "email" in fields else (user.get("email") or "")).strip()
            subject = (fields.get("subject") if "subject" in fields else (user.get("subject") or "")).strip()
            qualification = (fields.get("qualification") if "qualification" in fields else (user.get("qualification") or "")).strip()
            bio = (fields.get("bio") if "bio" in fields else (user.get("bio") or "")).strip()

            conn = get_db()
            # Strictly never modify username here!
            conn.execute(
                "UPDATE users SET full_name = ?, email = ? WHERE id = ?",
                (full_name, email, user["id"]),
            )
            if user.get("member_id"):
                existing_m = conn.execute("SELECT * FROM members WHERE id = ?", (user["member_id"],)).fetchone()
                if existing_m:
                    avatar_url = existing_m["avatar_url"] or ""
                    clear_avatar = str(fields.get("clear_avatar") or "").strip().lower() in ("1", "true", "yes")
                    avatar_file = first_file(files, "avatar")
                    if clear_avatar and not avatar_file:
                        safe_unlink_old_avatar(conn, avatar_url, exclude_member_id=user["member_id"])
                        avatar_url = ""
                    elif avatar_file:
                        ext = Path(avatar_file["filename"]).suffix.lower()
                        if ext not in ALLOWED_PHOTO_EXT:
                            conn.close()
                            self.send_json({"error": "Ảnh đại diện chỉ hỗ trợ JPG, PNG, WEBP, GIF."}, status=400)
                            return
                        opt_bytes, opt_name = optimize_uploaded_image(avatar_file["data"], avatar_file["filename"], kind="avatar")
                        safe_name = sanitize_filename(opt_name)
                        with open(UPLOAD_AVATARS_DIR / safe_name, "wb") as f:
                            f.write(opt_bytes)
                        safe_unlink_old_avatar(conn, avatar_url, exclude_member_id=user["member_id"])
                        avatar_url = f"/uploads/avatars/{urllib.parse.quote(safe_name)}"

                    conn.execute(
                        """
                        UPDATE members
                        SET full_name = ?, subject = ?, qualification = ?, bio = ?, email = ?, avatar_url = ?
                        WHERE id = ?
                        """,
                        (
                            full_name,
                            subject or existing_m["subject"],
                            qualification,
                            bio,
                            email,
                            avatar_url,
                            user["member_id"],
                        ),
                    )
                    if "join_year" in fields:
                        set_member_join_year(conn, user["member_id"], fields.get("join_year"))
            log_action(conn, user, "Cập nhật hồ sơ cá nhân", full_name)
            conn.commit()
            updated_user = dict(
                conn.execute(
                    """
                    SELECT u.id, u.username, u.full_name, u.role, u.title, u.email, u.member_id,
                           m.avatar_url, m.subject, m.qualification, m.bio, m.position
                    FROM users u LEFT JOIN members m ON m.id = u.member_id
                    WHERE u.id = ?
                    """,
                    (user["id"],),
                ).fetchone()
            )
            if updated_user.get("member_id"):
                updated_user["join_year"] = get_join_years_map(conn).get(str(updated_user["member_id"]), "")
            conn.close()
            self.send_json({"user": updated_user})
            return

        # Self-service Change Password
        if path == "/api/profile/password":
            user = self.get_current_user()
            if not user:
                self.send_json({"error": "Vui lòng đăng nhập."}, status=401)
                return
            data = self.read_json_body()
            cur_pwd = data.get("current_password") or ""
            new_pwd = data.get("new_password") or ""
            if len(new_pwd) < 4:
                self.send_json({"error": "Mật khẩu mới phải có ít nhất 4 ký tự."}, status=400)
                return
            conn = get_db()
            row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user["id"],)).fetchone()
            if not row or not verify_password(cur_pwd, row["password_hash"]):
                conn.close()
                self.send_json({"error": "Mật khẩu hiện tại không chính xác."}, status=400)
                return
            conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(new_pwd), user["id"]))
            log_action(conn, user, "Đổi mật khẩu cá nhân", user["username"])
            conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        # Admin: Reorder document folders
        if path == "/api/doc-folders/reorder":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền sắp xếp thứ tự thư mục."}, status=403)
                return
            data = self.read_json_body()
            ids = [int(x) for x in (data.get("ids") or []) if str(x).isdigit()]
            conn = get_db()
            for idx, fid in enumerate(ids, start=1):
                conn.execute("UPDATE doc_folders SET sort_order = ? WHERE id = ?", (idx, fid))
            conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        # Admin: Create document folder
        if path == "/api/doc-folders":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền tạo thư mục tài liệu."}, status=403)
                return
            data = self.read_json_body()
            name = (data.get("name") or "").strip()
            if not name:
                self.send_json({"error": "Vui lòng nhập tên thư mục."}, status=400)
                return
            conn = get_db()
            max_order = conn.execute("SELECT COALESCE(MAX(sort_order), 0) FROM doc_folders").fetchone()[0]
            try:
                cur = conn.execute(
                    "INSERT INTO doc_folders(name, sort_order, created_at) VALUES (?, ?, ?)",
                    (name, max_order + 1, now_iso()),
                )
                fid = cur.lastrowid
                log_action(conn, user, "Tạo thư mục tài liệu", name)
                conn.commit()
                folder = dict(conn.execute("SELECT * FROM doc_folders WHERE id = ?", (fid,)).fetchone())
            except sqlite3.IntegrityError:
                conn.close()
                self.send_json({"error": f"Thư mục '{name}' đã tồn tại."}, status=409)
                return
            conn.close()
            self.send_json({"folder": folder}, status=201)
            return

        # Admin: Rename document folder (cascades category on documents!)
        m_upd_folder = re.match(r"^/api/doc-folders/(\d+)$", path)
        if m_upd_folder:
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền đổi tên thư mục."}, status=403)
                return
            fid = int(m_upd_folder.group(1))
            data = self.read_json_body()
            new_name = (data.get("name") or "").strip()
            if not new_name:
                self.send_json({"error": "Tên thư mục không được để trống."}, status=400)
                return
            conn = get_db()
            existing = conn.execute("SELECT * FROM doc_folders WHERE id = ?", (fid,)).fetchone()
            if not existing:
                conn.close()
                self.send_json({"error": "Không tìm thấy thư mục."}, status=404)
                return
            try:
                conn.execute("UPDATE doc_folders SET name = ? WHERE id = ?", (new_name, fid))
                if new_name != existing["name"]:
                    conn.execute("UPDATE documents SET category = ? WHERE category = ?", (new_name, existing["name"]))
                log_action(conn, user, "Đổi tên thư mục tài liệu", f"{existing['name']} -> {new_name}")
                conn.commit()
                folder = dict(conn.execute("SELECT * FROM doc_folders WHERE id = ?", (fid,)).fetchone())
            except sqlite3.IntegrityError:
                conn.close()
                self.send_json({"error": f"Thư mục '{new_name}' đã tồn tại."}, status=409)
                return
            conn.close()
            self.send_json({"folder": folder})
            return

        # Admin: Reorder Activity Categories
        if path == "/api/activities/reorder":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền sắp xếp thứ tự hoạt động."}, status=403)
                return
            data = self.read_json_body()
            ids = [int(x) for x in (data.get("ids") or []) if str(x).isdigit()]
            conn = get_db()
            for idx, aid in enumerate(ids, start=1):
                conn.execute("UPDATE activities SET sort_order = ? WHERE id = ?", (idx, aid))
            conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        # Admin: Create new Activity Category
        if path == "/api/activities":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền tạo hoạt động mới."}, status=403)
                return
            data = self.read_json_body()
            name = (data.get("name") or "").strip()
            layout_type = data.get("layout_type") or "zigzag"
            description = (data.get("description") or "").strip()
            if not name or layout_type not in ("zigzag", "lesson_group"):
                self.send_json({"error": "Vui lòng nhập tên hoạt động hợp lệ."}, status=400)
                return
            conn = get_db()
            max_order = conn.execute("SELECT COALESCE(MAX(sort_order), 0) FROM activities").fetchone()[0]
            try:
                cur = conn.execute(
                    "INSERT INTO activities(name, layout_type, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?)",
                    (name, layout_type, description, max_order + 1, now_iso()),
                )
                aid = cur.lastrowid
                log_action(conn, user, "Tạo hoạt động mới", f"{name} ({layout_type})")
                conn.commit()
                act = dict(conn.execute("SELECT * FROM activities WHERE id = ?", (aid,)).fetchone())
            except sqlite3.IntegrityError:
                conn.close()
                self.send_json({"error": f"Hoạt động '{name}' đã tồn tại."}, status=409)
                return
            conn.close()
            self.send_json({"activity": act}, status=201)
            return

        # Admin: Rename / Edit Activity Category (cascades category name on photos!)
        m_upd_act = re.match(r"^/api/activities/(\d+)$", path)
        if m_upd_act:
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền chỉnh sửa hoạt động."}, status=403)
                return
            aid = int(m_upd_act.group(1))
            data = self.read_json_body()
            conn = get_db()
            existing = conn.execute("SELECT * FROM activities WHERE id = ?", (aid,)).fetchone()
            if not existing:
                conn.close()
                self.send_json({"error": "Không tìm thấy hoạt động."}, status=404)
                return
            new_name = (data.get("name") or existing["name"]).strip()
            layout_type = data.get("layout_type") or existing["layout_type"]
            description = (data.get("description") if "description" in data else existing["description"]).strip()
            if not new_name or layout_type not in ("zigzag", "lesson_group"):
                conn.close()
                self.send_json({"error": "Thông tin hoạt động không hợp lệ."}, status=400)
                return
            try:
                conn.execute(
                    "UPDATE activities SET name = ?, layout_type = ?, description = ? WHERE id = ?",
                    (new_name, layout_type, description, aid),
                )
                if new_name != existing["name"]:
                    conn.execute("UPDATE photos SET category = ? WHERE category = ?", (new_name, existing["name"]))
                log_action(conn, user, "Chỉnh sửa hoạt động", f"{existing['name']} -> {new_name}")
                conn.commit()
                act = dict(conn.execute("SELECT * FROM activities WHERE id = ?", (aid,)).fetchone())
            except sqlite3.IntegrityError:
                conn.close()
                self.send_json({"error": f"Tên hoạt động '{new_name}' đã tồn tại."}, status=409)
                return
            conn.close()
            self.send_json({"activity": act})
            return

        # Batch save photo edits inside Unified Activity Editor
        if path == "/api/photos/batch":
            user = self.get_current_user()
            if not user or user["role"] not in ("admin", "teacher"):
                self.send_json({"error": "Bạn không có quyền chỉnh sửa hoạt động."}, status=403)
                return
            data = self.read_json_body()
            updates = data.get("updates") or []
            delete_ids = data.get("delete_ids") or []
            conn = get_db()
            for item in updates:
                pid = item.get("id")
                if not pid:
                    continue
                existing = conn.execute("SELECT * FROM photos WHERE id = ?", (pid,)).fetchone()
                if not existing:
                    continue
                if user["role"] != "admin" and existing["uploaded_by"] != user["id"]:
                    continue
                conn.execute(
                    """
                    UPDATE photos
                    SET title = ?, description = ?, event_date = ?, school_year = ?, teacher_group = ?
                    WHERE id = ?
                    """,
                    (
                        (item.get("title") or existing["title"]).strip(),
                        (item.get("description") if "description" in item else existing["description"]).strip(),
                        (item.get("event_date") or existing["event_date"]).strip(),
                        (item.get("school_year") or existing["school_year"]).strip(),
                        (item.get("teacher_group") if "teacher_group" in item else (existing["teacher_group"] or "")).strip(),
                        pid,
                    ),
                )
            for pid in delete_ids:
                existing = conn.execute("SELECT * FROM photos WHERE id = ?", (pid,)).fetchone()
                if not existing:
                    continue
                if user["role"] != "admin" and existing["uploaded_by"] != user["id"]:
                    continue
                if existing["image_url"].startswith("/uploads/photos/"):
                    fpath = UPLOAD_PHOTOS_DIR / os.path.basename(urllib.parse.unquote(existing["image_url"][len("/uploads/photos/"):]))
                    if fpath.exists():
                        try:
                            fpath.unlink()
                        except Exception:
                            pass
                conn.execute("DELETE FROM photos WHERE id = ?", (pid,))
            log_action(conn, user, "Cập nhật nội dung hoạt động", f"Sửa {len(updates)} ảnh, xóa {len(delete_ids)} ảnh")
            conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        # Upload one or multiple activity photos
        if path == "/api/photos":
            user = self.get_current_user()
            if not user or user["role"] not in ("admin", "teacher"):
                self.send_json({"error": "Chỉ Giáo viên trong tổ hoặc Admin mới có quyền tải ảnh lên."}, status=403)
                return

            ct = self.headers.get("Content-Type", "")
            length = int(self.headers.get("Content-Length", "0"))
            if length > 50 * 1024 * 1024:
                self.send_json({"error": "Tổng dung lượng ảnh tải lên vượt quá 50MB."}, status=400)
                return
            body = self.rfile.read(length)
            fields, files = parse_multipart(ct, body)

            photo_files = [f for f in (files.get("file") or []) if f.get("filename")]
            if not photo_files:
                self.send_json({"error": "Vui lòng chọn ít nhất một tệp hình ảnh."}, status=400)
                return

            cur_sy, _, _ = get_realtime_school_year_info()
            base_title = (fields.get("title") or "").strip()
            category = (fields.get("category") or "20/11").strip()
            school_year = (fields.get("school_year") or cur_sy).strip()
            teacher_group = (fields.get("teacher_group") or "").strip()
            description = (fields.get("description") or "").strip()
            event_date = (fields.get("event_date") or datetime.now().strftime("%Y-%m-%d")).strip()

            conn = get_db()
            created_photos = []
            for idx, pf in enumerate(photo_files, start=1):
                ext = Path(pf["filename"]).suffix.lower()
                if ext not in ALLOWED_PHOTO_EXT:
                    conn.close()
                    self.send_json({"error": f"Định dạng ảnh {ext} không hỗ trợ."}, status=400)
                    return
                opt_bytes, opt_name = optimize_uploaded_image(pf["data"], pf["filename"], kind="photo")
                safe_name = sanitize_filename(opt_name)
                with open(UPLOAD_PHOTOS_DIR / safe_name, "wb") as f:
                    f.write(opt_bytes)
                image_url = f"/uploads/photos/{urllib.parse.quote(safe_name)}"
                title = base_title if base_title else f"{category} – {Path(pf['filename']).stem}"

                cur = conn.execute(
                    """
                    INSERT INTO photos(title, category, school_year, teacher_group, description, event_date, image_url, is_featured, uploaded_by, uploaded_by_name, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
                    """,
                    (title, category, school_year, teacher_group, description, event_date, image_url, user["id"], user["full_name"], now_iso()),
                )
                created_photos.append(dict(conn.execute("SELECT * FROM photos WHERE id = ?", (cur.lastrowid,)).fetchone()))

            log_action(conn, user, "Tải lên ảnh hoạt động", f"[{category} • {school_year}] {len(created_photos)} ảnh")
            conn.commit()
            conn.close()
            self.send_json({"photos": created_photos, "count": len(created_photos)}, status=201)
            return

        # Upload new document
        if path == "/api/documents":
            user = self.get_current_user()
            if not user or user["role"] not in ("admin", "teacher"):
                self.send_json({"error": "Chỉ Giáo viên trong tổ hoặc Admin mới có quyền đăng tải tài liệu."}, status=403)
                return

            ct = self.headers.get("Content-Type", "")
            length = int(self.headers.get("Content-Length", "0"))
            if length > 30 * 1024 * 1024:
                self.send_json({"error": "Tệp tài liệu vượt quá giới hạn 30MB."}, status=400)
                return
            body = self.rfile.read(length)
            if "multipart/form-data" in ct:
                fields, files = parse_multipart(ct, body)
            else:
                fields = json.loads(body.decode("utf-8"))
                files = {}

            title = (fields.get("title") or "").strip()
            if not title:
                self.send_json({"error": "Vui lòng nhập tiêu đề tài liệu."}, status=400)
                return

            cur_sy, _, _ = get_realtime_school_year_info()
            category = (fields.get("category") or "Biên bản họp tổ").strip()
            school_year = (fields.get("school_year") or cur_sy).strip()
            semester = ""
            doc_date = (fields.get("doc_date") or datetime.now().strftime("%Y-%m-%d")).strip()
            summary = (fields.get("summary") or "").strip()
            content = (fields.get("content") or "").strip()

            uploaded_items = list(files.get("files") or []) + list(files.get("file") or [])
            saved_files = []
            for doc_file in uploaded_items:
                if not doc_file or not doc_file.get("filename"):
                    continue
                ext = Path(doc_file["filename"]).suffix.lower()
                if ext not in ALLOWED_DOC_EXT:
                    self.send_json({"error": f"Định dạng tệp {ext} không được hỗ trợ."}, status=400)
                    return
                safe_name = sanitize_filename(doc_file["filename"])
                with open(UPLOAD_DOCS_DIR / safe_name, "wb") as f:
                    f.write(doc_file["data"])
                saved_files.append({
                    "name": doc_file["filename"],
                    "url": f"/uploads/docs/{urllib.parse.quote(safe_name)}",
                    "size": len(doc_file["data"]),
                })

            file_name, file_url, file_size, clean_files = serialize_doc_files(saved_files)

            code_val = (fields.get("code") or "").strip()
            conn = get_db()
            cur = conn.execute(
                """
                INSERT INTO documents(
                    code, title, category, school_year, semester, doc_date, summary, content,
                    file_name, file_url, file_size, uploaded_by, uploaded_by_name, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    code_val, title, category, school_year, semester, doc_date, summary, content,
                    file_name, file_url, file_size, user["id"], user["full_name"], now_iso()
                ),
            )
            doc_id = cur.lastrowid
            log_action(conn, user, "Đăng tài liệu mới", f"[{category} • {school_year}] {title}")
            conn.commit()
            doc_row = dict(
                conn.execute(
                    """
                    SELECT id, code, title, category, school_year, semester, doc_date,
                           summary, content, file_name, file_url, file_size,
                           uploaded_by, uploaded_by_name, created_at
                    FROM documents WHERE id = ?
                    """,
                    (doc_id,),
                ).fetchone()
            )
            conn.close()
            doc_row["files"] = clean_files
            self.send_json({"document": doc_row}, status=201)
            return

        # Edit existing document (Admin edits ANY; GV edits ONLY their own uploaded doc!)
        m_upd_doc = re.match(r"^/api/documents/(\d+)$", path)
        if m_upd_doc:
            user = self.get_current_user()
            if not user or user["role"] not in ("admin", "teacher"):
                self.send_json({"error": "Chỉ Giáo viên hoặc Admin mới có quyền chỉnh sửa tài liệu."}, status=403)
                return
            did = int(m_upd_doc.group(1))
            ct = self.headers.get("Content-Type", "")
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length)
            if "multipart/form-data" in ct:
                fields, files = parse_multipart(ct, body)
            else:
                fields = json.loads(body.decode("utf-8")) if body else {}
                files = {}

            conn = get_db()
            existing = conn.execute("SELECT * FROM documents WHERE id = ?", (did,)).fetchone()
            if not existing:
                conn.close()
                self.send_json({"error": "Không tìm thấy tài liệu."}, status=404)
                return
            if user["role"] != "admin" and existing["uploaded_by"] != user["id"]:
                conn.close()
                self.send_json({"error": "Giáo viên chỉ được chỉnh sửa tài liệu do mình đăng tải."}, status=403)
                return

            cur_sy, _, _ = get_realtime_school_year_info()
            title = (fields.get("title") or existing["title"]).strip()
            category = (fields.get("category") or existing["category"]).strip()
            school_year = (fields.get("school_year") or existing["school_year"] or cur_sy).strip()
            semester = ""
            doc_date = (fields.get("doc_date") or existing["doc_date"]).strip()
            summary = (fields.get("summary") if "summary" in fields else existing["summary"]).strip()
            content = (fields.get("content") if "content" in fields else existing["content"]).strip()

            old_files = parse_doc_files(dict(existing))
            if "existing_files" in fields:
                try:
                    kept_files = json.loads(fields.get("existing_files") or "[]")
                    if not isinstance(kept_files, list):
                        kept_files = []
                except Exception:
                    kept_files = old_files
            else:
                kept_files = list(old_files)

            uploaded_items = list(files.get("files") or []) + list(files.get("file") or [])
            for doc_file in uploaded_items:
                if not doc_file or not doc_file.get("filename"):
                    continue
                ext = Path(doc_file["filename"]).suffix.lower()
                if ext not in ALLOWED_DOC_EXT:
                    conn.close()
                    self.send_json({"error": f"Định dạng tệp {ext} không được hỗ trợ."}, status=400)
                    return
                safe_name = sanitize_filename(doc_file["filename"])
                with open(UPLOAD_DOCS_DIR / safe_name, "wb") as f:
                    f.write(doc_file["data"])
                kept_files.append({
                    "name": doc_file["filename"],
                    "url": f"/uploads/docs/{urllib.parse.quote(safe_name)}",
                    "size": len(doc_file["data"]),
                })

            file_name, file_url, file_size, clean_files = serialize_doc_files(kept_files)
            keep_urls = {f["url"] for f in clean_files}
            for of in old_files:
                if of["url"] not in keep_urls and of["url"].startswith("/uploads/docs/"):
                    old = UPLOAD_DOCS_DIR / os.path.basename(urllib.parse.unquote(of["url"][len("/uploads/docs/"):]))
                    if old.exists():
                        try:
                            old.unlink()
                        except Exception:
                            pass

            code_val = (fields.get("code") if "code" in fields else (existing["code"] or "")).strip()
            conn.execute(
                """
                UPDATE documents
                SET code = ?, title = ?, category = ?, school_year = ?, semester = ?, doc_date = ?,
                    summary = ?, content = ?, file_name = ?, file_url = ?, file_size = ?
                WHERE id = ?
                """,
                (code_val, title, category, school_year, semester, doc_date, summary, content, file_name, file_url, file_size, did),
            )
            log_action(conn, user, "Chỉnh sửa tài liệu", f"[{category} • {school_year}] {title}")
            conn.commit()
            doc_row = dict(
                conn.execute(
                    """
                    SELECT id, code, title, category, school_year, semester, doc_date,
                           summary, content, file_name, file_url, file_size,
                           uploaded_by, uploaded_by_name, created_at
                    FROM documents WHERE id = ?
                    """,
                    (did,),
                ).fetchone()
            )
            conn.close()
            doc_row["files"] = clean_files
            self.send_json({"document": doc_row})
            return

        # Add member + auto-create matching GV account (pwd: 12345)
        if path == "/api/members":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền thêm thành viên tổ."}, status=403)
                return

            ct = self.headers.get("Content-Type", "")
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length)
            if "multipart/form-data" in ct:
                fields, files = parse_multipart(ct, body)
            else:
                fields = json.loads(body.decode("utf-8")) if body else {}
                files = {}

            full_name = (fields.get("full_name") or "").strip()
            position = (fields.get("position") or "Tổ viên").strip()
            subject = (fields.get("subject") or "Toán học").strip()
            qualification = (fields.get("qualification") or "").strip()
            bio = (fields.get("bio") or "").strip()
            email = (fields.get("email") or "").strip()
            if not full_name:
                self.send_json({"error": "Vui lòng nhập họ và tên giáo viên."}, status=400)
                return

            avatar_url = ""
            avatar_file = first_file(files, "avatar")
            if avatar_file:
                ext = Path(avatar_file["filename"]).suffix.lower()
                if ext not in ALLOWED_PHOTO_EXT:
                    self.send_json({"error": "Ảnh giáo viên chỉ hỗ trợ JPG, PNG, WEBP, GIF."}, status=400)
                    return
                opt_bytes, opt_name = optimize_uploaded_image(avatar_file["data"], avatar_file["filename"], kind="avatar")
                safe_name = sanitize_filename(opt_name)
                with open(UPLOAD_AVATARS_DIR / safe_name, "wb") as f:
                    f.write(opt_bytes)
                avatar_url = f"/uploads/avatars/{urllib.parse.quote(safe_name)}"

            rank = 1 if "trưởng" in position.lower() else (2 if "phó" in position.lower() else 3)
            colors = ["#0c2d57", "#1d4ed8", "#0284c7", "#0f766e", "#b45309", "#4338ca", "#be123c"]
            color = fields.get("avatar_color") or colors[len(full_name) % len(colors)]

            conn = get_db()
            cur = conn.execute(
                """
                INSERT INTO members(full_name, position, role_rank, subject, qualification, bio, email, avatar_url, avatar_color, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (full_name, position, rank, subject, qualification, bio, email, avatar_url, color, now_iso()),
            )
            mid = cur.lastrowid
            saved_jy = set_member_join_year(conn, mid, fields.get("join_year")) if "join_year" in fields else ""

            existing_usernames = {r["username"].lower() for r in conn.execute("SELECT username FROM users").fetchall()}
            uname = make_teacher_username(full_name, existing_usernames)
            conn.execute(
                """
                INSERT INTO users(username, password_hash, full_name, role, title, email, member_id, active, created_at)
                VALUES (?, ?, ?, 'teacher', ?, ?, ?, 1, ?)
                """,
                (uname, hash_password("12345"), full_name, position, email, mid, now_iso()),
            )
            log_action(conn, user, "Thêm giáo viên & tài khoản", f"{full_name} -> TK: {uname} / 12345")
            conn.commit()
            row = dict(conn.execute("SELECT * FROM members WHERE id = ?", (mid,)).fetchone())
            row["join_year"] = saved_jy
            conn.close()
            self.send_json(
                {"member": row, "created_account": {"username": uname, "password": "12345"}},
                status=201,
            )
            return

        # Update member details
        m_upd_member = re.match(r"^/api/members/(\d+)$", path)
        if m_upd_member:
            user = self.get_current_user()
            mid = int(m_upd_member.group(1))
            if not user or (user["role"] != "admin" and user.get("member_id") != mid):
                self.send_json({"error": "Bạn không có quyền cập nhật thông tin giáo viên này."}, status=403)
                return
            ct = self.headers.get("Content-Type", "")
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length)
            if "multipart/form-data" in ct:
                fields, files = parse_multipart(ct, body)
            else:
                fields = json.loads(body.decode("utf-8")) if body else {}
                files = {}

            conn = get_db()
            existing = conn.execute("SELECT * FROM members WHERE id = ?", (mid,)).fetchone()
            if not existing:
                conn.close()
                self.send_json({"error": "Không tìm thấy giáo viên."}, status=404)
                return

            full_name = (fields.get("full_name") or existing["full_name"]).strip()
            position = (fields.get("position") or existing["position"]).strip()
            subject = (fields.get("subject") or existing["subject"]).strip()
            qualification = (fields.get("qualification") if "qualification" in fields else existing["qualification"]).strip()
            bio = (fields.get("bio") if "bio" in fields else existing["bio"]).strip()
            rank = 1 if "trưởng" in position.lower() else (2 if "phó" in position.lower() else 3)

            avatar_url = existing["avatar_url"] or ""
            clear_avatar = str(fields.get("clear_avatar") or "").strip().lower() in ("1", "true", "yes")
            avatar_file = first_file(files, "avatar")
            if clear_avatar and not avatar_file:
                safe_unlink_old_avatar(conn, avatar_url, exclude_member_id=mid)
                avatar_url = ""
            elif avatar_file:
                ext = Path(avatar_file["filename"]).suffix.lower()
                if ext not in ALLOWED_PHOTO_EXT:
                    conn.close()
                    self.send_json({"error": "Ảnh giáo viên chỉ hỗ trợ JPG, PNG, WEBP, GIF."}, status=400)
                    return
                opt_bytes, opt_name = optimize_uploaded_image(avatar_file["data"], avatar_file["filename"], kind="avatar")
                safe_name = sanitize_filename(opt_name)
                with open(UPLOAD_AVATARS_DIR / safe_name, "wb") as f:
                    f.write(opt_bytes)
                safe_unlink_old_avatar(conn, avatar_url, exclude_member_id=mid)
                avatar_url = f"/uploads/avatars/{urllib.parse.quote(safe_name)}"

            conn.execute(
                """
                UPDATE members
                SET full_name = ?, position = ?, role_rank = ?, subject = ?, qualification = ?, bio = ?, avatar_url = ?
                WHERE id = ?
                """,
                (full_name, position, rank, subject, qualification, bio, avatar_url, mid),
            )
            conn.execute("UPDATE users SET full_name = ?, title = ? WHERE member_id = ?", (full_name, position, mid))
            saved_jy = set_member_join_year(conn, mid, fields.get("join_year")) if "join_year" in fields else get_join_years_map(conn).get(str(mid), "")
            log_action(conn, user, "Cập nhật thông tin GV", full_name)
            conn.commit()
            row = dict(conn.execute("SELECT * FROM members WHERE id = ?", (mid,)).fetchone())
            row["join_year"] = saved_jy
            conn.close()
            self.send_json({"member": row})
            return

        # Admin: create user
        if path == "/api/admin/users":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền tạo tài khoản."}, status=403)
                return
            data = self.read_json_body()
            username = re.sub(r"[^a-z0-9._-]", "", (data.get("username") or "").strip().lower())
            password = data.get("password") or "12345"
            full_name = (data.get("full_name") or "").strip()
            role = data.get("role") or "teacher"
            if not username or len(password) < 4 or not full_name or role not in ("admin", "teacher", "guest"):
                self.send_json({"error": "Thông tin tài khoản chưa hợp lệ (mật khẩu tối thiểu 4 ký tự)."}, status=400)
                return
            conn = get_db()
            try:
                cur = conn.execute(
                    """
                    INSERT INTO users(username, password_hash, full_name, role, title, email, active, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
                    """,
                    (
                        username, hash_password(password), full_name, role,
                        (data.get("title") or "").strip(),
                        (data.get("email") or "").strip(),
                        now_iso(),
                    ),
                )
                uid = cur.lastrowid
                log_action(conn, user, "Tạo tài khoản mới", f"{username} ({role})")
                conn.commit()
                new_u = dict(
                    conn.execute(
                        "SELECT id, username, full_name, role, title, email, member_id, active, created_at FROM users WHERE id = ?",
                        (uid,),
                    ).fetchone()
                )
            except sqlite3.IntegrityError:
                conn.close()
                self.send_json({"error": "Tên đăng nhập đã tồn tại."}, status=409)
                return
            conn.close()
            self.send_json({"user": new_u}, status=201)
            return

        # Admin: edit existing user (including username!)
        m_upd_user = re.match(r"^/api/admin/users/(\d+)$", path)
        if m_upd_user:
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền chỉnh sửa tài khoản."}, status=403)
                return
            uid = int(m_upd_user.group(1))
            data = self.read_json_body()
            conn = get_db()
            existing = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
            if not existing:
                conn.close()
                self.send_json({"error": "Không tìm thấy tài khoản."}, status=404)
                return

            new_username = re.sub(r"[^a-z0-9._-]", "", (data.get("username") or existing["username"]).strip().lower())
            if not new_username:
                conn.close()
                self.send_json({"error": "Tên đăng nhập chỉ gồm chữ thường không dấu và số."}, status=400)
                return
            full_name = (data.get("full_name") or existing["full_name"]).strip()
            title = (data.get("title") if "title" in data else existing["title"]).strip()
            new_password = (data.get("password") or "").strip()

            try:
                if new_password:
                    if len(new_password) < 4:
                        conn.close()
                        self.send_json({"error": "Mật khẩu mới tối thiểu 4 ký tự."}, status=400)
                        return
                    conn.execute(
                        "UPDATE users SET username = ?, full_name = ?, title = ?, password_hash = ? WHERE id = ?",
                        (new_username, full_name, title, hash_password(new_password), uid),
                    )
                else:
                    conn.execute(
                        "UPDATE users SET username = ?, full_name = ?, title = ? WHERE id = ?",
                        (new_username, full_name, title, uid),
                    )
                log_action(conn, user, "Cập nhật tài khoản", f"{existing['username']} -> {new_username}")
                conn.commit()
            except sqlite3.IntegrityError:
                conn.close()
                self.send_json({"error": f"Tên đăng nhập '{new_username}' đã tồn tại."}, status=409)
                return

            updated = dict(
                conn.execute(
                    "SELECT id, username, full_name, role, title, email, member_id, active, created_at FROM users WHERE id = ?",
                    (uid,),
                ).fetchone()
            )
            conn.close()
            self.send_json({"user": updated})
            return

        # Admin: update settings
        if path == "/api/admin/settings":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền cập nhật thông tin tổ."}, status=403)
                return
            data = self.read_json_body()
            allowed_keys = {
                "department_name", "school_name", "slogan", "address", "phone", "email",
                "intro", "about_page_intro", "hero_desc", "about_quote", "about_photo_url",
                "hero_photo_ids", "home_activities_config",
            }
            conn = get_db()
            for k, v in data.items():
                if k in allowed_keys and isinstance(v, str):
                    conn.execute(
                        "INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                        (k, v.strip()),
                    )
            log_action(conn, user, "Cập nhật thông tin tổ", "Cập nhật cấu hình hiển thị / liên hệ")
            conn.commit()
            settings = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM settings").fetchall()}
            cur_sy, _, _ = get_realtime_school_year_info()
            settings["school_year"] = cur_sy
            conn.close()
            self.send_json({"settings": settings})
            return

        self.send_json({"error": "Endpoint không tồn tại."}, status=404)

    # -------------------- DELETE --------------------
    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        user = self.get_current_user()
        if not user:
            self.send_json({"error": "Vui lòng đăng nhập."}, status=401)
            return

        m_folder = re.match(r"^/api/doc-folders/(\d+)$", path)
        if m_folder:
            if user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền xóa thư mục."}, status=403)
                return
            fid = int(m_folder.group(1))
            conn = get_db()
            row = conn.execute("SELECT name FROM doc_folders WHERE id = ?", (fid,)).fetchone()
            if row:
                cnt = conn.execute("SELECT COUNT(*) FROM documents WHERE category = ?", (row["name"],)).fetchone()[0]
                if cnt > 0:
                    conn.close()
                    self.send_json({"error": f"Thư mục '{row['name']}' đang chứa {cnt} tài liệu. Hãy chuyển hoặc xóa tài liệu trước."}, status=400)
                    return
                conn.execute("DELETE FROM doc_folders WHERE id = ?", (fid,))
                log_action(conn, user, "Xóa thư mục tài liệu", row["name"])
                conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        m_act = re.match(r"^/api/activities/(\d+)$", path)
        if m_act:
            if user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền xóa hoạt động."}, status=403)
                return
            aid = int(m_act.group(1))
            conn = get_db()
            row = conn.execute("SELECT name FROM activities WHERE id = ?", (aid,)).fetchone()
            if row:
                conn.execute("DELETE FROM activities WHERE id = ?", (aid,))
                log_action(conn, user, "Xóa danh mục hoạt động", row["name"])
                conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        m_doc = re.match(r"^/api/documents/(\d+)$", path)
        if m_doc:
            did = int(m_doc.group(1))
            conn = get_db()
            row = conn.execute("SELECT * FROM documents WHERE id = ?", (did,)).fetchone()
            if not row:
                conn.close()
                self.send_json({"error": "Không tìm thấy tài liệu."}, status=404)
                return
            if user["role"] != "admin" and row["uploaded_by"] != user["id"]:
                conn.close()
                self.send_json({"error": "Bạn chỉ có quyền xóa tài liệu do mình đăng tải."}, status=403)
                return
            for f in parse_doc_files(dict(row)):
                if f["url"].startswith("/uploads/docs/"):
                    fpath = UPLOAD_DOCS_DIR / os.path.basename(urllib.parse.unquote(f["url"][len("/uploads/docs/"):]))
                    if fpath.exists():
                        try:
                            fpath.unlink()
                        except Exception:
                            pass
            conn.execute("DELETE FROM documents WHERE id = ?", (did,))
            log_action(conn, user, "Xóa tài liệu", row["title"])
            conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        m_member = re.match(r"^/api/members/(\d+)$", path)
        if m_member:
            if user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền xóa thành viên."}, status=403)
                return
            mid = int(m_member.group(1))
            conn = get_db()
            row = conn.execute("SELECT full_name, avatar_url FROM members WHERE id = ?", (mid,)).fetchone()
            if row:
                if row["avatar_url"] and row["avatar_url"].startswith("/uploads/avatars/"):
                    fpath = UPLOAD_AVATARS_DIR / os.path.basename(urllib.parse.unquote(row["avatar_url"][len("/uploads/avatars/"):]))
                    if fpath.exists():
                        try:
                            fpath.unlink()
                        except Exception:
                            pass
                conn.execute("DELETE FROM users WHERE member_id = ?", (mid,))
                conn.execute("DELETE FROM members WHERE id = ?", (mid,))
                log_action(conn, user, "Xóa thành viên tổ", row["full_name"])
                conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        m_user = re.match(r"^/api/admin/users/(\d+)$", path)
        if m_user:
            if user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền xóa tài khoản."}, status=403)
                return
            uid = int(m_user.group(1))
            if uid == user["id"]:
                self.send_json({"error": "Không thể xóa tài khoản đang đăng nhập."}, status=400)
                return
            conn = get_db()
            row = conn.execute("SELECT username FROM users WHERE id = ?", (uid,)).fetchone()
            if row:
                conn.execute("DELETE FROM users WHERE id = ?", (uid,))
                log_action(conn, user, "Xóa tài khoản", row["username"])
                conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        self.send_json({"error": "Endpoint không tồn tại."}, status=404)


def run_server(host="127.0.0.1", port=8000):
    init_db()
    server = ThreadingHTTPServer((host, port), AppHandler)
    print(f"=======================================================")
    print(f"  THU VIEN HOC LIEU SO - TRUONG THPT TON THAT TUNG")
    print(f"  Dang chay tai: http://{host}:{port}")
    print(f"  Nhan Ctrl+C de dung server.")
    print(f"=======================================================")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nDa dung server.")
        server.server_close()


if __name__ == "__main__":
    port_arg = int(os.environ.get("PORT", "8000"))
    if len(sys.argv) > 1 and sys.argv[1].isdigit():
        port_arg = int(sys.argv[1])
    run_server(port=port_arg)
