"""Utilitas keamanan, autentikasi admin, sanitasi URL, dan zona waktu WITA."""

from datetime import datetime, timedelta, timezone
from functools import wraps
import hmac
import hashlib
import re
import secrets
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

from flask import redirect, request, session, url_for

WITA = ZoneInfo("Asia/Makassar")
UTC = ZoneInfo("UTC")
PUBLIC_ID_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"
ALLOWED_AUDIO_HOSTS = ("audio-ssl.itunes.apple.com",)
ALLOWED_AUDIO_SUFFIXES = (".mzstatic.com", ".dzcdn.net", ".deezer.com")

BULAN_ID = (
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
)


def generate_public_id(length: int = 10) -> str:
    """Membuat ID publik acak yang aman untuk URL unik setiap pesan."""
    return "".join(secrets.choice(PUBLIC_ID_ALPHABET) for _ in range(length))


def now_utc_naive() -> datetime:
    """Mengembalikan waktu UTC saat ini tanpa tzinfo (sesuai DATETIME MariaDB)."""
    return datetime.now(UTC).replace(tzinfo=None)


def now_wita() -> datetime:
    """Mengembalikan waktu WITA (Asia/Makassar, UTC+8) saat ini."""
    return datetime.now(WITA)


def parse_wita_datetime_local(raw_value: str) -> datetime:
    """Mengubah nilai input datetime-local (zona WITA) menjadi UTC naive datetime."""
    cleaned = (raw_value or "").strip()
    dt_local = datetime.fromisoformat(cleaned)
    if dt_local.tzinfo is None:
        dt_wita = dt_local.replace(tzinfo=WITA)
    else:
        dt_wita = dt_local.astimezone(WITA)
    return dt_wita.astimezone(UTC).replace(tzinfo=None)


def utc_naive_to_wita(dt_utc_naive: datetime) -> datetime:
    """Mengonversi DATETIME UTC naive dari MariaDB ke timezone WITA."""
    return dt_utc_naive.replace(tzinfo=UTC).astimezone(WITA)


def format_wita_display(dt_utc_naive: datetime | None) -> str:
    """Memformat waktu menjadi teks berbahasa Indonesia dengan label WITA."""
    if dt_utc_naive is None:
        return ""
    dt_wita = utc_naive_to_wita(dt_utc_naive)
    bulan = BULAN_ID[dt_wita.month - 1]
    return f"{dt_wita.day:02d} {bulan} {dt_wita.year}, {dt_wita.strftime('%H:%M')} WITA"


def to_wita_iso(dt_utc_naive: datetime | None) -> str:
    """Mengembalikan string ISO 8601 lengkap dengan offset +08:00 (WITA)."""
    if dt_utc_naive is None:
        return ""
    return utc_naive_to_wita(dt_utc_naive).isoformat()


def to_utc_iso(dt_utc_naive: datetime | None) -> str:
    """Mengembalikan string ISO 8601 UTC (berakhiran Z) agar akurat di semua timezone browser."""
    if dt_utc_naive is None:
        return ""
    return dt_utc_naive.replace(tzinfo=UTC).isoformat().replace("+00:00", "Z")


def parse_datetime_local_with_offset(raw_value: str, raw_offset_minutes: str | None = None) -> datetime:
    """Mengubah nilai input datetime-local menggunakan offset timezone browser ke UTC naive.

    `raw_offset_minutes` mengikuti konvensi JavaScript `Date.prototype.getTimezoneOffset()`
    (mis. WIB UTC+7 -> -420, WITA UTC+8 -> -480, WIT UTC+9 -> -540).
    Jika tidak tersedia atau tidak valid, fallback ke zona WITA.
    """
    cleaned = (raw_value or "").strip()
    dt_local = datetime.fromisoformat(cleaned)
    if dt_local.tzinfo is not None:
        return dt_local.astimezone(UTC).replace(tzinfo=None)

    tz_info = WITA
    offset_str = (raw_offset_minutes or "").strip()
    if offset_str:
        try:
            offset_min = int(offset_str)
            # Rentang offset timezone dunia valid: -14 jam (-840) sampai +12 jam (+720)
            if -840 <= offset_min <= 720:
                tz_info = timezone(timedelta(minutes=-offset_min))
        except ValueError:
            pass

    return dt_local.replace(tzinfo=tz_info).astimezone(UTC).replace(tzinfo=None)


