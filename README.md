# 00.00 Hz (Vercel + Supabase Edition)

> **frekuensi untuk yang tak sempat terucap**

Versi siap-deploy ke **Vercel** dengan database **PostgreSQL (Supabase)** dari aplikasi web **00.00 Hz** — tempat mengirim pesan anonim yang ditemani lagu, lengkap dengan **kapsul waktu (zona WITA)** dan **panel moderasi admin**.

> Skema tabel & 5 data contoh akan dibuat **otomatis sekali saja** pada request pertama setelah aplikasi terhubung ke Supabase, tanpa perlu import SQL manual.

---

## Teknologi

- **Backend**: Python, Flask, Jinja2 (Vercel Serverless Functions via `api/index.py`)
- **Frontend**: HTML5, Vanilla CSS, Vanilla JavaScript
- **Database**: PostgreSQL / Supabase (`psycopg2-binary`, otomatis SSL & normalisasi parameter pooler)
- **Keamanan**: Query berparameter, autoescaping Jinja2, sanitasi URL, CSRF (`Flask-WTF`), `hmac.compare_digest` untuk login admin

---

## Cara Deploy ke Vercel + Supabase (Gratis)

### 1. Import Repo ke Vercel
1. Buka [vercel.com/new](https://vercel.com/new) dan login.
2. Pilih repository **`syxhri/0000hz-v2`**.
3. Biarkan pengaturan build default (**Framework Preset: Other**).
4. Tambahkan sementara 2 Environment Variables wajib di bawah ini (atau setelah Supabase terpasang):
   - `SECRET_KEY` = string acak panjang (contoh: hasil `python -c "import secrets; print(secrets.token_hex(32))"`)
   - `ADMIN_PASSWORD` = kata sandi untuk login `/admin`
5. Klik **Deploy**. *(Deploy pertama bisa error dulu sebelum Supabase dihubungkan — lanjut ke langkah 2.)*

### 2. Hubungkan Integrasi Supabase (Free Tier) di Vercel
1. Di dashboard project Vercel kamu, buka tab **Storage**.
2. Klik **Create Database** (atau **Browse Marketplace** / **Integrations**) → pilih **Supabase**.
3. Pilih paket **Free** → buat project Supabase baru (pilih region terdekat, misalnya **Singapore / `ap-southeast-1`**).
4. Sambungkan database tersebut ke project Vercel (`0000hz-v2`) untuk environment **Production**, **Preview**, dan **Development**.
5. Vercel akan otomatis mengisi environment variable koneksi database seperti `POSTGRES_URL` / `DATABASE_URL` di project kamu.

> **Tips koneksi:** Pastikan URL yang dipakai adalah **Pooler URL** (IPv4, port `6543` atau `5432` dengan host `*.pooler.supabase.com`). Aplikasi ini otomatis menambahkan `sslmode=require` dan membersihkan parameter khusus pooler seperti `?supa=...` agar kompatibel dengan `psycopg2`.

### 3. Pastikan Environment Variables Lengkap & Redeploy
Buka **Settings → Environment Variables** di project Vercel dan pastikan ada:
- `SECRET_KEY`
- `ADMIN_PASSWORD`
- `POSTGRES_URL` atau `DATABASE_URL` *(otomatis terisi oleh integrasi Supabase)*

Lalu buka tab **Deployments** → klik menu `...` pada deployment terbaru → pilih **Redeploy**.

### 4. Buka Aplikasi
- Beranda: `https://<domain-kamu>.vercel.app/`
- Kirim Pesan: `https://<domain-kamu>.vercel.app/kirim`
- Panel Admin: `https://<domain-kamu>.vercel.app/admin`

Saat pertama kali dibuka, aplikasi otomatis membuat tabel `app_meta` dan `messages` di Supabase serta mengisi 5 data contoh tanpa duplikat.

---

## Catatan Supabase Free Tier
- Project Supabase gratis akan otomatis **pause** jika tidak ada aktivitas selama ±7 hari. Jika suatu saat muncul error koneksi DB, cukup klik **Restore project** di dashboard Supabase.

---

## Menjalankan Secara Lokal

```bash
pip install -r requirements.txt
cp .env.example .env
# Isi SECRET_KEY, ADMIN_PASSWORD, dan DATABASE_URL
python wsgi.py
```

Buka `http://localhost:8000`.

---

## Kontributor

- [@syxhri](https://github.com/syxhri)
- [@ejejexx](https://github.com/ejejexx)
