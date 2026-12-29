"""Lapisan akses database PostgreSQL / Supabase (query berparameter, inisialisasi otomatis, dan data contoh)."""

from datetime import timedelta
import threading
import time
from urllib.parse import parse_qsl, quote, urlencode, urlparse, urlunparse
import psycopg2
from psycopg2.extras import RealDictCursor
from werkzeug.security import check_password_hash, generate_password_hash

from app.config import Config
from app.itunes import build_music_links
from app.security import (
    format_wita_display,
    generate_public_id,
    is_allowed_audio_preview_url,
    now_utc_naive,
    sanitize_http_url,
    to_utc_iso,
    to_wita_iso,
)

CATEGORY_META = {
    "rindu": {"label": "Rindu", "code": "CH-01"},
    "maaf": {"label": "Maaf", "code": "CH-02"},
    "terima kasih": {"label": "Terima Kasih", "code": "CH-03"},
    "semangat": {"label": "Semangat", "code": "CH-04"},
}

# Parameter query yang dikenali libpq / psycopg2; parameter khusus pooler seperti
# `supa`, `pgbouncer`, atau `connection_limit` dibuang agar psycopg2 tidak gagal parse.
_ALLOWED_LIBPQ_PARAMS = {
    "sslmode",
    "connect_timeout",
    "application_name",
    "options",
    "target_session_attrs",
}

_init_lock = threading.Lock()
_db_initialized = False


def _normalize_dsn(raw_dsn: str) -> str:
    """Menormalisasi URL PostgreSQL agar kompatibel dengan psycopg2 dan SSL Supabase."""
    dsn = (raw_dsn or "").strip()
    if not dsn:
        raise RuntimeError(
            "DATABASE_URL / POSTGRES_URL belum diatur. Hubungkan integrasi Supabase di Vercel "
            "atau tambahkan DATABASE_URL di Environment Variables."
        )

    if dsn.startswith("postgres://"):
        dsn = "postgresql://" + dsn[len("postgres://"):]

    parsed = urlparse(dsn)
    params = [
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=False)
        if k in _ALLOWED_LIBPQ_PARAMS
    ]
    param_keys = {k for k, _ in params}

    host = (parsed.hostname or "").lower()
    is_local = host in ("localhost", "127.0.0.1", "::1", "")
    if not is_local and "sslmode" not in param_keys:
        params.append(("sslmode", "require"))

    return urlunparse(parsed._replace(query=urlencode(params)))


def get_connection():
    """Membuka koneksi baru ke PostgreSQL/Supabase."""
    dsn = _normalize_dsn(Config.DATABASE_URL)
    return psycopg2.connect(
        dsn,
        cursor_factory=RealDictCursor,
        connect_timeout=10,
    )


