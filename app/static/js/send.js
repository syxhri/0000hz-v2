/**
 * 00.00 Hz — Skrip halaman Kirim Pesan:
 * 1. Penghitung karakter (maks 500)
 * 2. Pencarian lagu Deezer (fallback iTunes) melalui backend dengan pagination
 * 3. Pemilihan kategori via dropdown list + opsi kategori custom
 * 4. Validasi fleksibel: semua opsional kecuali minimal nama penerima atau isi pesan
 *    (bila nama penerima kosong, isi pesan WAJIB diisi)
 * 5. Toggle jadwal buka (otomatis sesuai zona waktu perangkat)
 */

(function () {
    "use strict";

    const SVG_PLAY =
        '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>';

    // =========================================================================
    // 1. Penghitung Karakter Isi Pesan & Status Wajib Dinamis
    // =========================================================================
    const recipientEl = document.getElementById("recipient_name");
    const contentEl = document.getElementById("content");
    const counterEl = document.getElementById("char-counter");
    const contentReqLabel = document.getElementById("content-req-label");
    const inlineErrorEl = document.getElementById("form-inline-error");

    function updateCounter() {
        if (!contentEl || !counterEl) return;
        const len = contentEl.value.length;
        counterEl.textContent = len + " / 1500";
        counterEl.classList.toggle("is-warn", len >= 1350 && len < 1500);
        counterEl.classList.toggle("is-limit", len >= 1500);
    }

    function syncOptionalHints() {
        if (!contentReqLabel || !recipientEl) return;
        const hasRecipient = recipientEl.value.trim().length > 0;
        contentReqLabel.textContent = hasRecipient ? "OPSIONAL" : "WAJIB JIKA NAMA KOSONG";
        contentReqLabel.classList.toggle("is-active-req", !hasRecipient);
    }

    if (contentEl) {
        updateCounter();
        contentEl.addEventListener("input", updateCounter);
    }
    if (recipientEl) {
        syncOptionalHints();
        recipientEl.addEventListener("input", syncOptionalHints);
    }

    // =========================================================================
    // 2. Pencarian Lagu dengan Pagination (Deezer + Fallback iTunes)
    // =========================================================================
    const searchInput = document.getElementById("song-search-input");
    const statusEl = document.getElementById("song-search-status");
    const resultsList = document.getElementById("song-results-list");
    const paginationEl = document.getElementById("song-pagination");
    const prevBtn = document.getElementById("song-prev-btn");
    const nextBtn = document.getElementById("song-next-btn");
    const pageLabelEl = document.getElementById("song-page-label");

    const selectedBox = document.getElementById("selected-song-box");
    const selectedArtwork = document.getElementById("selected-song-artwork");
    const selectedTitle = document.getElementById("selected-song-title");
    const selectedArtist = document.getElementById("selected-song-artist");
    const clearSongBtn = document.getElementById("clear-song-btn");

    const hiddenTrackId = document.getElementById("song_track_id");
    const hiddenTitle = document.getElementById("song_title");
    const hiddenArtist = document.getElementById("song_artist");
    const hiddenArtwork = document.getElementById("song_artwork");
    const hiddenPreview = document.getElementById("song_preview_url");
    const hiddenApple = document.getElementById("song_apple_url");
    const hiddenExplicit = document.getElementById("song_explicit");
    const selectedExplicit = document.getElementById("selected-song-explicit");

    let debounceTimer = null;
    let activeAbortController = null;
    let currentQuery = "";
    let currentPage = 1;
    let currentHasMore = false;
    const PAGE_LIMIT = 10;

    function selectSong(song) {
        if (window.ZeroHzAudio) window.ZeroHzAudio.stop();

        hiddenTrackId.value = song.trackId || "";
        hiddenTitle.value = song.title || "";
        hiddenArtist.value = song.artist || "";
        hiddenArtwork.value = song.artwork || "";
        hiddenPreview.value = song.previewUrl || "";
        hiddenApple.value = song.appleMusicUrl || "";
        if (hiddenExplicit) hiddenExplicit.value = song.explicit ? "1" : "0";
        if (selectedExplicit) selectedExplicit.classList.toggle("is-hidden", !song.explicit);

        selectedTitle.textContent = song.title || "";
        selectedArtist.textContent = song.artist || "";
        if (song.artwork) {
            selectedArtwork.src = song.artwork;
            selectedArtwork.classList.remove("is-hidden");
        } else {
            selectedArtwork.removeAttribute("src");
            selectedArtwork.classList.add("is-hidden");
        }

        selectedBox.classList.remove("is-hidden");
        resultsList.replaceChildren();
        if (paginationEl) paginationEl.classList.add("is-hidden");
        statusEl.textContent = "Lagu dipilih.";
    }

    function clearSelectedSong() {
        hiddenTrackId.value = "";
        hiddenTitle.value = "";
        hiddenArtist.value = "";
        hiddenArtwork.value = "";
        hiddenPreview.value = "";
        hiddenApple.value = "";
        if (hiddenExplicit) hiddenExplicit.value = "0";
        if (selectedExplicit) selectedExplicit.classList.add("is-hidden");

        selectedBox.classList.add("is-hidden");
        statusEl.textContent = "";
        if (searchInput) searchInput.focus();
    }

    if (clearSongBtn) {
        clearSongBtn.addEventListener("click", clearSelectedSong);
    }

    function updatePaginationUI(page, hasMore, total) {
        if (!paginationEl || !prevBtn || !nextBtn || !pageLabelEl) return;
        currentPage = page;
        currentHasMore = Boolean(hasMore);

        const showNav = page > 1 || currentHasMore;
        paginationEl.classList.toggle("is-hidden", !showNav);
        prevBtn.disabled = page <= 1;
        nextBtn.disabled = !currentHasMore;
        const totalPages = total > 0 ? Math.max(page, Math.ceil(total / PAGE_LIMIT)) : null;
        pageLabelEl.textContent = totalPages ? "Hal. " + page + " / " + totalPages : "Hal. " + page;
    }

    function renderSongResults(songs, meta) {
        resultsList.replaceChildren();

        if (!songs || songs.length === 0) {
            statusEl.textContent = "Lagu tidak ditemukan. Coba kata kunci lain.";
            if (paginationEl) paginationEl.classList.add("is-hidden");
            return;
        }

        const totalText = meta && meta.total ? " dari " + meta.total : "";
        statusEl.textContent = "Menampilkan " + songs.length + totalText + " lagu:";

        songs.forEach(function (song, index) {
            const item = document.createElement("div");
            item.className = "song-result-item";
            item.style.setProperty("--item-index", String(index));
            item.setAttribute("role", "option");

            if (song.artwork) {
                const img = document.createElement("img");
                img.className = "song-cover";
                img.src = song.artwork;
                img.alt = "Sampul " + song.title;
                img.width = 52;
                img.height = 52;
                img.loading = "lazy";
                item.appendChild(img);
            } else {
                const fallback = document.createElement("div");
                fallback.className = "song-cover song-cover-fallback";
                const dot = document.createElement("span");
                dot.className = "vinyl-dot";
                fallback.appendChild(dot);
                item.appendChild(fallback);
            }

            const info = document.createElement("div");
            info.className = "song-info";

            const titleEl = document.createElement("p");
            titleEl.className = "song-title";
            const titleTextEl = document.createElement("span");
            titleTextEl.className = "song-title-text";
            titleTextEl.textContent = song.title;
            titleEl.appendChild(titleTextEl);
            if (song.explicit) {
                const exp = document.createElement("span");
                exp.className = "explicit-badge";
                exp.title = "Explicit";
                exp.textContent = "E";
                titleEl.appendChild(exp);
            }

            const artistEl = document.createElement("p");
            artistEl.className = "song-artist";
            artistEl.textContent = song.artist + (song.album ? " · " + song.album : "");

            info.appendChild(titleEl);
            info.appendChild(artistEl);
            item.appendChild(info);

            const actions = document.createElement("div");
            actions.className = "song-result-actions";

            if (song.previewUrl) {
                const previewBtn = document.createElement("button");
                previewBtn.type = "button";
                previewBtn.className = "preview-btn mono-text";
                previewBtn.setAttribute("data-preview-url", song.audioProxyUrl || song.previewUrl);
                previewBtn.setAttribute("data-fallback-url", song.previewUrl);
                previewBtn.setAttribute("data-song-title", song.title);
                previewBtn.setAttribute("aria-label", "Putar atau jeda preview " + song.title);

                const iconSpan = document.createElement("span");
                iconSpan.className = "preview-icon";
                iconSpan.innerHTML = SVG_PLAY;
                const lblSpan = document.createElement("span");
                lblSpan.className = "preview-label";
                lblSpan.textContent = "30 dtk";

                previewBtn.appendChild(iconSpan);
                previewBtn.appendChild(lblSpan);
                actions.appendChild(previewBtn);
            }

            const pickBtn = document.createElement("button");
            pickBtn.type = "button";
            pickBtn.className = "btn-pick-song";
            pickBtn.textContent = "Pilih";
            pickBtn.addEventListener("click", function () {
                selectSong(song);
            });
            actions.appendChild(pickBtn);

            item.appendChild(actions);
            resultsList.appendChild(item);
        });

        updatePaginationUI(meta.page || 1, meta.hasMore, meta.total || 0);
    }

    async function performSongSearch(query, page) {
        if (activeAbortController) {
            activeAbortController.abort();
        }
        activeAbortController = new AbortController();
        currentQuery = query;

        statusEl.textContent = "Mencari lagu...";
        statusEl.classList.add("is-loading");
        try {
            const resp = await fetch(
                "/api/songs/search?q=" +
                    encodeURIComponent(query) +
                    "&page=" +
                    encodeURIComponent(page) +
                    "&limit=" +
                    PAGE_LIMIT,
                {
                    signal: activeAbortController.signal,
                    headers: { Accept: "application/json" },
                }
            );
            const data = await resp.json();
            statusEl.classList.remove("is-loading");
            if (!resp.ok) {
                resultsList.replaceChildren();
                if (paginationEl) paginationEl.classList.add("is-hidden");
                statusEl.textContent = data.error || "Gagal mencari lagu. Coba lagi.";
                return;
            }
            renderSongResults(data.results || [], data);
        } catch (err) {
            if (err.name === "AbortError") return;
            statusEl.classList.remove("is-loading");
            resultsList.replaceChildren();
            if (paginationEl) paginationEl.classList.add("is-hidden");
            statusEl.textContent = "Tidak dapat terhubung ke server pencarian lagu.";
        }
    }

    if (searchInput) {
        searchInput.addEventListener("input", function () {
            const q = searchInput.value.trim();
            window.clearTimeout(debounceTimer);

            if (q.length < 2) {
                resultsList.replaceChildren();
                if (paginationEl) paginationEl.classList.add("is-hidden");
                statusEl.classList.remove("is-loading");
                statusEl.textContent = q.length === 1 ? "Ketik minimal 2 huruf..." : "";
                return;
            }

            debounceTimer = window.setTimeout(function () {
                performSongSearch(q, 1);
            }, 340);
        });
        searchInput.addEventListener("keydown", function (event) {
            if (event.key === "Enter" || event.keyCode === 13) {
                event.preventDefault();
                window.clearTimeout(debounceTimer);
                const q = searchInput.value.trim();
                if (q.length >= 2) {
                    performSongSearch(q, 1);
                } else {
                    statusEl.textContent = q.length === 1 ? "Ketik minimal 2 huruf..." : "";
                }
            }
        });
    }

    if (prevBtn) {
        prevBtn.addEventListener("click", function () {
            if (currentQuery && currentPage > 1) {
                performSongSearch(currentQuery, currentPage - 1);
            }
        });
    }
    if (nextBtn) {
        nextBtn.addEventListener("click", function () {
            if (currentQuery && currentHasMore) {
                performSongSearch(currentQuery, currentPage + 1);
            }
        });
    }

    // =========================================================================
    // 3. Toggle Jadwal Buka (Otomatis sesuai zona waktu pengunjung)
    // =========================================================================
    const capsuleCheckbox = document.getElementById("enable_capsule");
    const capsuleFields = document.getElementById("capsule-time-fields");
    const unlockAtInput = document.getElementById("unlock_at");
    const tzOffsetInput = document.getElementById("tz_offset_minutes");
    const sendLocalClock = document.getElementById("send-local-clock");

    function getLocalTzInfo() {
        const now = new Date();
        const offsetMin = now.getTimezoneOffset();
        const utcHours = -offsetMin / 60;
        const sign = utcHours >= 0 ? "+" : "-";
        const absHours = Math.abs(utcHours);
        const hPart = Math.floor(absHours);
        const mPart = Math.round((absHours - hPart) * 60);
        const utcLabel =
            "UTC" + sign + hPart + (mPart ? ":" + String(mPart).padStart(2, "0") : "");

        let shortName = utcLabel;
        if (offsetMin === -420) shortName = "WIB";
        else if (offsetMin === -480) shortName = "WITA";
        else if (offsetMin === -540) shortName = "WIT";
        return { offsetMin: offsetMin, shortName: shortName, utcLabel: utcLabel };
    }

    function toDatetimeLocalValue(dateObj) {
        const pad = function (n) {
            return String(n).padStart(2, "0");
        };
        return (
            dateObj.getFullYear() +
            "-" +
            pad(dateObj.getMonth() + 1) +
            "-" +
            pad(dateObj.getDate()) +
            "T" +
            pad(dateObj.getHours()) +
            ":" +
            pad(dateObj.getMinutes())
        );
    }

    function syncVisitorTimezoneOnSend() {
        const tz = getLocalTzInfo();
        if (tzOffsetInput) tzOffsetInput.value = String(tz.offsetMin);
        document.querySelectorAll(".js-tz-short").forEach(function (el) {
            el.textContent = tz.shortName;
        });
        document.querySelectorAll(".js-tz-label").forEach(function (el) {
            el.textContent =
                tz.shortName === tz.utcLabel
                    ? tz.utcLabel
                    : tz.shortName + " / " + tz.utcLabel;
        });
        if (unlockAtInput) {
            unlockAtInput.min = toDatetimeLocalValue(new Date(Date.now() + 2 * 60 * 1000));
        }
        if (sendLocalClock) {
            try {
                const formatted = new Intl.DateTimeFormat("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: false,
                }).format(new Date());
                sendLocalClock.textContent = formatted.replace(/\./g, ":") + " " + tz.shortName;
            } catch (_) {}
        }
    }

    syncVisitorTimezoneOnSend();
    if (sendLocalClock) {
        window.setInterval(syncVisitorTimezoneOnSend, 30000);
    }

    function syncCapsuleFields() {
        if (!capsuleCheckbox || !capsuleFields) return;
        const enabled = capsuleCheckbox.checked;
        capsuleFields.classList.toggle("is-open", enabled);
        if (unlockAtInput) unlockAtInput.required = enabled;
    }

    if (capsuleCheckbox) {
        syncCapsuleFields();
        capsuleCheckbox.addEventListener("change", syncCapsuleFields);
    }

    const allowRepliesCb = document.getElementById("allow_replies");
    const recoveryPinFields = document.getElementById("recovery-pin-fields");
    if (allowRepliesCb && recoveryPinFields) {
        const syncReplyPin = function () {
            recoveryPinFields.classList.toggle("is-open", allowRepliesCb.checked);
        };
        syncReplyPin();
        allowRepliesCb.addEventListener("change", syncReplyPin);
    }

    // =========================================================================
    // 4. Custom Dropdown Kategori + Opsi Custom
    // =========================================================================
    const categoryHidden = document.getElementById("category-hidden-input");
    const customCategoryWrap = document.getElementById("custom-category-wrap");
    const customCategoryInput = document.getElementById("custom_category");

    function syncCustomCategory(shouldFocus) {
        if (!categoryHidden || !customCategoryWrap || !customCategoryInput) return;
        const isCustom = categoryHidden.value === "__custom__";
        customCategoryWrap.classList.toggle("is-open", isCustom);
        customCategoryInput.required = isCustom;
        if (isCustom && shouldFocus) {
            window.setTimeout(function () {
                customCategoryInput.focus();
            }, 120);
        }
    }

    if (categoryHidden) {
        syncCustomCategory(false);
        categoryHidden.addEventListener("change", function () {
            syncCustomCategory(true);
        });
    }

    // =========================================================================
    // 4b. Pencarian GIF GIPHY (Debounce + Pagination)
    // =========================================================================
    const gifSearchInput = document.getElementById("gif-search-input");
    const gifStatusEl = document.getElementById("gif-search-status");
    const gifGridEl = document.getElementById("gif-results-grid");
    const gifPaginationEl = document.getElementById("gif-pagination");
    const gifPrevBtn = document.getElementById("gif-prev-btn");
    const gifNextBtn = document.getElementById("gif-next-btn");
    const gifPageLabelEl = document.getElementById("gif-page-label");
    const selectedGifBox = document.getElementById("selected-gif-box");
    const selectedGifImg = document.getElementById("selected-gif-img");
    const clearGifBtn = document.getElementById("clear-gif-btn");
    const hiddenGifUrl = document.getElementById("gif_url");
    const hiddenGifTitle = document.getElementById("gif_title");

    let gifDebounce = null;
    let gifAbort = null;
    let gifQuery = "";
    let gifPage = 1;
    let gifHasMore = false;
    const GIF_LIMIT = 12;

    function selectGif(gif) {
        if (hiddenGifUrl) hiddenGifUrl.value = gif.url || "";
        if (hiddenGifTitle) hiddenGifTitle.value = gif.title || "GIF";
        if (selectedGifImg) {
            selectedGifImg.src = gif.url || "";
            selectedGifImg.alt = gif.title || "GIF terpilih";
        }
        if (selectedGifBox) selectedGifBox.classList.remove("is-hidden");
        if (gifGridEl) gifGridEl.replaceChildren();
        if (gifPaginationEl) gifPaginationEl.classList.add("is-hidden");
        if (gifStatusEl) gifStatusEl.textContent = "GIF dipilih.";
    }

    function clearSelectedGif() {
        if (hiddenGifUrl) hiddenGifUrl.value = "";
        if (hiddenGifTitle) hiddenGifTitle.value = "";
        if (selectedGifImg) selectedGifImg.removeAttribute("src");
        if (selectedGifBox) selectedGifBox.classList.add("is-hidden");
        if (gifStatusEl) gifStatusEl.textContent = "";
        if (gifSearchInput) gifSearchInput.focus();
    }

    if (clearGifBtn) {
        clearGifBtn.addEventListener("click", clearSelectedGif);
    }

    function renderGifResults(gifs, meta) {
        if (!gifGridEl) return;
        gifGridEl.replaceChildren();
        if (!gifs || !gifs.length) {
            if (gifStatusEl) gifStatusEl.textContent = "GIF tidak ditemukan. Coba kata kunci lain.";
            if (gifPaginationEl) gifPaginationEl.classList.add("is-hidden");
            return;
        }
        if (gifStatusEl) gifStatusEl.textContent = "Pilih satu GIF:";

        gifs.forEach(function (gif) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "gif-result-btn";
            btn.setAttribute("role", "option");
            btn.setAttribute("aria-label", gif.title || "Pilih GIF");
            const img = document.createElement("img");
            img.src = gif.url;
            img.alt = gif.title || "GIF";
            img.loading = "lazy";
            btn.appendChild(img);
            btn.addEventListener("click", function () {
                selectGif(gif);
            });
            gifGridEl.appendChild(btn);
        });

        gifPage = meta.page || 1;
        gifHasMore = Boolean(meta.hasMore);
        if (gifPaginationEl && gifPrevBtn && gifNextBtn && gifPageLabelEl) {
            gifPaginationEl.classList.toggle("is-hidden", gifPage <= 1 && !gifHasMore);
            gifPrevBtn.disabled = gifPage <= 1;
            gifNextBtn.disabled = !gifHasMore;
            gifPageLabelEl.textContent = "Hal. " + gifPage;
        }
    }

    async function performGifSearch(query, page) {
        if (gifAbort) gifAbort.abort();
        gifAbort = new AbortController();
        gifQuery = query;
        if (gifStatusEl) {
            gifStatusEl.textContent = "Mencari GIF...";
            gifStatusEl.classList.add("is-loading");
        }
        try {
            const resp = await fetch(
                "/api/gifs/search?q=" +
                    encodeURIComponent(query) +
                    "&page=" +
                    encodeURIComponent(page) +
                    "&limit=" +
                    GIF_LIMIT,
                { signal: gifAbort.signal, headers: { Accept: "application/json" } }
            );
            const data = await resp.json();
            if (gifStatusEl) gifStatusEl.classList.remove("is-loading");
            if (!resp.ok) {
                if (gifGridEl) gifGridEl.replaceChildren();
                if (gifPaginationEl) gifPaginationEl.classList.add("is-hidden");
                if (gifStatusEl) gifStatusEl.textContent = data.error || "Gagal mencari GIF.";
                return;
            }
            renderGifResults(data.results || [], data);
        } catch (err) {
            if (err.name === "AbortError") return;
            if (gifStatusEl) {
                gifStatusEl.classList.remove("is-loading");
                gifStatusEl.textContent = "Tidak dapat terhubung ke layanan GIPHY.";
            }
        }
    }

    if (gifSearchInput) {
        gifSearchInput.addEventListener("input", function () {
            const q = gifSearchInput.value.trim();
            window.clearTimeout(gifDebounce);
            if (q.length < 2) {
                if (gifGridEl) gifGridEl.replaceChildren();
                if (gifPaginationEl) gifPaginationEl.classList.add("is-hidden");
                if (gifStatusEl) gifStatusEl.textContent = q.length === 1 ? "Ketik minimal 2 huruf..." : "";
                return;
            }
            gifDebounce = window.setTimeout(function () {
                performGifSearch(q, 1);
            }, 380);
        });
        gifSearchInput.addEventListener("keydown", function (event) {
            if (event.key === "Enter" || event.keyCode === 13) {
                event.preventDefault();
                window.clearTimeout(gifDebounce);
                const q = gifSearchInput.value.trim();
                if (q.length >= 2) {
                    performGifSearch(q, 1);
                } else if (gifStatusEl) {
                    gifStatusEl.textContent = q.length === 1 ? "Ketik minimal 2 huruf..." : "";
                }
            }
        });
    }

    if (gifPrevBtn) {
        gifPrevBtn.addEventListener("click", function () {
            if (gifQuery && gifPage > 1) performGifSearch(gifQuery, gifPage - 1);
        });
    }
    if (gifNextBtn) {
        gifNextBtn.addEventListener("click", function () {
            if (gifQuery && gifHasMore) performGifSearch(gifQuery, gifPage + 1);
        });
    }

    // =========================================================================
    // 5. Validasi Fleksibel Sebelum Kirim
    // =========================================================================
    const form = document.getElementById("send-message-form");
    if (form) {
        form.addEventListener("submit", function (event) {
            const activeEl = document.activeElement;
            if (activeEl && (activeEl === searchInput || activeEl === gifSearchInput)) {
                event.preventDefault();
                if (activeEl === searchInput) {
                    window.clearTimeout(debounceTimer);
                    const q = searchInput.value.trim();
                    if (q.length >= 2) performSongSearch(q, 1);
                } else if (activeEl === gifSearchInput) {
                    window.clearTimeout(gifDebounce);
                    const q = gifSearchInput.value.trim();
                    if (q.length >= 2) performGifSearch(q, 1);
                }
                return;
            }
            const hasRecipient = recipientEl && recipientEl.value.trim().length > 0;
            const hasContent = contentEl && contentEl.value.trim().length > 0;
            const hasGif = hiddenGifUrl && hiddenGifUrl.value.trim().length > 0;
            const hasSong =
                hiddenTitle && hiddenArtist && hiddenTitle.value.trim() && hiddenArtist.value.trim();

            if (!hasRecipient && !hasContent && !hasGif) {
                event.preventDefault();
                const msg = hasSong
                    ? "Jika nama penerima kosong, isi pesan atau pilih GIF terlebih dahulu (tidak boleh hanya musik)."
                    : "Isi minimal nama penerima, isi pesan, atau pilih GIF.";
                if (inlineErrorEl) {
                    inlineErrorEl.textContent = msg;
                    inlineErrorEl.classList.remove("is-hidden");
                    inlineErrorEl.scrollIntoView({ behavior: "smooth", block: "center" });
                }
                if (contentEl) contentEl.focus();
                return;
            }

            if (inlineErrorEl) {
                inlineErrorEl.classList.add("is-hidden");
            }
        });
    }
})();