def sanitize_http_url(raw_url: str | None) -> str:
    """Memastikan URL hanya memakai skema http/https agar aman dari XSS."""
    if not raw_url:
        return ""
    cleaned = raw_url.strip()
    if len(cleaned) > 500:
        return ""
    parsed = urlparse(cleaned)
    if parsed.scheme in ("http", "https") and parsed.netloc:
        return cleaned
    return ""


def is_allowed_audio_preview_url(raw_url: str | None) -> bool:
    """Memverifikasi URL preview audio hanya berasal dari host resmi Apple/iTunes."""
    safe_url = sanitize_http_url(raw_url)
    if not safe_url:
        return False
    parsed = urlparse(safe_url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not host:
        return False
    if host in ALLOWED_AUDIO_HOSTS:
        return True
    return any(host.endswith(suffix) for suffix in ALLOWED_AUDIO_SUFFIXES)


def verify_admin_password(candidate: str, expected: str) -> bool:
    """Membandingkan password admin secara constant-time."""
    if not expected or not candidate:
        return False
    return hmac.compare_digest(candidate.encode("utf-8"), expected.encode("utf-8"))


def _parse_browser_os(ua: str) -> str:
    """Mengubah User-Agent menjadi ringkasan Browser · OS yang mudah dibaca admin."""
    text = (ua or "").strip()
    if not text:
        return "Tidak diketahui"

    browser = "Browser lain"
    if "Edg/" in text:
        m = re.search(r"Edg/(\d+)", text)
        browser = f"Edge {m.group(1)}" if m else "Edge"
    elif "OPR/" in text or "Opera" in text:
        m = re.search(r"OPR/(\d+)", text)
        browser = f"Opera {m.group(1)}" if m else "Opera"
    elif "Firefox/" in text:
        m = re.search(r"Firefox/(\d+)", text)
        browser = f"Firefox {m.group(1)}" if m else "Firefox"
    elif "SamsungBrowser/" in text:
        m = re.search(r"SamsungBrowser/(\d+)", text)
        browser = f"Samsung {m.group(1)}" if m else "Samsung Browser"
    elif "Chrome/" in text and "CriOS/" not in text:
        m = re.search(r"Chrome/(\d+)", text)
        browser = f"Chrome {m.group(1)}" if m else "Chrome"
    elif "CriOS/" in text:
        m = re.search(r"CriOS/(\d+)", text)
        browser = f"Chrome iOS {m.group(1)}" if m else "Chrome iOS"
    elif "Safari/" in text and "Chrome/" not in text:
        m = re.search(r"Version/(\d+)", text)
        browser = f"Safari {m.group(1)}" if m else "Safari"

    os_name = "OS lain"
    if "Windows NT" in text:
        os_name = "Windows"
    elif "iPhone" in text:
        os_name = "iPhone (iOS)"
    elif "iPad" in text:
        os_name = "iPad (iPadOS)"
    elif "Android" in text:
        os_name = "Android"
    elif "Mac OS X" in text or "Macintosh" in text:
        os_name = "macOS"
    elif "Linux" in text:
        os_name = "Linux"

    return f"{browser} · {os_name}"


def extract_sender_metadata(req) -> dict[str, str]:
    """Mengambil detail browser pengirim untuk keperluan moderasi admin saja."""
    forwarded = (req.headers.get("X-Forwarded-For") or "").strip()
    raw_ip = forwarded.split(",")[0].strip() if forwarded else (req.remote_addr or "").strip()
    ip = raw_ip[:64]

    user_agent = (req.headers.get("User-Agent") or "").strip()[:500]
    browser = _parse_browser_os(user_agent)[:120]

    accept_lang = (req.headers.get("Accept-Language") or "").strip()
    language = accept_lang.split(",")[0].strip()[:80] if accept_lang else ""

    raw_fp = f"{ip}|{user_agent}|{language}".encode("utf-8", errors="ignore")
    fingerprint = hashlib.sha256(raw_fp).hexdigest()[:12].upper()

    return {
        "sender_ip": ip,
        "sender_user_agent": user_agent,
        "sender_browser": browser,
        "sender_language": language,
        "sender_fingerprint": fingerprint,
    }


def admin_required(view_func):
    """Decorator untuk melindungi rute halaman admin."""
    @wraps(view_func)
    def wrapped(*args, **kwargs):
        if not session.get("is_admin"):
            return redirect(url_for("admin.login", next=request.path))
        return view_func(*args, **kwargs)
    return wrapped