def _create_tables(cursor) -> None:
    """Membuat tabel app_meta dan messages bila belum ada, serta migrasi kolom otomatis."""
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS app_meta (
            meta_key VARCHAR(64) PRIMARY KEY,
            meta_value VARCHAR(255) NOT NULL,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS messages (
            id SERIAL PRIMARY KEY,
            public_id VARCHAR(24) NULL UNIQUE,
            seed_key VARCHAR(64) NULL UNIQUE,
            recipient_name VARCHAR(100) NOT NULL,
            content TEXT NOT NULL,
            category VARCHAR(40) NOT NULL,
            song_track_id VARCHAR(64) NOT NULL DEFAULT '',
            song_title VARCHAR(255) NOT NULL,
            song_artist VARCHAR(255) NOT NULL,
            song_artwork VARCHAR(500) NOT NULL DEFAULT '',
            song_preview_url VARCHAR(500) NOT NULL DEFAULT '',
            song_apple_url VARCHAR(500) NOT NULL DEFAULT '',
            gif_url VARCHAR(500) NOT NULL DEFAULT '',
            gif_title VARCHAR(255) NOT NULL DEFAULT '',
            unlock_at TIMESTAMP NULL,
            is_hidden SMALLINT NOT NULL DEFAULT 0,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    cursor.execute(
        "CREATE INDEX IF NOT EXISTS idx_visible_created ON messages (is_hidden, created_at)"
    )
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS idx_category ON messages (category)"
    )
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS idx_recipient ON messages (recipient_name)"
    )

    # Migrasi aman untuk database lama agar kolom GIF tersedia
    cursor.execute(
        "ALTER TABLE messages ADD COLUMN IF NOT EXISTS gif_url VARCHAR(500) NOT NULL DEFAULT ''"
    )
    cursor.execute(
        "ALTER TABLE messages ADD COLUMN IF NOT EXISTS gif_title VARCHAR(255) NOT NULL DEFAULT ''"
    )

    # Kolom metadata pengirim (KHUSUS ADMIN — tidak pernah dikirim ke endpoint publik)
    cursor.execute(
        "ALTER TABLE messages ADD COLUMN IF NOT EXISTS sender_ip VARCHAR(64) NOT NULL DEFAULT ''"
    )
    cursor.execute(
        "ALTER TABLE messages ADD COLUMN IF NOT EXISTS sender_user_agent VARCHAR(500) NOT NULL DEFAULT ''"
    )
    cursor.execute(
        "ALTER TABLE messages ADD COLUMN IF NOT EXISTS sender_browser VARCHAR(120) NOT NULL DEFAULT ''"
    )
    cursor.execute(
        "ALTER TABLE messages ADD COLUMN IF NOT EXISTS sender_language VARCHAR(80) NOT NULL DEFAULT ''"
    )
    cursor.execute(
        "ALTER TABLE messages ADD COLUMN IF NOT EXISTS sender_fingerprint VARCHAR(64) NOT NULL DEFAULT ''"
    )

    # Tabel akun admin tambahan (disimpan dengan hash password aman)
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS admins (
            id SERIAL PRIMARY KEY,
            username VARCHAR(40) NOT NULL UNIQUE,
            password_hash VARCHAR(255) NOT NULL,
            created_by VARCHAR(40) NOT NULL DEFAULT 'owner',
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    # Kolom balasan anonim (NGL) & jumlah views pada tabel messages
    cursor.execute(
        "ALTER TABLE messages ADD COLUMN IF NOT EXISTS allow_replies SMALLINT NOT NULL DEFAULT 0"
    )
    cursor.execute(
        "ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_token VARCHAR(64) NOT NULL DEFAULT ''"
    )
    cursor.execute(
        "ALTER TABLE messages ADD COLUMN IF NOT EXISTS views_count INTEGER NOT NULL DEFAULT 0"
    )
    cursor.execute(
        "ALTER TABLE messages ADD COLUMN IF NOT EXISTS song_explicit SMALLINT NOT NULL DEFAULT 0"
    )
    cursor.execute(
        "ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_concealed SMALLINT NOT NULL DEFAULT 0"
    )
    cursor.execute(
        "ALTER TABLE messages ADD COLUMN IF NOT EXISTS recovery_pin_hash VARCHAR(255) NOT NULL DEFAULT ''"
    )
    cursor.execute(
        "ALTER TABLE messages ADD COLUMN IF NOT EXISTS song_clip_start REAL NOT NULL DEFAULT 0"
    )
    cursor.execute(
        "ALTER TABLE messages ADD COLUMN IF NOT EXISTS song_clip_duration REAL NOT NULL DEFAULT 30"
    )

    # Tabel balasan anonim per frekuensi
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS message_replies (
            id SERIAL PRIMARY KEY,
            message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
            content TEXT NOT NULL,
            replier_token VARCHAR(64) NOT NULL DEFAULT '',
            sender_ip VARCHAR(64) NOT NULL DEFAULT '',
            sender_user_agent VARCHAR(500) NOT NULL DEFAULT '',
            sender_browser VARCHAR(120) NOT NULL DEFAULT '',
            sender_language VARCHAR(80) NOT NULL DEFAULT '',
            sender_fingerprint VARCHAR(64) NOT NULL DEFAULT '',
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS idx_replies_msg ON message_replies (message_id, created_at)"
    )

    # Tabel pelacak views anti-spam (1 view per orang per 3 menit)
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS message_views (
            message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
            viewer_key VARCHAR(64) NOT NULL,
            last_viewed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (message_id, viewer_key)
        )
        """
    )

    # Tabel reaction lucu bertema 00.00 Hz
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS message_reactions (
            id SERIAL PRIMARY KEY,
            message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
            reaction_key VARCHAR(32) NOT NULL,
            reactor_key VARCHAR(64) NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE (message_id, reaction_key, reactor_key)
        )
        """
    )
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS idx_reactions_msg ON message_reactions (message_id)"
    )

    # Backfill public_id bagi pesan lama yang belum memilikinya
    cursor.execute("SELECT id FROM messages WHERE public_id IS NULL OR public_id = ''")
    missing_rows = cursor.fetchall()
    for row in missing_rows:
        for _ in range(8):
            candidate = generate_public_id()
            cursor.execute("SAVEPOINT sp_backfill_pid")
            try:
                cursor.execute(
                    "UPDATE messages SET public_id = %s WHERE id = %s",
                    (candidate, row["id"]),
                )
                cursor.execute("RELEASE SAVEPOINT sp_backfill_pid")
                break
            except psycopg2.IntegrityError:
                cursor.execute("ROLLBACK TO SAVEPOINT sp_backfill_pid")
                continue


def _seed_initial_data(cursor) -> None:
    """Mengisi data contoh otomatis sekali saja tanpa duplikat."""
    cursor.execute(
        "SELECT meta_value FROM app_meta WHERE meta_key = %s",
        ("initial_seed_done",),
    )
    if cursor.fetchone():
        return

    now = now_utc_naive()
    future_unlock = now + timedelta(days=3, hours=5)

    seed_messages = [
        (
            "seed-001",
            "Nadia",
            "Terkadang hujan sore masih membawaku ke halte tempat kita berteduh dulu. Semoga harimu selalu tenang di kota barumu, meski kita tak lagi saling menyapa.",
            "rindu",
            "1515208843",
            "Bertaut",
            "Nadin Amizah",
            "",
            "",
            "https://music.apple.com/id/search?term=Bertaut%20Nadin%20Amizah",
            None,
            now - timedelta(hours=18),
        ),
        (
            "seed-002",
            "Raka",
            "Maaf waktu itu aku terlalu keras kepala dan memilih diam daripada mendengarkanmu. Kalau waktu bisa diputar lima menit saja, aku ingin bilang aku salah.",
            "maaf",
            "1481715064",
            "Secukupnya",
            "Hindia",
            "",
            "",
            "https://music.apple.com/id/search?term=Secukupnya%20Hindia",
            None,
            now - timedelta(hours=12),
        ),
        (
            "seed-003",
            "Ibu",
            "Terima kasih sudah selalu menyalakan lampu teras setiap kali aku pulang larut. Hal kecil yang tak pernah sempat kuucapkan terima kasihnya secara langsung.",
            "terima kasih",
            "1611755259",
            "Hati-Hati di Jalan",
            "Tulus",
            "",
            "",
            "https://music.apple.com/id/search?term=Hati-Hati%20di%20Jalan%20Tulus",
            None,
            now - timedelta(hours=8),
        ),
        (
            "seed-004",
            "Dimas",
            "Buat kamu yang sedang begadang menyelesaikan skripsi dan merasa tertinggal: pelan-pelan saja. Kamu sudah melangkah sejauh ini, jangan berhenti di tikungan terakhir.",
            "semangat",
            "1494085855",
            "Evaluasi",
            "Hindia",
            "",
            "",
            "https://music.apple.com/id/search?term=Evaluasi%20Hindia",
            None,
            now - timedelta(hours=4),
        ),
        (
            "seed-005",
            "Seseorang di Makassar",
            "Jika suatu malam kamu memutar frekuensi ini dan kapsulnya sudah terbuka, ketahuilah aku masih menyimpan tiket bioskop terakhir kita di dompet.",
            "rindu",
            "1736021386",
            "Gala Bunga Matahari",
            "Sal Priadi",
            "",
            "",
            "https://music.apple.com/id/search?term=Gala%20Bunga%20Matahari%20Sal%20Priadi",
            future_unlock,
            now - timedelta(hours=1),
        ),
    ]

    cursor.executemany(
        """
        INSERT INTO messages (
            seed_key, recipient_name, content, category,
            song_track_id, song_title, song_artist,
            song_artwork, song_preview_url, song_apple_url,
            unlock_at, created_at
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (seed_key) DO NOTHING
        """,
        seed_messages,
    )

    cursor.execute(
        """
        INSERT INTO app_meta (meta_key, meta_value)
        VALUES (%s, %s)
        ON CONFLICT (meta_key) DO NOTHING
        """,
        ("initial_seed_done", "1"),
    )

    # Pastikan semua baris seed memiliki public_id unik
    cursor.execute("SELECT id FROM messages WHERE public_id IS NULL OR public_id = ''")
    for row in cursor.fetchall():
        for _ in range(8):
            candidate = generate_public_id()
            cursor.execute("SAVEPOINT sp_seed_pid")
            try:
                cursor.execute(
                    "UPDATE messages SET public_id = %s WHERE id = %s",
                    (candidate, row["id"]),
                )
                cursor.execute("RELEASE SAVEPOINT sp_seed_pid")
                break
            except psycopg2.IntegrityError:
                cursor.execute("ROLLBACK TO SAVEPOINT sp_seed_pid")
                continue


