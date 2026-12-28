"""Konfigurasi aplikasi 00.00 Hz (Vercel + Supabase PostgreSQL)."""

import os
from dotenv import load_dotenv

load_dotenv()


def _resolve_database_url() -> str:
    """Membaca connection string PostgreSQL dari variabel lingkungan Vercel/Supabase."""
    for key in (
        "DATABASE_URL",
        "POSTGRES_URL",
        "SUPABASE_DB_URL",
        "POSTGRES_URL_NON_POOLING",
    ):
        value = (os.environ.get(key) or "").strip()
        if value:
            # SQLAlchemy/Heroku kadang memakai skema postgres://; psycopg2 lebih aman dengan postgresql://
            if value.startswith("postgres://"):
                value = "postgresql://" + value[len("postgres://"):]
            return value
    return ""


class Config:
    SECRET_KEY = os.environ.get("SECRET_KEY", "dev-only-ganti-di-env")
    ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "")
    GIPHY_API_KEY = os.environ.get("GIPHY_API_KEY", "").strip()

    DATABASE_URL = _resolve_database_url()

    # Pengaturan keamanan session & CSRF
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"
    WTF_CSRF_TIME_LIMIT = 3600

    # Batas ukuran body HTTP (64 KB) dan konstanta aplikasi
    MAX_CONTENT_LENGTH = 64 * 1024
    MAX_MESSAGE_LENGTH = 1500
    MAX_REPLY_LENGTH = 1500
    MAX_RECIPIENT_LENGTH = 80
    MAX_CATEGORY_LENGTH = 30
    VALID_CATEGORIES = ("rindu", "maaf", "terima kasih", "semangat")
