"""Rute publik: beranda, detail pesan terpisah, kirim pesan, pencarian lagu dengan pagination, dan API kapsul waktu."""

from datetime import timedelta
import secrets
from flask import (
    Blueprint,
    Response,
    abort,
    flash,
    jsonify,
    redirect,
    render_template,
    request,
    session,
    stream_with_context,
    url_for,
)
import requests

from app.config import Config
from app.db import (
    count_public_messages,
    create_message,
    create_reply,
    get_message_reply_inbox,
    get_public_message_by_id,
    get_public_message_by_public_id,
    get_reactions_summary,
    list_my_replies_for_message,
    list_public_categories,
    list_public_messages,
    register_message_view,
    suggest_recipients,
    toggle_message_reaction,
    verify_recovery_pin,
)
from app.giphy import is_allowed_giphy_url, search_gifs_paginated
from app.itunes import find_fresh_preview_url, search_songs_paginated
from app.security import (
    extract_sender_metadata,
    is_allowed_audio_preview_url,
    now_utc_naive,
    now_wita,
    parse_datetime_local_with_offset,
)

main_bp = Blueprint("main", __name__)


@main_bp.route("/")
def index():
    """Beranda berisi pesan terbaru dengan pagination, autocomplete, filter kategori, dan marquee preview."""
    search = (request.args.get("q") or "").strip()[:80]
    category = " ".join((request.args.get("kategori") or "").split()).lower()[:Config.MAX_CATEGORY_LENGTH]
    per_page = 10

    try:
        page = max(1, int(request.args.get("page") or 1))
    except ValueError:
        page = 1

    categories = list_public_categories()
    total_messages = count_public_messages(search=search, category=category)
    total_pages = max(1, (total_messages + per_page - 1) // per_page)
    if page > total_pages:
        page = total_pages

    messages = list_public_messages(search=search, category=category, page=page, per_page=per_page)
    recent_messages = list_public_messages(page=1, per_page=10)

    return render_template(
        "index.html",
        messages=messages,
        recent_messages=recent_messages,
        search=search,
        active_category=category,
        categories=categories,
        page=page,
        total_pages=total_pages,
        total_messages=total_messages,
        has_prev=page > 1,
        has_next=page < total_pages,
    )


@main_bp.route("/p/<string:public_id>")
def view_message(public_id: str):
    """Halaman khusus untuk membuka detail satu pesan secara langsung (ikut menghitung views dengan cooldown 3 menit)."""
    message = get_public_message_by_public_id(public_id)
    if not message:
        abort(404)

    meta = extract_sender_metadata(request)
    viewer_key = meta["sender_fingerprint"] or (session.get("replier_token") or "")
    if not message.get("is_locked"):
        view_res = register_message_view(message["public_id"], viewer_key, cooldown_seconds=180)
        if view_res is not None:
            message["views_count"] = view_res[0]

    reactions = (
        get_reactions_summary(message["id"], viewer_key)
        if not message.get("is_locked")
        else {"counts": {}, "mine": []}
    )

    replier_token = session.get("replier_token") or ""
    my_replies = (
        list_my_replies_for_message(message["id"], replier_token)
        if message.get("allow_replies") and not message.get("is_locked") and replier_token
        else []
    )
    share_url = url_for("main.view_message", public_id=message["public_id"], _external=True)
    return render_template(
        "message_detail.html",
        message=message,
        share_url=share_url,
        reactions=reactions,
        my_replies=my_replies,
        max_reply_length=Config.MAX_REPLY_LENGTH,
    )


@main_bp.route("/p/<string:public_id>/balas", methods=["POST"])
def post_reply(public_id: str):
    """Mengirim balasan anonim (bisa berkali-kali) untuk frekuensi yang mengaktifkan mode NGL."""
    content = (request.form.get("reply_content") or "").strip()
    if "replier_token" not in session or not session["replier_token"]:
        session["replier_token"] = secrets.token_urlsafe(16)
    replier_token = session["replier_token"]

    sender_meta = extract_sender_metadata(request)
    ok, feedback = create_reply(public_id, content, replier_token, sender_meta)
    flash(feedback, "success" if ok else "error")
    return redirect(url_for("main.view_message", public_id=public_id) + "#bagian-balasan")


@main_bp.route("/inbox")
def my_inboxes():
    """Halaman riwayat tautan inbox balasan yang tersimpan di browser + form pemulihan PIN."""
    return render_template("my_inboxes.html")


@main_bp.route("/p/<string:public_id>/pulihkan", methods=["GET", "POST"])
def recover_inbox(public_id: str):
    """Memulihkan akses inbox balasan menggunakan kode/PIN pemulihan opsional."""
    message = get_public_message_by_public_id(public_id)
    if not message or not message.get("allow_replies"):
        abort(404)

    if request.method == "POST":
        pin = (request.form.get("recovery_pin") or "").strip()
        token = verify_recovery_pin(public_id, pin)
        if token:
            flash("Inbox balasan berhasil dipulihkan.", "success")
            return redirect(
                url_for("main.view_reply_inbox", public_id=message["public_id"], reply_token=token)
            )
        flash("PIN pemulihan tidak cocok atau pesan ini tidak memakai PIN.", "error")
        return render_template("recover_inbox.html", message=message), 401

    return render_template("recover_inbox.html", message=message)


@main_bp.route("/p/<string:public_id>/balasan/<string:reply_token>")
def view_reply_inbox(public_id: str, reply_token: str):
    """Halaman rahasia milik pengirim untuk melihat & mengexport semua balasan untuk pesannya."""
    message, replies = get_message_reply_inbox(public_id, reply_token)
    if not message:
        abort(404)

    share_url = url_for("main.view_message", public_id=message["public_id"], _external=True)
    inbox_url = url_for(
        "main.view_reply_inbox",
        public_id=message["public_id"],
        reply_token=reply_token,
        _external=True,
    )
    return render_template(
        "reply_inbox.html",
        message=message,
        replies=replies,
        share_url=share_url,
        inbox_url=inbox_url,
    )


@main_bp.route("/api/messages/<string:public_id>/react", methods=["POST"])
def api_react_message(public_id: str):
    """Toggle salah satu dari 6 reaction SVG bertema 00.00 Hz pada pesan terbuka."""
    body = request.get_json(silent=True) or {}
    reaction_key = (body.get("reaction") or request.form.get("reaction") or "").strip().lower()
    meta = extract_sender_metadata(request)
    reactor_key = meta["sender_fingerprint"] or (session.get("replier_token") or "")
    result = toggle_message_reaction(public_id, reaction_key, reactor_key)
    if result is None:
        return jsonify({"error": "Reaction tidak valid atau pesan tidak tersedia."}), 400
    return jsonify(result)


@main_bp.route("/api/messages/<string:public_id>/view", methods=["POST"])
def api_register_view(public_id: str):
    """Mencatat 1 view unik per pengunjung per 3 menit saat tombol mata diklik."""
    meta = extract_sender_metadata(request)
    viewer_key = meta["sender_fingerprint"] or (session.get("replier_token") or "")
    result = register_message_view(public_id, viewer_key, cooldown_seconds=180)
    if result is None:
        return jsonify({"error": "Pesan tidak ditemukan."}), 404
    views_count, incremented = result
    return jsonify({"views_count": views_count, "incremented": incremented})


@main_bp.route("/kirim", methods=["GET", "POST"])
def send_message():
    """Halaman kirim pesan anonim dengan field fleksibel, kategori list + custom, dan pencarian lagu."""
    min_wita = (now_wita() + timedelta(minutes=2)).strftime("%Y-%m-%dT%H:%M")
    categories = list_public_categories()

    if request.method == "GET":
        return render_template(
            "send.html",
            categories=categories,
            min_wita=min_wita,
            form_data={},
        )

    recipient_name = (request.form.get("recipient_name") or "").strip()
    content = (request.form.get("content") or "").strip()
    selected_category = (request.form.get("category") or "").strip().lower()
    custom_category = " ".join((request.form.get("custom_category") or "").split())

    if selected_category == "__custom__":
        final_category = custom_category.lower()
    else:
        final_category = selected_category

    song_track_id = (request.form.get("song_track_id") or "").strip()[:64]
    song_title = (request.form.get("song_title") or "").strip()[:255]
    song_artist = (request.form.get("song_artist") or "").strip()[:255]
    song_artwork = (request.form.get("song_artwork") or "").strip()[:500]
    song_preview_url = (request.form.get("song_preview_url") or "").strip()[:500]
    song_apple_url = (request.form.get("song_apple_url") or "").strip()[:500]
    song_explicit = request.form.get("song_explicit") == "1"
    try:
        song_clip_start = max(0.0, min(25.0, float(request.form.get("song_clip_start") or 0)))
    except ValueError:
        song_clip_start = 0.0
    try:
        song_clip_duration = max(5.0, min(30.0, float(request.form.get("song_clip_duration") or 30)))
    except ValueError:
        song_clip_duration = 30.0
    if song_clip_start + song_clip_duration > 30.0:
        song_clip_duration = max(5.0, 30.0 - song_clip_start)

    gif_url = (request.form.get("gif_url") or "").strip()[:500]
    gif_title = (request.form.get("gif_title") or "").strip()[:120]
    if gif_url and not is_allowed_giphy_url(gif_url):
        gif_url = ""
        gif_title = ""

    allow_replies = request.form.get("allow_replies") == "on"
    recovery_pin = (request.form.get("recovery_pin") or "").strip()[:60]
    is_concealed = request.form.get("is_concealed") == "on"
    enable_capsule = request.form.get("enable_capsule") == "on"
    unlock_at_raw = (request.form.get("unlock_at") or "").strip()
    tz_offset_minutes = (request.form.get("tz_offset_minutes") or "").strip()

    form_data = {
        "recipient_name": recipient_name,
        "content": content,
        "category": selected_category,
        "custom_category": custom_category,
        "song_track_id": song_track_id,
        "song_title": song_title,
        "song_artist": song_artist,
        "song_artwork": song_artwork,
        "song_preview_url": song_preview_url,
        "song_apple_url": song_apple_url,
        "song_explicit": "1" if song_explicit else "0",
        "song_clip_start": str(int(round(song_clip_start))),
        "song_clip_duration": str(int(round(song_clip_duration))),
        "gif_url": gif_url,
        "gif_title": gif_title,
        "allow_replies": allow_replies,
        "is_concealed": is_concealed,
        "enable_capsule": enable_capsule,
        "unlock_at": unlock_at_raw,
        "tz_offset_minutes": tz_offset_minutes,
    }

    errors: list[str] = []

    # Aturan fleksibel: semua field opsional, kecuali:
    # - minimal salah satu dari nama penerima, isi pesan, atau GIF harus diisi
    # - jika nama penerima kosong, isi pesan atau GIF wajib diisi (tidak boleh hanya musik)
    if not recipient_name and not content and not gif_url:
        if song_title or song_artist:
            errors.append("Jika nama penerima kosong, isi pesan atau pilih GIF terlebih dahulu (tidak boleh hanya musik).")
        else:
            errors.append("Isi minimal nama penerima, isi pesan, atau pilih GIF.")

    if len(recipient_name) > Config.MAX_RECIPIENT_LENGTH:
        errors.append(f"Nama penerima maksimal {Config.MAX_RECIPIENT_LENGTH} karakter.")

    if len(content) > Config.MAX_MESSAGE_LENGTH:
        errors.append(f"Isi pesan maksimal {Config.MAX_MESSAGE_LENGTH} karakter.")

    if selected_category == "__custom__" and final_category:
        if len(final_category) < 2:
            errors.append("Kategori custom minimal 2 karakter.")
        elif len(final_category) > Config.MAX_CATEGORY_LENGTH:
            errors.append(f"Nama kategori maksimal {Config.MAX_CATEGORY_LENGTH} karakter.")
    elif final_category and len(final_category) > Config.MAX_CATEGORY_LENGTH:
        errors.append(f"Nama kategori maksimal {Config.MAX_CATEGORY_LENGTH} karakter.")

    unlock_at_utc = None
    if enable_capsule:
        if not unlock_at_raw:
            errors.append("Tentukan tanggal dan jam buka pesan.")
        else:
            try:
                unlock_at_utc = parse_datetime_local_with_offset(unlock_at_raw, tz_offset_minutes)
                if unlock_at_utc <= now_utc_naive():
                    errors.append("Waktu buka harus lebih besar dari waktu saat ini.")
            except ValueError:
                errors.append("Format tanggal dan jam tidak valid.")

    if errors:
        for msg in errors:
            flash(msg, "error")
        return (
            render_template(
                "send.html",
                categories=categories,
                min_wita=min_wita,
                form_data=form_data,
            ),
            400,
        )

    # Jika pengguna hanya memilih judul atau artis tanpa pasangan lengkap, kosongkan
    if not (song_title and song_artist):
        song_track_id = ""
        song_title = ""
        song_artist = ""
        song_artwork = ""
        song_preview_url = ""
        song_apple_url = ""

    sender_meta = extract_sender_metadata(request)
    reply_token = secrets.token_urlsafe(18) if allow_replies else ""
    public_id = create_message(
        recipient_name=recipient_name,
        content=content,
        category=final_category,
        song_track_id=song_track_id,
        song_title=song_title,
        song_artist=song_artist,
        song_artwork=song_artwork,
        song_preview_url=song_preview_url,
        song_apple_url=song_apple_url,
        song_explicit=song_explicit,
        song_clip_start=song_clip_start,
        song_clip_duration=song_clip_duration,
        gif_url=gif_url,
        gif_title=gif_title,
        sender_ip=sender_meta["sender_ip"],
        sender_user_agent=sender_meta["sender_user_agent"],
        sender_browser=sender_meta["sender_browser"],
        sender_language=sender_meta["sender_language"],
        sender_fingerprint=sender_meta["sender_fingerprint"],
        allow_replies=allow_replies,
        is_concealed=is_concealed,
        reply_token=reply_token,
        recovery_pin=recovery_pin,
        unlock_at=unlock_at_utc,
    )

    if allow_replies and reply_token:
        flash(
            "Pesan terkirim. Simpan tautan ini untuk membaca dan mengunduh balasan.",
            "success",
        )
        return redirect(
            url_for("main.view_reply_inbox", public_id=public_id, reply_token=reply_token)
        )

    if unlock_at_utc is not None:
        flash(
            "Pesan terjadwal berhasil disimpan dan akan terbuka otomatis pada waktunya.",
            "success",
        )
    else:
        flash("Pesan berhasil dikirim.", "success")

    return redirect(url_for("main.index"))


@main_bp.route("/api/songs/search")
def api_search_songs():
    """Proxy pencarian lagu (Deezer utama + fallback iTunes) dengan pagination."""
    query = (request.args.get("q") or "").strip()
    if len(query) < 2:
        return jsonify({"results": [], "page": 1, "limit": 10, "total": 0, "hasMore": False})

    try:
        page = int(request.args.get("page") or 1)
    except ValueError:
        page = 1

    try:
        limit = int(request.args.get("limit") or 10)
    except ValueError:
        limit = 10

    source = (request.args.get("source") or "auto").strip().lower()

    try:
        payload = search_songs_paginated(query, page=page, limit=limit, source=source)
        return jsonify(payload)
    except requests.RequestException:
        return (
            jsonify(
                {
                    "results": [],
                    "page": page,
                    "limit": limit,
                    "total": 0,
                    "hasMore": False,
                    "error": "Gagal terhubung ke layanan pencarian lagu. Coba lagi sebentar.",
                }
            ),
            502,
        )


@main_bp.route("/api/gifs/search")
def api_search_gifs():
    """Proxy pencarian GIF GIPHY dengan pagination aman."""
    query = (request.args.get("q") or "").strip()
    if len(query) < 2:
        return jsonify({"results": [], "page": 1, "limit": 12, "total": 0, "hasMore": False})

    try:
        page = int(request.args.get("page") or 1)
    except ValueError:
        page = 1

    try:
        limit = int(request.args.get("limit") or 12)
    except ValueError:
        limit = 12

    try:
        payload = search_gifs_paginated(query, page=page, limit=limit)
        return jsonify(payload)
    except RuntimeError as exc:
        return jsonify({"results": [], "page": page, "limit": limit, "total": 0, "hasMore": False, "error": str(exc)}), 503
    except requests.RequestException:
        return (
            jsonify(
                {
                    "results": [],
                    "page": page,
                    "limit": limit,
                    "total": 0,
                    "hasMore": False,
                    "error": "Gagal terhubung ke layanan GIPHY. Coba lagi sebentar.",
                }
            ),
            502,
        )


@main_bp.route("/api/gif-proxy")
def api_gif_proxy():
    """Proxy gambar GIF same-origin khusus domain resmi GIPHY agar bisa dirender ke PNG tanpa error CORS."""
    target_url = (request.args.get("url") or "").strip()
    if not is_allowed_giphy_url(target_url):
        return jsonify({"error": "URL GIF tidak diizinkan."}), 400

    try:
        upstream = requests.get(
            target_url,
            headers={"User-Agent": "0000hz-gif-proxy/1.0"},
            stream=True,
            timeout=10,
        )
    except requests.RequestException:
        return jsonify({"error": "Gagal memuat GIF."}), 502

    if upstream.status_code != 200:
        upstream.close()
        return jsonify({"error": "GIF tidak tersedia."}), upstream.status_code

    content_type = (upstream.headers.get("Content-Type") or "image/gif").split(";")[0].strip().lower()
    if not content_type.startswith("image/"):
        upstream.close()
        return jsonify({"error": "Konten bukan gambar yang valid."}), 400

    def generate():
        try:
            for chunk in upstream.iter_content(chunk_size=16384):
                if chunk:
                    yield chunk
        finally:
            upstream.close()

    return Response(
        stream_with_context(generate()),
        status=200,
        content_type=content_type,
        headers={"Cache-Control": "public, max-age=86400"},
    )


@main_bp.route("/api/recipients/suggest")
def api_suggest_recipients():
    """Autocomplete nama penerima untuk kolom pencarian beranda."""
    query = (request.args.get("q") or "").strip()[:80]
    try:
        limit = int(request.args.get("limit") or 8)
    except ValueError:
        limit = 8
    suggestions = suggest_recipients(query=query, limit=limit)
    return jsonify({"suggestions": suggestions})


@main_bp.route("/api/audio-proxy")
def api_audio_proxy():
    """Proxy stream audio preview same-origin (iTunes/Deezer) dengan auto-refresh jika kena 403/expired."""
    target_url = (request.args.get("url") or "").strip()
    fallback_title = (request.args.get("title") or "").strip()[:120]
    fallback_artist = (request.args.get("artist") or "").strip()[:120]

    if not is_allowed_audio_preview_url(target_url):
        return jsonify({"error": "URL audio tidak diizinkan."}), 400

    upstream_headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
        ),
        "Accept": "audio/*,*/*;q=0.9",
    }
    range_header = request.headers.get("Range")
    if range_header:
        upstream_headers["Range"] = range_header

    try:
        upstream = requests.get(
            target_url,
            headers=upstream_headers,
            stream=True,
            timeout=10,
        )
    except requests.RequestException:
        upstream = None

    # Auto-refresh ke URL preview iTunes permanen bila link lama (mis. Deezer) 403/404/410
    if (upstream is None or upstream.status_code in (403, 404, 410)) and (fallback_title or fallback_artist):
        if upstream is not None:
            upstream.close()
        fresh_url = find_fresh_preview_url(fallback_title, fallback_artist)
        if fresh_url and is_allowed_audio_preview_url(fresh_url):
            try:
                upstream = requests.get(
                    fresh_url,
                    headers=upstream_headers,
                    stream=True,
                    timeout=10,
                )
            except requests.RequestException:
                upstream = None

    if upstream is None:
        return jsonify({"error": "Gagal memuat audio preview."}), 502

    if upstream.status_code not in (200, 206):
        status_code = upstream.status_code
        upstream.close()
        return jsonify({"error": "Audio preview tidak tersedia."}), status_code

    def generate():
        try:
            for chunk in upstream.iter_content(chunk_size=16384):
                if chunk:
                    yield chunk
        finally:
            upstream.close()

    resp_headers = {
        "Accept-Ranges": upstream.headers.get("Accept-Ranges", "bytes"),
        "Cache-Control": "public, max-age=3600",
    }
    for key in ("Content-Length", "Content-Range"):
        if key in upstream.headers:
            resp_headers[key] = upstream.headers[key]

    content_type = upstream.headers.get("Content-Type", "audio/mp4")
    return Response(
        stream_with_context(generate()),
        status=upstream.status_code,
        content_type=content_type,
        headers=resp_headers,
    )


@main_bp.route("/api/messages/<string:identifier>")
def api_get_message(identifier: str):
    """Mengambil detail satu pesan berdasarkan public_id (atau ID numerik untuk kompatibilitas)."""
    cleaned = (identifier or "").strip()
    message = get_public_message_by_public_id(cleaned)
    if not message and cleaned.isdigit():
        message = get_public_message_by_id(int(cleaned))
    if not message:
        return jsonify({"error": "Pesan tidak ditemukan."}), 404
    return jsonify({"message": message})


@main_bp.route("/health")
def health():
    """Endpoint sederhana untuk memeriksa status aplikasi."""
    return jsonify({"status": "ok", "service": "00.00 Hz"})