def wait_and_init_db(max_retries: int = 5, delay_seconds: int = 1) -> None:
    """Menunggu PostgreSQL/Supabase siap lalu membuat tabel dan data contoh otomatis."""
    last_error = None
    for attempt in range(1, max_retries + 1):
        try:
            conn = get_connection()
            try:
                with conn.cursor() as cursor:
                    _create_tables(cursor)
                    _seed_initial_data(cursor)
                conn.commit()
                return
            finally:
                conn.close()
        except Exception as exc:
            last_error = exc
            if attempt < max_retries:
                time.sleep(delay_seconds)

    raise RuntimeError(
        f"Gagal terhubung ke PostgreSQL/Supabase setelah {max_retries} percobaan: {last_error}"
    )


def ensure_db_initialized() -> None:
    """Inisialisasi skema & seed otomatis sekali saja per cold start serverless."""
    global _db_initialized
    if _db_initialized:
        return
    with _init_lock:
        if _db_initialized:
            return
        wait_and_init_db(max_retries=2, delay_seconds=1)
        _db_initialized = True


def _build_audio_proxy_url(preview_url: str, title: str = "", artist: str = "") -> str:
    """Mengubah URL preview menjadi URL same-origin proxy dengan fallback auto-refresh."""
    if not preview_url:
        return ""
    if is_allowed_audio_preview_url(preview_url):
        base = f"/api/audio-proxy?url={quote(preview_url, safe='')}"
        if title:
            base += f"&title={quote(title, safe='')}"
        if artist:
            base += f"&artist={quote(artist, safe='')}"
        return base
    return preview_url


def _resolve_category_meta(category: str, custom_code_map: dict[str, str] | None = None) -> dict[str, str]:
    """Mengembalikan label dan kode channel unik untuk kategori bawaan maupun custom."""
    key = (category or "").strip().lower()
    if not key:
        return {"label": "", "code": "CH-00"}
    if key in CATEGORY_META:
        return CATEGORY_META[key]
    if custom_code_map and key in custom_code_map:
        return {"label": key.title(), "code": custom_code_map[key]}
    # Fallback kode deterministik berbasis hash stabil (bukan selalu CH-00)
    idx = (sum(ord(ch) * (i + 1) for i, ch in enumerate(key)) % 89) + 10
    return {"label": key.title(), "code": f"CH-{idx:02d}"}


def _build_custom_code_map(cursor) -> dict[str, str]:
    """Menyusun peta kode channel berurutan (CH-05, CH-06, ...) untuk kategori custom."""
    cursor.execute(
        """
        SELECT DISTINCT category
        FROM messages
        WHERE is_hidden = 0 AND category IS NOT NULL AND category <> ''
        ORDER BY category ASC
        """
    )
    rows = cursor.fetchall()
    code_map: dict[str, str] = {}
    next_num = len(CATEGORY_META) + 1
    for row in rows:
        key = (row.get("category") or "").strip().lower()
        if key and key not in CATEGORY_META and key not in code_map:
            code_map[key] = f"CH-{next_num:02d}"
            next_num += 1
    return code_map


def _get_custom_code_map() -> dict[str, str]:
    """Membuka koneksi singkat untuk membangun peta kode kategori custom."""
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            return _build_custom_code_map(cursor)
    finally:
        conn.close()


