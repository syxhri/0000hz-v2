"""Integrasi pencarian GIF melalui GIPHY API dengan pagination & sanitasi URL."""

from urllib.parse import quote
import requests

from app.config import Config
from app.security import sanitize_http_url

GIPHY_SEARCH_URL = "https://api.giphy.com/v1/gifs/search"
REQUEST_TIMEOUT_SECONDS = 8


def is_allowed_giphy_url(raw_url: str | None) -> bool:
    """Memastikan URL gambar GIF berasal dari domain resmi GIPHY."""
    safe_url = sanitize_http_url(raw_url)
    if not safe_url:
        return False
    from urllib.parse import urlparse
    parsed = urlparse(safe_url)
    host = (parsed.hostname or "").lower()
    return parsed.scheme == "https" and (host == "giphy.com" or host.endswith(".giphy.com"))


def search_gifs_paginated(query: str, page: int = 1, limit: int = 12) -> dict:
    """Mencari GIF di GIPHY API dengan pagination aman."""
    cleaned = (query or "").strip()
    page = max(1, min(20, int(page or 1)))
    limit = max(1, min(24, int(limit or 12)))

    if len(cleaned) < 2:
        return {"results": [], "page": page, "limit": limit, "total": 0, "hasMore": False}

    api_key = Config.GIPHY_API_KEY
    if not api_key:
        raise RuntimeError("GIPHY_API_KEY belum diatur di Environment Variables.")

    offset = (page - 1) * limit
    params = {
        "api_key": api_key,
        "q": cleaned[:80],
        "limit": limit,
        "offset": offset,
        "rating": "pg-13",
        "lang": "id",
    }

    response = requests.get(
        GIPHY_SEARCH_URL,
        params=params,
        timeout=REQUEST_TIMEOUT_SECONDS,
        headers={"Accept": "application/json"},
    )
    response.raise_for_status()
    payload = response.json()

    results = []
    for item in payload.get("data", []):
        images = item.get("images") or {}
        fixed = images.get("fixed_height") or images.get("downsized") or {}
        fixed_still = images.get("fixed_height_still") or images.get("original_still") or {}
        gif_url = sanitize_http_url(fixed.get("url") or "")
        still_url = sanitize_http_url(fixed_still.get("url") or gif_url)
        if not gif_url:
            continue

        results.append({
            "id": str(item.get("id") or ""),
            "title": (item.get("title") or "GIF").strip()[:120],
            "url": gif_url,
            "stillUrl": still_url,
            "proxyUrl": f"/api/gif-proxy?url={quote(gif_url, safe='')}",
            "stillProxyUrl": f"/api/gif-proxy?url={quote(still_url, safe='')}",
        })

    pagination = payload.get("pagination") or {}
    total = int(pagination.get("total_count") or 0)
    has_more = (offset + len(results)) < total
    return {
        "results": results,
        "page": page,
        "limit": limit,
        "total": total,
        "hasMore": has_more,
    }
