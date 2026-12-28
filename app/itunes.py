"""Integrasi pencarian lagu (Deezer API utama dengan pagination + fallback iTunes) dan pembentuk tautan platform musik."""

from urllib.parse import quote, quote_plus
import requests

from app.security import sanitize_http_url

DEEZER_SEARCH_URL = "https://api.deezer.com/search"
ITUNES_SEARCH_URL = "https://itunes.apple.com/search"
REQUEST_TIMEOUT_SECONDS = 8


def build_music_links(title: str, artist: str, apple_url: str = "") -> dict[str, str]:
    """Membentuk tautan Apple Music, Spotify, dan YT Music dengan URL-encode."""
    search_term = f"{(title or '').strip()} {(artist or '').strip()}".strip()
    encoded_spotify = quote(search_term, safe="")
    encoded_yt = quote_plus(search_term)
    encoded_apple = quote(search_term, safe="")

    resolved_apple = sanitize_http_url(apple_url)
    if not resolved_apple and search_term:
        resolved_apple = f"https://music.apple.com/id/search?term={encoded_apple}"

    return {
        "apple_music_url": resolved_apple,
        "spotify_url": f"https://open.spotify.com/search/{encoded_spotify}" if search_term else "",
        "yt_music_url": f"https://music.youtube.com/search?q={encoded_yt}" if search_term else "",
    }


def _upgrade_artwork(url: str) -> str:
    """Meningkatkan resolusi sampul iTunes dari 100x100 ke 300x300 bila tersedia."""
    safe_url = sanitize_http_url(url)
    if not safe_url:
        return ""
    return safe_url.replace("100x100bb", "300x300bb")


def _search_deezer(query: str, page: int, limit: int) -> dict:
    """Mencari lagu melalui Deezer Public Search API dengan pagination akurat."""
    offset = (page - 1) * limit
    params = {
        "q": query[:100],
        "index": offset,
        "limit": limit,
    }
    response = requests.get(
        DEEZER_SEARCH_URL,
        params=params,
        timeout=REQUEST_TIMEOUT_SECONDS,
        headers={"Accept": "application/json"},
    )
    response.raise_for_status()
    payload = response.json()

    if "error" in payload and not payload.get("data"):
        raise requests.RequestException(str(payload["error"].get("message", "Deezer error")))

    total = int(payload.get("total") or 0)
    results = []
    for item in payload.get("data", []):
        title = (item.get("title") or "").strip()
        artist_obj = item.get("artist") or {}
        artist = (artist_obj.get("name") or "").strip()
        if not title or not artist:
            continue

        album_obj = item.get("album") or {}
        artwork = sanitize_http_url(
            album_obj.get("cover_medium") or album_obj.get("cover") or ""
        )
        preview_url = sanitize_http_url(item.get("preview") or "")
        links = build_music_links(title, artist, "")
        results.append({
            "trackId": f"dz-{item.get('id') or ''}",
            "title": title,
            "artist": artist,
            "album": (album_obj.get("title") or "").strip(),
            "artwork": artwork,
            "previewUrl": preview_url,
            "audioProxyUrl": (
                f"/api/audio-proxy?url={quote(preview_url, safe='')}"
                f"&title={quote(title, safe='')}&artist={quote(artist, safe='')}"
                if preview_url
                else ""
            ),
            "appleMusicUrl": links["apple_music_url"],
            "spotifyUrl": links["spotify_url"],
            "ytMusicUrl": links["yt_music_url"],
            "explicit": bool(item.get("explicit_lyrics")),
            "source": "deezer",
        })

    has_more = bool(payload.get("next")) or (offset + len(results) < total)
    return {
        "results": results,
        "page": page,
        "limit": limit,
        "total": total,
        "hasMore": has_more,
        "source": "deezer",
    }


def _search_itunes(query: str, page: int, limit: int) -> dict:
    """Mencari lagu melalui iTunes Search API (fallback dengan pagination lokal)."""
    fetch_limit = min(200, max(limit * page + limit, 40))
    params = {
        "term": query[:100],
        "country": "ID",
        "entity": "song",
        "limit": fetch_limit,
    }

    response = requests.get(
        ITUNES_SEARCH_URL,
        params=params,
        timeout=REQUEST_TIMEOUT_SECONDS,
        headers={"Accept": "application/json"},
    )
    response.raise_for_status()
    payload = response.json()

    all_items = []
    for item in payload.get("results", []):
        title = (item.get("trackName") or "").strip()
        artist = (item.get("artistName") or "").strip()
        if not title or not artist:
            continue

        preview_url = sanitize_http_url(item.get("previewUrl") or "")
        links = build_music_links(title, artist, item.get("trackViewUrl") or "")
        all_items.append({
            "trackId": str(item.get("trackId") or ""),
            "title": title,
            "artist": artist,
            "album": (item.get("collectionName") or "").strip(),
            "artwork": _upgrade_artwork(item.get("artworkUrl100") or ""),
            "previewUrl": preview_url,
            "audioProxyUrl": (
                f"/api/audio-proxy?url={quote(preview_url, safe='')}"
                f"&title={quote(title, safe='')}&artist={quote(artist, safe='')}"
                if preview_url
                else ""
            ),
            "appleMusicUrl": links["apple_music_url"],
            "spotifyUrl": links["spotify_url"],
            "ytMusicUrl": links["yt_music_url"],
            "explicit": (item.get("trackExplicitness") or "").lower() == "explicit",
            "source": "itunes",
        })

    total = len(all_items)
    offset = (page - 1) * limit
    page_items = all_items[offset:offset + limit]
    return {
        "results": page_items,
        "page": page,
        "limit": limit,
        "total": total,
        "hasMore": offset + len(page_items) < total,
        "source": "itunes",
    }


def find_fresh_preview_url(title: str, artist: str) -> str:
    """Mencari URL preview permanen terbaru dari iTunes untuk mengganti link 403/kedaluwarsa."""
    term = f"{(title or '').strip()} {(artist or '').strip()}".strip()
    if len(term) < 2:
        return ""
    try:
        res = _search_itunes(term, page=1, limit=5)
        for item in res.get("results", []):
            p = (item.get("previewUrl") or "").strip()
            if p:
                return p
    except requests.RequestException:
        pass
    return ""


def search_songs_paginated(
    query: str,
    page: int = 1,
    limit: int = 10,
    source: str = "auto",
) -> dict:
    """Mencari lagu dengan pagination: utamakan iTunes (preview permanen bebas 403) + fallback Deezer."""
    cleaned = (query or "").strip()
    page = max(1, min(20, int(page or 1)))
    limit = max(1, min(20, int(limit or 10)))

    if len(cleaned) < 2:
        return {
            "results": [],
            "page": page,
            "limit": limit,
            "total": 0,
            "hasMore": False,
            "source": source,
        }

    preferred = (source or "auto").strip().lower()
    if preferred == "itunes":
        return _search_itunes(cleaned, page, limit)
    if preferred == "deezer":
        return _search_deezer(cleaned, page, limit)

    # Mode auto: utamakan iTunes agar preview URL permanen (tidak kena token kedaluwarsa / 403 Deezer)
    try:
        it = _search_itunes(cleaned, page, limit)
        if it["results"] or page > 1:
            return it
    except requests.RequestException:
        pass

    return _search_deezer(cleaned, page, limit)


def search_songs(query: str) -> list[dict[str, str]]:
    """Kompatibilitas lama: mengembalikan list hasil pencarian halaman pertama."""
    return search_songs_paginated(query, page=1, limit=10)["results"]