def serialize_message_for_public(
    row: dict,
    custom_code_map: dict[str, str] | None = None,
) -> dict:
    """Menyiapkan data pesan untuk publik.

    PENTING: Bila pesan terjadwal belum terbuka (now < unlock_at),
    isi pesan dan seluruh detail lagu TIDAK BOLEH disertakan dalam output.
    """
    unlock_at = row.get("unlock_at")
    is_locked = unlock_at is not None and now_utc_naive() < unlock_at
    category = (row.get("category") or "").strip().lower()
    cat_meta = _resolve_category_meta(category, custom_code_map)
    public_id = (row.get("public_id") or "").strip() or str(row["id"])
    recipient_name = (row.get("recipient_name") or "").strip()

    base = {
        "id": row["id"],
        "public_id": public_id,
        "share_path": f"/p/{public_id}",
        "recipient_name": recipient_name,
        "category": category,
        "category_label": cat_meta["label"],
        "channel_code": cat_meta["code"],
        "is_locked": is_locked,
        "is_capsule": unlock_at is not None,
        "allow_replies": bool(row.get("allow_replies")),
        "is_concealed": bool(row.get("is_concealed")),
        "views_count": int(row.get("views_count") or 0),
        "replies_count": int(row.get("replies_count") or 0),
        "created_at_display": format_wita_display(row.get("created_at")),
        "created_at_iso": to_utc_iso(row.get("created_at")),
    }

    if is_locked:
        base["unlock_at_iso"] = to_utc_iso(unlock_at)
        base["unlock_at_display"] = format_wita_display(unlock_at)
        return base

    song_title = (row.get("song_title") or "").strip()
    song_artist = (row.get("song_artist") or "").strip()
    has_song = bool(song_title and song_artist)
    links = (
        build_music_links(
            song_title,
            song_artist,
            row.get("song_apple_url") or "",
        )
        if has_song
        else {"apple_music_url": "", "spotify_url": "", "yt_music_url": ""}
    )
    preview_url = sanitize_http_url(row.get("song_preview_url") or "") if has_song else ""
    gif_url = sanitize_http_url(row.get("gif_url") or "")
    gif_title = (row.get("gif_title") or "").strip()[:120]
    has_gif = bool(gif_url)
    base.update({
        "content": (row.get("content") or "").strip(),
        "has_song": has_song,
        "has_gif": has_gif,
        "gif_url": gif_url,
        "gif_title": gif_title,
        "gif_proxy_url": f"/api/gif-proxy?url={quote(gif_url, safe='')}" if has_gif else "",
        "song_title": song_title,
        "song_artist": song_artist,
        "song_explicit": bool(row.get("song_explicit")) if has_song else False,
        "song_clip_start": float(row.get("song_clip_start") or 0) if has_song else 0.0,
        "song_clip_duration": float(row.get("song_clip_duration") or 30) if has_song else 30.0,
        "song_artwork": sanitize_http_url(row.get("song_artwork") or "") if has_song else "",
        "song_preview_url": preview_url,
        "audio_proxy_url": _build_audio_proxy_url(preview_url, song_title, song_artist),
        "apple_music_url": links["apple_music_url"],
        "spotify_url": links["spotify_url"],
        "yt_music_url": links["yt_music_url"],
        "unlock_at_iso": to_utc_iso(unlock_at) if unlock_at else "",
        "unlock_at_display": format_wita_display(unlock_at) if unlock_at else "",
    })
    return base


def list_public_messages(
    search: str = "",
    category: str = "",
    page: int = 1,
    per_page: int = 8,
) -> list[dict]:
    """Mengambil daftar pesan publik terbaru dengan filter nama penerima, kategori, dan pagination."""
    clauses = ["is_hidden = 0"]
    params: list = []

    cleaned_search = (search or "").strip()
    if cleaned_search:
        clauses.append("recipient_name ILIKE %s")
        params.append(f"%{cleaned_search}%")

    cleaned_category = (category or "").strip().lower()[:Config.MAX_CATEGORY_LENGTH]
    if cleaned_category:
        clauses.append("category = %s")
        params.append(cleaned_category)

    safe_page = max(1, int(page or 1))
    safe_per_page = max(1, min(50, int(per_page or 8)))
    offset = (safe_page - 1) * safe_per_page

    where_sql = " AND ".join(clauses)
    sql = f"""
        SELECT id, public_id, recipient_name, content, category,
               song_track_id, song_title, song_artist,
               song_artwork, song_preview_url, song_apple_url,
               song_explicit, song_clip_start, song_clip_duration,
               gif_url, gif_title,
               allow_replies, is_concealed, reply_token, views_count,
               (recovery_pin_hash <> '') AS has_recovery_pin,
               (SELECT COUNT(*) FROM message_replies mr WHERE mr.message_id = messages.id) AS replies_count,
               unlock_at, created_at
        FROM messages
        WHERE {where_sql}
        ORDER BY created_at DESC, id DESC
        LIMIT %s OFFSET %s
    """
    params.extend([safe_per_page, offset])

    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            custom_code_map = _build_custom_code_map(cursor)
            cursor.execute(sql, tuple(params))
            rows = cursor.fetchall()
    finally:
        conn.close()

    return [serialize_message_for_public(row, custom_code_map) for row in rows]


def count_public_messages(search: str = "", category: str = "") -> int:
    """Menghitung total pesan publik yang cocok dengan filter pencarian & kategori."""
    clauses = ["is_hidden = 0"]
    params: list = []

    cleaned_search = (search or "").strip()
    if cleaned_search:
        clauses.append("recipient_name ILIKE %s")
        params.append(f"%{cleaned_search}%")

    cleaned_category = (category or "").strip().lower()[:Config.MAX_CATEGORY_LENGTH]
    if cleaned_category:
        clauses.append("category = %s")
        params.append(cleaned_category)

    where_sql = " AND ".join(clauses)
    sql = f"SELECT COUNT(*) AS total FROM messages WHERE {where_sql}"

    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(sql, tuple(params))
            row = cursor.fetchone()
    finally:
        conn.close()

    return int((row or {}).get("total") or 0)


