"""Rute admin: login (owner .env / multi-admin DB), moderasi pesan, dan kelola akun admin."""

from flask import (
    Blueprint,
    current_app,
    flash,
    redirect,
    render_template,
    request,
    session,
    url_for,
)

from app.db import (
    create_admin_account,
    delete_admin_account,
    delete_message,
    list_admins,
    list_all_messages_for_admin,
    list_public_categories,
    regenerate_reply_token,
    toggle_message_visibility,
    verify_db_admin,
)
from app.security import admin_required, verify_admin_password

admin_bp = Blueprint("admin", __name__, url_prefix="/admin")


@admin_bp.route("/login", methods=["GET", "POST"])
def login():
    """Halaman masuk admin menggunakan ADMIN_PASSWORD (.env) atau akun admin tambahan di database."""
    if session.get("is_admin"):
        return redirect(url_for("admin.dashboard"))

    if request.method == "POST":
        username = (request.form.get("username") or "").strip().lower()
        password = request.form.get("password") or ""
        expected = current_app.config.get("ADMIN_PASSWORD", "")

        # 1. Jika username diisi (bukan owner), verifikasi ke tabel admins di database
        if username and username != "owner":
            matched = verify_db_admin(username, password)
            if matched:
                session.clear()
                session["is_admin"] = True
                session["admin_username"] = matched
                flash(f"Berhasil masuk sebagai admin '{matched}'.", "success")
                return redirect(url_for("admin.dashboard"))
            flash("Username atau kata sandi admin salah.", "error")
            return render_template("admin_login.html"), 401

        # 2. Default / owner: verifikasi ke ADMIN_PASSWORD dari environment variable
        if not expected:
            flash("ADMIN_PASSWORD belum dikonfigurasi pada file .env.", "error")
            return render_template("admin_login.html"), 500

        if verify_admin_password(password, expected):
            session.clear()
            session["is_admin"] = True
            session["admin_username"] = "owner"
            flash("Berhasil masuk ke panel admin.", "success")
            return redirect(url_for("admin.dashboard"))

        flash("Kata sandi admin salah. Silakan coba lagi.", "error")
        return render_template("admin_login.html"), 401

    return render_template("admin_login.html")


@admin_bp.route("/")
@admin_required
def dashboard():
    """Panel moderasi pesan (dengan search + filter status/kategori) & pengelolaan akun admin."""
    search = (request.args.get("q") or "").strip()[:80]
    status = (request.args.get("status") or "").strip().lower()
    category = (request.args.get("kategori") or "").strip().lower()

    all_messages = list_all_messages_for_admin()
    messages = list_all_messages_for_admin(search=search, status=status, category=category)
    categories = list_public_categories()
    admins = list_admins()
    total = len(all_messages)
    hidden_count = sum(1 for m in all_messages if m["is_hidden"])
    locked_count = sum(1 for m in all_messages if m["is_locked"])
    return render_template(
        "admin.html",
        messages=messages,
        categories=categories,
        admins=admins,
        search=search,
        active_status=status,
        active_category=category,
        current_admin=session.get("admin_username", "owner"),
        stats={
            "total": total,
            "visible": total - hidden_count,
            "hidden": hidden_count,
            "locked": locked_count,
        },
    )


@admin_bp.route("/admins/tambah", methods=["POST"])
@admin_required
def add_admin():
    """Menambahkan akun admin baru ke database."""
    username = (request.form.get("username") or "").strip().lower()
    password = request.form.get("password") or ""
    creator = session.get("admin_username", "owner")

    ok, msg = create_admin_account(username, password, created_by=creator)
    flash(msg, "success" if ok else "error")
    return redirect(url_for("admin.dashboard"))


@admin_bp.route("/admins/<int:admin_id>/hapus", methods=["POST"])
@admin_required
def remove_admin(admin_id: int):
    """Menghapus akun admin tambahan."""
    deleted = delete_admin_account(admin_id)
    if deleted:
        flash("Akun admin berhasil dihapus.", "success")
    else:
        flash("Akun admin tidak ditemukan.", "error")
    return redirect(url_for("admin.dashboard"))


@admin_bp.route("/pesan/<int:message_id>/reset-inbox", methods=["POST"])
@admin_required
def reset_message_inbox(message_id: int):
    """Membuat ulang tautan rahasia inbox balasan untuk membantu pengirim yang kehilangan link."""
    new_tok = regenerate_reply_token(message_id)
    if new_tok:
        flash("Tautan inbox balasan berhasil diperbarui. Salin tautan baru dari baris pesan.", "success")
    else:
        flash("Pesan tidak ditemukan.", "error")
    return redirect(url_for("admin.dashboard"))


@admin_bp.route("/pesan/<int:message_id>/sembunyikan", methods=["POST"])
@admin_required
def toggle_hide(message_id: int):
    """Menyembunyikan atau menampilkan kembali sebuah pesan."""
    new_hidden_state = toggle_message_visibility(message_id)
    if new_hidden_state is None:
        flash("Pesan tidak ditemukan.", "error")
    elif new_hidden_state:
        flash(f"Pesan #{message_id} telah disembunyikan dari beranda.", "success")
    else:
        flash(f"Pesan #{message_id} ditampilkan kembali di beranda.", "success")
    return redirect(url_for("admin.dashboard"))


@admin_bp.route("/pesan/<int:message_id>/hapus", methods=["POST"])
@admin_required
def remove_message(message_id: int):
    """Menghapus pesan secara permanen dari database."""
    deleted = delete_message(message_id)
    if deleted:
        flash(f"Pesan #{message_id} telah dihapus permanen.", "success")
    else:
        flash("Pesan tidak ditemukan.", "error")
    return redirect(url_for("admin.dashboard"))


@admin_bp.route("/logout", methods=["POST"])
@admin_required
def logout():
    """Mengakhiri sesi admin."""
    session.clear()
    flash("Kamu telah keluar dari panel admin.", "success")
    return redirect(url_for("admin.login"))