def suggest_recipients(query: str = "", limit: int = 8) -> list[str]:
    """Mengembalikan saran nama penerima unik untuk autocomplete pencarian."""
    cleaned = (query or "").strip()
    safe_limit = max(1, min(15, int(limit or 8)))
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            if cleaned:
                cursor.execute(
                    """
                    SELECT DISTINCT recipient_name
                    FROM messages
                    WHERE is_hidden = 0
                      AND recipient_name IS NOT NULL
                      AND recipient_name <> ''
                      AND recipient_name ILIKE %s
                    ORDER BY recipient_name ASC
                    LIMIT %s
                    """,
                    (f"%{cleaned}%", safe_limit),
                )
            else:
                cursor.execute(
                    """
                    SELECT recipient_name
                    FROM messages
                    WHERE is_hidden = 0
                      AND recipient_name IS NOT NULL
                      AND recipient_name <> ''
                    GROUP BY recipient_name
                    ORDER BY MAX(created_at) DESC
                    LIMIT %s
                    """,
                    (safe_limit,),
                )
            rows = cursor.fetchall()
    finally:
        conn.close()
    return [r["recipient_name"] for r in rows if (r.get("recipient_name") or "").strip()]


def list_public_categories() -> dict[str, dict[str, str]]:
    """Mengembalikan kategori bawaan ditambah kategori custom yang dipakai pesan publik dengan kode unik."""
    categories = dict(CATEGORY_META)
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            custom_code_map = _build_custom_code_map(cursor)
    finally:
        conn.close()

    for key, code in custom_code_map.items():
        if key and key not in categories:
            categories[key] = {"label": key.title(), "code": code}
    return categories


def get_public_message_by_id(message_id: int) -> dict | None:
    """Mengambil satu pesan publik berdasarkan ID numerik."""
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            custom_code_map = _build_custom_code_map(cursor)
            cursor.execute(
                """
                SELECT id, public_id, recipient_name, content, category,
                       song_track_id, song_title, song_artist,
                       song_artwork, song_preview_url, song_apple_url,
                       song_explicit, song_clip_start, song_clip_duration,
                       gif_url, gif_title,
                       allow_replies, is_concealed, reply_token, views_count,
               (recovery_pin_hash <> '') AS has_recovery_pin,
                       (SELECT COUNT(*) FROM message_replies mr WHERE mr.message_id = messages.id) AS replies_count,
                       unlock_at, created_at
                FROM messages
                WHERE id = %s AND is_hidden = 0
                """,
                (message_id,),
            )
            row = cursor.fetchone()
    finally:
        conn.close()

    if not row:
        return None
    return serialize_message_for_public(row, custom_code_map)


def get_public_message_by_public_id(public_id: str) -> dict | None:
    """Mengambil satu pesan publik berdasarkan public_id unik."""
    cleaned = (public_id or "").strip().lower()[:24]
    if not cleaned:
        return None

    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            custom_code_map = _build_custom_code_map(cursor)
            cursor.execute(
                """
                SELECT id, public_id, recipient_name, content, category,
                       song_track_id, song_title, song_artist,
                       song_artwork, song_preview_url, song_apple_url,
                       song_explicit, song_clip_start, song_clip_duration,
                       gif_url, gif_title,
                       allow_replies, is_concealed, reply_token, views_count,
               (recovery_pin_hash <> '') AS has_recovery_pin,
                       (SELECT COUNT(*) FROM message_replies mr WHERE mr.message_id = messages.id) AS replies_count,
                       unlock_at, created_at
                FROM messages
                WHERE public_id = %s AND is_hidden = 0
                """,
                (cleaned,),
            )
            row = cursor.fetchone()
    finally:
        conn.close()

    if not row:
        return None
    return serialize_message_for_public(row, custom_code_map)


def create_message(
    *,
    recipient_name: str,
    content: str,
    category: str,
    song_track_id: str,
    song_title: str,
    song_artist: str,
    song_artwork: str,
    song_preview_url: str,
    song_apple_url: str,
    song_explicit: bool = False,
    song_clip_start: float = 0.0,
    song_clip_duration: float = 30.0,
    gif_url: str = "",
    gif_title: str = "",
    sender_ip: str = "",
    sender_user_agent: str = "",
    sender_browser: str = "",
    sender_language: str = "",
    sender_fingerprint: str = "",
    allow_replies: bool = False,
    is_concealed: bool = False,
    reply_token: str = "",
    recovery_pin: str = "",
    unlock_at,
) -> str:
    """Menyimpan pesan baru ke PostgreSQL/Supabase dengan public_id unik."""
    pin_clean = (recovery_pin or "").strip()
    pin_hash = generate_password_hash(pin_clean) if (allow_replies and len(pin_clean) >= 4) else ""
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            for _ in range(8):
                public_id = generate_public_id()
                try:
                    cursor.execute(
                        """
                        INSERT INTO messages (
                            public_id, recipient_name, content, category,
                            song_track_id, song_title, song_artist,
                            song_artwork, song_preview_url, song_apple_url,
                            song_explicit, song_clip_start, song_clip_duration,
                            gif_url, gif_title,
                            sender_ip, sender_user_agent, sender_browser,
                            sender_language, sender_fingerprint,
                            allow_replies, is_concealed, reply_token, recovery_pin_hash,
                            unlock_at, created_at
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        """,
                        (
                            public_id,
                            recipient_name,
                            content,
                            category,
                            song_track_id,
                            song_title,
                            song_artist,
                            sanitize_http_url(song_artwork),
                            sanitize_http_url(song_preview_url),
                            sanitize_http_url(song_apple_url),
                            1 if song_explicit else 0,
                            max(0.0, min(25.0, float(song_clip_start or 0))),
                            max(5.0, min(30.0, float(song_clip_duration or 30))),
                            sanitize_http_url(gif_url),
                            (gif_title or "").strip()[:120],
                            (sender_ip or "").strip()[:64],
                            (sender_user_agent or "").strip()[:500],
                            (sender_browser or "").strip()[:120],
                            (sender_language or "").strip()[:80],
                            (sender_fingerprint or "").strip()[:64],
                            1 if allow_replies else 0,
                            1 if is_concealed else 0,
                            (reply_token or "").strip()[:64],
                            pin_hash,
                            unlock_at,
                            now_utc_naive(),
                        ),
                    )
                    conn.commit()
                    return public_id
                except psycopg2.IntegrityError:
                    conn.rollback()
                    continue
        raise RuntimeError("Gagal membuat public_id unik untuk pesan baru.")
    finally:
        conn.close()


def list_all_messages_for_admin(
    search: str = "",
    status: str = "",
    category: str = "",
) -> list[dict]:
    """Mengambil seluruh pesan dengan filter pencarian, status, dan kategori untuk halaman admin."""
    clauses: list[str] = []
    params: list = []

    cleaned_search = (search or "").strip()
    if cleaned_search:
        clauses.append(
            "(recipient_name ILIKE %s OR content ILIKE %s OR song_title ILIKE %s OR sender_fingerprint ILIKE %s OR sender_ip ILIKE %s OR sender_browser ILIKE %s)"
        )
        like = f"%{cleaned_search}%"
        params.extend([like, like, like, like, like, like])

    cleaned_cat = (category or "").strip().lower()[:Config.MAX_CATEGORY_LENGTH]
    if cleaned_cat:
        clauses.append("category = %s")
        params.append(cleaned_cat)

    cleaned_status = (status or "").strip().lower()
    if cleaned_status == "visible":
        clauses.append("is_hidden = 0")
    elif cleaned_status == "hidden":
        clauses.append("is_hidden = 1")
    elif cleaned_status == "locked":
        clauses.append("unlock_at IS NOT NULL AND unlock_at > %s")
        params.append(now_utc_naive())
    elif cleaned_status == "replies":
        clauses.append("allow_replies = 1")

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    sql = f"""
        SELECT id, public_id, recipient_name, content, category,
               song_title, song_artist, unlock_at,
               is_hidden, created_at,
               allow_replies, is_concealed, reply_token, views_count,
               (recovery_pin_hash <> '') AS has_recovery_pin,
               (SELECT COUNT(*) FROM message_replies mr WHERE mr.message_id = messages.id) AS replies_count,
               sender_ip, sender_user_agent, sender_browser,
               sender_language, sender_fingerprint
        FROM messages
        {where_sql}
        ORDER BY created_at DESC, id DESC
        LIMIT 200
    """

    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(sql, tuple(params))
            rows = cursor.fetchall()
    finally:
        conn.close()

    now = now_utc_naive()
    items = []
    for row in rows:
        unlock_at = row.get("unlock_at")
        is_locked = unlock_at is not None and now < unlock_at
        cat_meta = _resolve_category_meta(row.get("category") or "", None)
        items.append({
            "id": row["id"],
            "public_id": row.get("public_id") or str(row["id"]),
            "recipient_name": row["recipient_name"],
            "content": row["content"],
            "category": row["category"],
            "category_label": cat_meta["label"],
            "song_title": row["song_title"],
            "song_artist": row["song_artist"],
            "is_hidden": bool(row["is_hidden"]),
            "is_locked": is_locked,
            "is_capsule": unlock_at is not None,
            "allow_replies": bool(row.get("allow_replies")),
            "reply_token": (row.get("reply_token") or "").strip(),
            "has_recovery_pin": bool(row.get("has_recovery_pin")),
            "views_count": int(row.get("views_count") or 0),
            "replies_count": int(row.get("replies_count") or 0),
            "unlock_at_display": format_wita_display(unlock_at) if unlock_at else "",
            "unlock_at_iso": to_utc_iso(unlock_at) if unlock_at else "",
            "created_at_display": format_wita_display(row.get("created_at")),
            "created_at_iso": to_utc_iso(row.get("created_at")),
            "sender_ip": row.get("sender_ip") or "",
            "sender_user_agent": row.get("sender_user_agent") or "",
            "sender_browser": row.get("sender_browser") or "",
            "sender_language": row.get("sender_language") or "",
            "sender_fingerprint": row.get("sender_fingerprint") or "",
        })
    return items


ALLOWED_REACTIONS = (
    "heart_wave",
    "sad_cloud",
    "sparkle_tune",
    "hug_signal",
    "ouch_static",
    "moon_vibe",
)


def get_reactions_summary(message_id: int, reactor_key: str = "") -> dict:
    """Mengambil jumlah tiap reaction dan daftar reaction yang aktif milik pengunjung saat ini."""
    counts = {k: 0 for k in ALLOWED_REACTIONS}
    mine: list[str] = []
    rkey = (reactor_key or "").strip()[:64]

    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT reaction_key, COUNT(*) AS cnt
                FROM message_reactions
                WHERE message_id = %s
                GROUP BY reaction_key
                """,
                (message_id,),
            )
            for row in cursor.fetchall():
                rk = row.get("reaction_key")
                if rk in counts:
                    counts[rk] = int(row.get("cnt") or 0)

            if rkey:
                cursor.execute(
                    """
                    SELECT reaction_key
                    FROM message_reactions
                    WHERE message_id = %s AND reactor_key = %s
                    """,
                    (message_id, rkey),
                )
                mine = [r["reaction_key"] for r in cursor.fetchall() if r.get("reaction_key") in counts]
    finally:
        conn.close()

    return {"counts": counts, "mine": mine}


def toggle_message_reaction(public_id: str, reaction_key: str, reactor_key: str) -> dict | None:
    """Menambah atau membatalkan reaction SVG pada pesan publik yang sudah terbuka."""
    cleaned_pid = (public_id or "").strip().lower()[:24]
    rk = (reaction_key or "").strip().lower()
    rkey = (reactor_key or "").strip()[:64]
    if not cleaned_pid or rk not in ALLOWED_REACTIONS or not rkey:
        return None

    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT id, unlock_at FROM messages WHERE public_id = %s AND is_hidden = 0",
                (cleaned_pid,),
            )
            msg = cursor.fetchone()
            if not msg or (msg.get("unlock_at") and now_utc_naive() < msg["unlock_at"]):
                return None

            msg_id = msg["id"]
            cursor.execute(
                """
                SELECT id FROM message_reactions
                WHERE message_id = %s AND reaction_key = %s AND reactor_key = %s
                """,
                (msg_id, rk, rkey),
            )
            existing = cursor.fetchone()
            if existing:
                cursor.execute("DELETE FROM message_reactions WHERE id = %s", (existing["id"],))
                active = False
            else:
                cursor.execute(
                    """
                    INSERT INTO message_reactions (message_id, reaction_key, reactor_key, created_at)
                    VALUES (%s, %s, %s, %s)
                    ON CONFLICT (message_id, reaction_key, reactor_key) DO NOTHING
                    """,
                    (msg_id, rk, rkey, now_utc_naive()),
                )
                active = True
        conn.commit()
    finally:
        conn.close()

    summary = get_reactions_summary(msg_id, rkey)
    summary["active"] = active
    summary["reaction_key"] = rk
    return summary


def register_message_view(
    public_id: str,
    viewer_key: str,
    cooldown_seconds: int = 180,
) -> tuple[int, bool] | None:
    """Mencatat 1 view per pengunjung per cooldown (default 3 menit)."""
    cleaned = (public_id or "").strip().lower()[:24]
    vkey = (viewer_key or "").strip()[:64]
    if not cleaned or not vkey:
        return None

    now = now_utc_naive()
    cutoff = now - timedelta(seconds=cooldown_seconds)
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT id, views_count FROM messages WHERE public_id = %s AND is_hidden = 0",
                (cleaned,),
            )
            msg_row = cursor.fetchone()
            if not msg_row:
                return None

            msg_id = msg_row["id"]
            current_views = int(msg_row.get("views_count") or 0)

            cursor.execute(
                "SELECT last_viewed_at FROM message_views WHERE message_id = %s AND viewer_key = %s",
                (msg_id, vkey),
            )
            seen = cursor.fetchone()
            if seen and seen.get("last_viewed_at") and seen["last_viewed_at"] > cutoff:
                return current_views, False

            cursor.execute(
                """
                INSERT INTO message_views (message_id, viewer_key, last_viewed_at)
                VALUES (%s, %s, %s)
                ON CONFLICT (message_id, viewer_key)
                DO UPDATE SET last_viewed_at = EXCLUDED.last_viewed_at
                """,
                (msg_id, vkey, now),
            )
            cursor.execute(
                "UPDATE messages SET views_count = COALESCE(views_count, 0) + 1 WHERE id = %s RETURNING views_count",
                (msg_id,),
            )
            updated = cursor.fetchone()
        conn.commit()
        return int((updated or {}).get("views_count") or (current_views + 1)), True
    finally:
        conn.close()


def create_reply(
    public_id: str,
    content: str,
    replier_token: str,
    sender_meta: dict[str, str] | None = None,
) -> tuple[bool, str]:
    """Menyimpan balasan anonim untuk pesan dengan allow_replies=1."""
    cleaned_pid = (public_id or "").strip().lower()[:24]
    cleaned_text = (content or "").strip()
    if not cleaned_text:
        return False, "Isi balasan wajib diisi."
    if len(cleaned_text) > Config.MAX_REPLY_LENGTH:
        return False, f"Isi balasan maksimal {Config.MAX_REPLY_LENGTH} karakter."

    meta = sender_meta or {}
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT id, allow_replies, unlock_at FROM messages WHERE public_id = %s AND is_hidden = 0",
                (cleaned_pid,),
            )
            msg = cursor.fetchone()
            if not msg:
                return False, "Pesan tidak ditemukan."
            if not msg.get("allow_replies"):
                return False, "Pesan ini tidak mengaktifkan fitur balasan."
            if msg.get("unlock_at") and now_utc_naive() < msg["unlock_at"]:
                return False, "Pesan masih terjadwal dan belum dapat dibalas."

            cursor.execute(
                """
                INSERT INTO message_replies (
                    message_id, content, replier_token,
                    sender_ip, sender_user_agent, sender_browser,
                    sender_language, sender_fingerprint, created_at
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    msg["id"],
                    cleaned_text,
                    (replier_token or "").strip()[:64],
                    (meta.get("sender_ip") or "")[:64],
                    (meta.get("sender_user_agent") or "")[:500],
                    (meta.get("sender_browser") or "")[:120],
                    (meta.get("sender_language") or "")[:80],
                    (meta.get("sender_fingerprint") or "")[:64],
                    now_utc_naive(),
                ),
            )
        conn.commit()
        return True, "Balasan berhasil dikirim."
    finally:
        conn.close()


def list_my_replies_for_message(message_id: int, replier_token: str) -> list[dict]:
    """Mengambil semua balasan milik pembalas tertentu saja untuk satu pesan."""
    token = (replier_token or "").strip()[:64]
    if not token:
        return []
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT id, content, created_at
                FROM message_replies
                WHERE message_id = %s AND replier_token = %s
                ORDER BY created_at DESC, id DESC
                """,
                (message_id, token),
            )
            rows = cursor.fetchall()
    finally:
        conn.close()

    return [
        {
            "id": r["id"],
            "content": r["content"],
            "created_at_display": format_wita_display(r.get("created_at")),
            "created_at_iso": to_utc_iso(r.get("created_at")),
        }
        for r in rows
    ]


def verify_recovery_pin(public_id: str, pin: str) -> str | None:
    """Memverifikasi PIN pemulihan pengirim. Jika valid, mengembalikan reply_token."""
    cleaned_pid = (public_id or "").strip().lower()[:24]
    cleaned_pin = (pin or "").strip()
    if not cleaned_pid or not cleaned_pin:
        return None
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT allow_replies, reply_token, recovery_pin_hash
                FROM messages
                WHERE public_id = %s AND is_hidden = 0
                """,
                (cleaned_pid,),
            )
            row = cursor.fetchone()
    finally:
        conn.close()

    if not row or not row.get("allow_replies"):
        return None
    stored_hash = (row.get("recovery_pin_hash") or "").strip()
    token = (row.get("reply_token") or "").strip()
    if not stored_hash or not token:
        return None
    if check_password_hash(stored_hash, cleaned_pin):
        return token
    return None


def regenerate_reply_token(message_id: int) -> str | None:
    """Membuat ulang reply_token rahasia (khusus bantuan admin)."""
    import secrets
    new_tok = secrets.token_urlsafe(18)
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                UPDATE messages
                SET reply_token = %s, allow_replies = 1
                WHERE id = %s
                RETURNING public_id
                """,
                (new_tok, message_id),
            )
            row = cursor.fetchone()
        conn.commit()
        if not row:
            return None
        return new_tok
    finally:
        conn.close()


def get_message_reply_inbox(public_id: str, reply_token: str) -> tuple[dict | None, list[dict]]:
    """Memverifikasi link rahasia pengirim lalu mengembalikan pesan + seluruh balasannya."""
    cleaned_pid = (public_id or "").strip().lower()[:24]
    cleaned_tok = (reply_token or "").strip()[:64]
    if not cleaned_pid or not cleaned_tok:
        return None, []

    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            custom_code_map = _build_custom_code_map(cursor)
            cursor.execute(
                """
                SELECT id, public_id, recipient_name, content, category,
                       song_track_id, song_title, song_artist,
                       song_artwork, song_preview_url, song_apple_url,
                       song_explicit, song_clip_start, song_clip_duration,
                       gif_url, gif_title,
                       allow_replies, reply_token, views_count,
                       (SELECT COUNT(*) FROM message_replies mr WHERE mr.message_id = messages.id) AS replies_count,
                       unlock_at, created_at
                FROM messages
                WHERE public_id = %s AND is_hidden = 0
                """,
                (cleaned_pid,),
            )
            msg_row = cursor.fetchone()
            if not msg_row or not msg_row.get("allow_replies"):
                return None, []
            stored_tok = (msg_row.get("reply_token") or "").strip()
            if not stored_tok or stored_tok != cleaned_tok:
                return None, []

            cursor.execute(
                """
                SELECT id, content, created_at
                FROM message_replies
                WHERE message_id = %s
                ORDER BY created_at DESC, id DESC
                """,
                (msg_row["id"],),
            )
            reply_rows = cursor.fetchall()
    finally:
        conn.close()

    replies = [
        {
            "id": r["id"],
            "content": r["content"],
            "created_at_display": format_wita_display(r.get("created_at")),
            "created_at_iso": to_utc_iso(r.get("created_at")),
        }
        for r in reply_rows
    ]
    return serialize_message_for_public(msg_row, custom_code_map), replies


def toggle_message_visibility(message_id: int) -> bool | None:
    """Mengubah status tersembunyi pesan. Mengembalikan status is_hidden terbaru atau None."""
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT is_hidden FROM messages WHERE id = %s",
                (message_id,),
            )
            row = cursor.fetchone()
            if not row:
                return None
            new_state = 0 if row["is_hidden"] else 1
            cursor.execute(
                "UPDATE messages SET is_hidden = %s WHERE id = %s",
                (new_state, message_id),
            )
        conn.commit()
        return bool(new_state)
    finally:
        conn.close()


def delete_message(message_id: int) -> bool:
    """Menghapus pesan secara permanen berdasarkan ID."""
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "DELETE FROM messages WHERE id = %s",
                (message_id,),
            )
            affected = cursor.rowcount
        conn.commit()
        return affected > 0
    finally:
        conn.close()


def list_admins() -> list[dict]:
    """Mengambil daftar akun admin tambahan untuk panel kelola admin."""
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT id, username, created_by, created_at
                FROM admins
                ORDER BY created_at DESC, id DESC
                """
            )
            rows = cursor.fetchall()
    finally:
        conn.close()

    return [
        {
            "id": row["id"],
            "username": row["username"],
            "created_by": row.get("created_by") or "owner",
            "created_at_display": format_wita_display(row.get("created_at")),
        }
        for row in rows
    ]


def create_admin_account(username: str, password: str, created_by: str = "owner") -> tuple[bool, str]:
    """Membuat akun admin baru dengan hash password Werkzeug."""
    clean_user = (username or "").strip().lower()
    if len(clean_user) < 3 or len(clean_user) > 40:
        return False, "Username admin harus 3–40 karakter."
    if not all(ch.isalnum() or ch in ("_", "-", ".") for ch in clean_user):
        return False, "Username hanya boleh berisi huruf, angka, titik, garis bawah, atau strip."
    if len(password or "") < 6:
        return False, "Kata sandi admin minimal 6 karakter."

    pw_hash = generate_password_hash(password)
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO admins (username, password_hash, created_by, created_at)
                VALUES (%s, %s, %s, %s)
                """,
                (clean_user, pw_hash, (created_by or "owner")[:40], now_utc_naive()),
            )
        conn.commit()
        return True, f"Admin '{clean_user}' berhasil ditambahkan."
    except psycopg2.IntegrityError:
        conn.rollback()
        return False, f"Username '{clean_user}' sudah terdaftar."
    finally:
        conn.close()


def verify_db_admin(username: str, password: str) -> str | None:
    """Memverifikasi login admin dari tabel admins. Mengembalikan username jika valid."""
    clean_user = (username or "").strip().lower()
    if not clean_user or not password:
        return None
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT username, password_hash FROM admins WHERE username = %s",
                (clean_user,),
            )
            row = cursor.fetchone()
    finally:
        conn.close()

    if not row:
        return None
    if check_password_hash(row["password_hash"], password):
        return row["username"]
    return None


def delete_admin_account(admin_id: int) -> bool:
    """Menghapus akun admin tambahan berdasarkan ID."""
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("DELETE FROM admins WHERE id = %s", (admin_id,))
            affected = cursor.rowcount
        conn.commit()
        return affected > 0
    finally:
        conn.close()
