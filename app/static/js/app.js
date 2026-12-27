/**
 * 00.00 Hz — Skrip utama:
 * 1. Pemutar preview audio 30 detik (pause/resume, seek, sinkronisasi kartu <-> modal)
 * 2. Web Audio API real-time FFT & beat analyzer untuk osiloskop, header EQ, dan modal EQ
 * 3. Modal detail pesan dengan tautan unik /p/<public_id> (pushState, popstate, salin tautan)
 * 4. Animasi hidup: hero tuner lock-in, scroll reveal, spotlight kursor, dial scroll, jam WITA, hitung mundur
 */

(function () {
    "use strict";

    const reduceMotion =
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // =========================================================================
    // 1. Pemutar Audio Preview + Web Audio API Beat Analyzer
    // =========================================================================
    const audio = new Audio();
    audio.preload = "metadata";

    let audioCtx = null;
    let analyser = null;
    let mediaSource = null;
    let freqData = null;
    let timeData = null;
    let webAudioReady = false;

    function ensureWebAudio() {
        if (webAudioReady) {
            if (audioCtx && audioCtx.state === "suspended") {
                audioCtx.resume().catch(function () {});
            }
            return;
        }
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;

        try {
            audioCtx = new AudioCtx();
            analyser = audioCtx.createAnalyser();
            analyser.fftSize = 1024;
            analyser.smoothingTimeConstant = 0.72;
            mediaSource = audioCtx.createMediaElementSource(audio);
            mediaSource.connect(analyser);
            analyser.connect(audioCtx.destination);

            freqData = new Uint8Array(analyser.frequencyBinCount);
            timeData = new Uint8Array(analyser.fftSize);
            webAudioReady = true;

            if (audioCtx.state === "suspended") {
                audioCtx.resume().catch(function () {});
            }
        } catch (_) {
            webAudioReady = false;
        }
    }

    let currentKey = null;
    let currentUrl = null;
    let currentFallbackUrl = null;
    let usedFallback = false;
    let currentTitle = "";
    let audioState = "idle"; // "idle" | "playing" | "paused"

    const waveStateLabel = document.getElementById("wave-state-label");
    const waveAudioState = document.getElementById("wave-audio-state");
    const detailModalEl = document.getElementById("message-detail-modal");
    const detailDialogEl = document.getElementById("detail-dialog");
    const detailProgressBar = document.getElementById("detail-progress-bar");
    const detailTimeCurrent = document.getElementById("detail-time-current");
    const detailTimeTotal = document.getElementById("detail-time-total");
    const headerEqSpans = Array.from(document.querySelectorAll("#header-eq-bars span"));
    const modalEqSpans = Array.from(document.querySelectorAll(".detail-wave-mini span"));

    function formatSeconds(sec) {
        if (!Number.isFinite(sec) || sec < 0) return "0:00";
        const total = Math.floor(sec);
        const m = Math.floor(total / 60);
        const s = total % 60;
        return m + ":" + String(s).padStart(2, "0");
    }

    function getTrackKeyFromButton(btn) {
        const msgId = btn.getAttribute("data-message-id");
        const url = btn.getAttribute("data-preview-url") || "";
        return msgId ? "msg-" + msgId : "url-" + url;
    }

    function clearInlineEqStyles() {
        headerEqSpans.forEach(function (span) {
            span.style.transform = "";
            span.style.opacity = "";
        });
        modalEqSpans.forEach(function (span) {
            span.style.height = "";
            span.style.opacity = "";
        });
        document.documentElement.style.setProperty("--beat-energy", "0");
        document.documentElement.style.setProperty("--beat-pulse", "0");
    }

    function syncGlobalAudioIndicators() {
        document.body.dataset.audioState = audioState;

        if (audioState !== "playing") {
            clearInlineEqStyles();
        }

        if (waveStateLabel) {
            if (audioState === "playing") {
                waveStateLabel.textContent = currentTitle
                    ? "MEMUTAR · " + currentTitle.toUpperCase()
                    : "MEMUTAR PREVIEW AUDIO";
            } else if (audioState === "paused") {
                waveStateLabel.textContent = currentTitle
                    ? "DIJEDA · " + currentTitle.toUpperCase()
                    : "AUDIO DIJEDA";
            } else {
                waveStateLabel.textContent = "IDLE · MENUNGGU AUDIO";
            }
        }

        if (waveAudioState) {
            if (audioState === "playing") {
                waveAudioState.textContent = "BEAT SYNC";
            } else if (audioState === "paused") {
                waveAudioState.textContent = "PAUSED";
            } else {
                waveAudioState.textContent = "AUDIO";
            }
        }
    }

    function syncAllTrackUI() {
        const pct =
            audio.duration && Number.isFinite(audio.duration)
                ? Math.min(100, (audio.currentTime / audio.duration) * 100)
                : 0;

        document.querySelectorAll(".preview-btn").forEach(function (btn) {
            const btnKey = getTrackKeyFromButton(btn);
            const isMatch = currentKey && btnKey === currentKey;
            const icon = btn.querySelector(".preview-icon");
            const label = btn.querySelector(".preview-label");
            const isLarge = btn.classList.contains("preview-btn-lg");

            btn.classList.toggle("is-active", Boolean(isMatch && audioState === "playing"));
            btn.classList.toggle("is-paused", Boolean(isMatch && audioState === "paused"));

            if (isMatch && audioState === "playing") {
                if (icon) icon.textContent = "⏸";
                if (label) label.textContent = "Jeda";
            } else if (isMatch && audioState === "paused") {
                if (icon) icon.textContent = "▶";
                if (label) label.textContent = "Lanjut";
            } else {
                if (icon) icon.textContent = "▶";
                if (label) label.textContent = isLarge ? "Putar" : "30 dtk";
            }
        });

        document.querySelectorAll(".cassette-card").forEach(function (card) {
            const msgId = card.getAttribute("data-message-id");
            const cardKey = msgId ? "msg-" + msgId : null;
            const isMatch = Boolean(currentKey && cardKey === currentKey);

            card.classList.toggle("is-playing", isMatch && audioState === "playing");
            card.classList.toggle("is-paused", isMatch && audioState === "paused");

            const bar = card.querySelector(".preview-progress-bar");
            if (bar) {
                bar.style.width = isMatch && audioState !== "idle" ? pct.toFixed(1) + "%" : "0%";
            }
        });

        if (detailDialogEl) {
            const modalMsgId = detailDialogEl.getAttribute("data-active-message-id");
            const modalKey = modalMsgId ? "msg-" + modalMsgId : null;
            const isModalMatch = Boolean(currentKey && modalKey === currentKey);

            detailDialogEl.classList.toggle("is-playing", isModalMatch && audioState === "playing");
            detailDialogEl.classList.toggle("is-paused", isModalMatch && audioState === "paused");

            if (detailProgressBar) {
                detailProgressBar.style.width =
                    isModalMatch && audioState !== "idle" ? pct.toFixed(1) + "%" : "0%";
            }
            if (detailTimeCurrent) {
                detailTimeCurrent.textContent =
                    isModalMatch && audioState !== "idle"
                        ? formatSeconds(audio.currentTime)
                        : "0:00";
            }
            if (detailTimeTotal) {
                detailTimeTotal.textContent =
                    isModalMatch && audio.duration && Number.isFinite(audio.duration)
                        ? formatSeconds(audio.duration)
                        : "0:30";
            }
        }

        syncGlobalAudioIndicators();
    }

    function resetAudioState() {
        audioState = "idle";
        currentKey = null;
        currentUrl = null;
        currentFallbackUrl = null;
        usedFallback = false;
        currentTitle = "";
        syncAllTrackUI();
    }

    function togglePreview(btn) {
        const url = btn.getAttribute("data-preview-url");
        if (!url) return;

        const key = getTrackKeyFromButton(btn);
        const title = btn.getAttribute("data-song-title") || "";
        const fallbackUrl = btn.getAttribute("data-fallback-url") || "";

        // Jika track yang sama sedang diputar -> PAUSE (jangan reset currentTime)
        if (currentKey === key && audioState === "playing") {
            audio.pause();
            audioState = "paused";
            syncAllTrackUI();
            return;
        }

        // Jika track yang sama sedang dijeda -> RESUME dari posisi terakhir
        if (currentKey === key && audioState === "paused") {
            ensureWebAudio();
            audioState = "playing";
            syncAllTrackUI();
            audio.play().catch(function () {
                resetAudioState();
            });
            return;
        }

        // Track baru
        audio.pause();
        ensureWebAudio();

        currentKey = key;
        currentUrl = url;
        currentFallbackUrl = fallbackUrl;
        usedFallback = false;
        currentTitle = title;
        audioState = "playing";

        audio.src = url;
        syncAllTrackUI();
        audio.play().catch(function () {
            if (!usedFallback && currentFallbackUrl && currentFallbackUrl !== url) {
                usedFallback = true;
                audio.src = currentFallbackUrl;
                audio.play().catch(resetAudioState);
            } else {
                resetAudioState();
            }
        });
    }

    function seekTrack(trackEl, clientX) {
        const rect = trackEl.getBoundingClientRect();
        if (!rect.width) return;
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));

        const targetMsgId = trackEl.getAttribute("data-progress-for");
        const targetKey = targetMsgId ? "msg-" + targetMsgId : null;

        if (targetKey && currentKey === targetKey && audio.duration && Number.isFinite(audio.duration)) {
            audio.currentTime = ratio * audio.duration;
            syncAllTrackUI();
        }
    }

    audio.addEventListener("timeupdate", syncAllTrackUI);
    audio.addEventListener("loadedmetadata", syncAllTrackUI);

    audio.addEventListener("ended", function () {
        audio.currentTime = 0;
        resetAudioState();
    });

    audio.addEventListener("error", function () {
        if (!usedFallback && currentFallbackUrl && currentFallbackUrl !== currentUrl) {
            usedFallback = true;
            audio.src = currentFallbackUrl;
            audio.play().catch(resetAudioState);
            return;
        }
        resetAudioState();
    });

    document.addEventListener("click", function (event) {
        const btn = event.target.closest(".preview-btn");
        if (btn) {
            event.preventDefault();
            event.stopPropagation();
            togglePreview(btn);
            return;
        }

        const progressTrack = event.target.closest(".preview-progress-track");
        if (progressTrack) {
            event.preventDefault();
            event.stopPropagation();
            seekTrack(progressTrack, event.clientX);
        }
    });

    window.ZeroHzAudio = {
        stop: function () {
            audio.pause();
            try {
                audio.currentTime = 0;
            } catch (_) {
                // Abaikan bila audio belum dimuat
            }
            resetAudioState();
        },
        sync: syncAllTrackUI,
    };

    // =========================================================================
    // 2. Modal Detail Pesan + Routing Tautan Unik (/p/<public_id>)
    // =========================================================================
    let activeModalMessage = null;
    let lastFocusedEl = null;
    let homePathBeforeModal = window.location.pathname.startsWith("/p/")
        ? "/"
        : window.location.pathname + window.location.search;

    const detailCode = document.getElementById("detail-code");
    const detailCapsuleTag = document.getElementById("detail-capsule-tag");
    const detailCategoryStamp = document.getElementById("detail-category-stamp");
    const detailRecipientName = document.getElementById("detail-recipient-name");
    const detailUnlockedWrap = document.getElementById("detail-unlocked-wrap");
    const detailLockedWrap = document.getElementById("detail-locked-wrap");
    const detailMessageText = document.getElementById("detail-message-text");
    const detailSongCover = document.getElementById("detail-song-cover");
    const detailSongFallback = document.getElementById("detail-song-fallback");
    const detailSongTitle = document.getElementById("detail-song-title");
    const detailSongArtist = document.getElementById("detail-song-artist");
    const detailPreviewBtn = document.getElementById("detail-preview-btn");
    const detailScrubber = document.getElementById("detail-scrubber");
    const detailProgressTrack = document.getElementById("detail-progress-track");
    const detailMusicLinks = document.getElementById("detail-music-links");
    const detailLockedDate = document.getElementById("detail-locked-date");
    const detailCountdownRow = document.getElementById("detail-countdown-row");
    const detailCreatedAt = document.getElementById("detail-created-at");
    const detailCloseBtn = document.getElementById("detail-close-btn");
    const detailCopyLinkBtn = document.getElementById("detail-copy-link-btn");

    function getMessagePublicId(msg) {
        return String(msg.public_id || msg.id || "");
    }

    function getMessageSharePath(msg) {
        if (msg.share_path) return msg.share_path;
        return "/p/" + encodeURIComponent(getMessagePublicId(msg));
    }

    function createPlatformLink(href, text) {
        const a = document.createElement("a");
        a.href = href;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.className = "detail-platform-btn";
        a.textContent = text;
        return a;
    }

    function populateDetailModal(msg) {
        if (!detailModalEl || !detailDialogEl || !msg) return;

        const pubId = getMessagePublicId(msg);
        activeModalMessage = msg;
        detailDialogEl.setAttribute("data-active-message-id", pubId);

        if (detailCode) {
            detailCode.textContent = pubId.toUpperCase() + " · " + (msg.channel_code || "CH-00");
        }
        if (detailCategoryStamp) {
            detailCategoryStamp.textContent = msg.category_label || msg.category || "";
        }
        if (detailCapsuleTag) {
            if (msg.is_capsule) {
                detailCapsuleTag.textContent = msg.is_locked ? "TERJADWAL" : "TERBUKA";
                detailCapsuleTag.classList.remove("is-hidden");
            } else {
                detailCapsuleTag.classList.add("is-hidden");
            }
        }
        if (detailRecipientName) {
            detailRecipientName.textContent = msg.recipient_name || "";
        }
        if (detailCreatedAt) {
            detailCreatedAt.textContent = msg.created_at_iso
                ? formatLocalDisplay(msg.created_at_iso)
                : (msg.created_at_display || "");
        }

        if (msg.is_locked) {
            detailUnlockedWrap.classList.add("is-hidden");
            detailLockedWrap.classList.remove("is-hidden");
            if (detailLockedDate) {
                const unlockText = msg.unlock_at_iso
                    ? formatLocalDisplay(msg.unlock_at_iso)
                    : (msg.unlock_at_display || "");
                detailLockedDate.textContent = "DIBUKA " + unlockText;
            }
            if (detailCountdownRow && msg.unlock_at_iso) {
                detailCountdownRow.setAttribute("data-countdown", msg.unlock_at_iso);
                updateSingleCountdown(detailCountdownRow, Date.now());
            }
        } else {
            detailLockedWrap.classList.add("is-hidden");
            detailUnlockedWrap.classList.remove("is-hidden");
            if (detailMessageText) {
                detailMessageText.textContent = msg.content || "";
            }
            if (detailSongTitle) {
                detailSongTitle.textContent = msg.song_title || "";
            }
            if (detailSongArtist) {
                detailSongArtist.textContent = msg.song_artist || "";
            }

            if (msg.song_artwork && detailSongCover && detailSongFallback) {
                detailSongCover.src = msg.song_artwork;
                detailSongCover.alt = "Sampul " + (msg.song_title || "");
                detailSongCover.classList.remove("is-hidden");
                detailSongFallback.classList.add("is-hidden");
            } else if (detailSongCover && detailSongFallback) {
                detailSongCover.classList.add("is-hidden");
                detailSongFallback.classList.remove("is-hidden");
            }

            const playUrl = msg.audio_proxy_url || msg.song_preview_url || "";
            if (playUrl && detailPreviewBtn && detailScrubber && detailProgressTrack) {
                detailPreviewBtn.setAttribute("data-preview-url", playUrl);
                detailPreviewBtn.setAttribute("data-fallback-url", msg.song_preview_url || "");
                detailPreviewBtn.setAttribute("data-message-id", pubId);
                detailPreviewBtn.setAttribute("data-song-title", msg.song_title || "");
                detailPreviewBtn.classList.remove("is-hidden");

                detailProgressTrack.setAttribute("data-progress-for", pubId);
                detailProgressTrack.setAttribute("data-preview-url", playUrl);
                detailScrubber.classList.remove("is-hidden");
            } else {
                if (detailPreviewBtn) detailPreviewBtn.classList.add("is-hidden");
                if (detailScrubber) detailScrubber.classList.add("is-hidden");
            }

            if (detailMusicLinks) {
                detailMusicLinks.replaceChildren();
                if (msg.apple_music_url) {
                    detailMusicLinks.appendChild(createPlatformLink(msg.apple_music_url, "Apple Music ↗"));
                }
                if (msg.spotify_url) {
                    detailMusicLinks.appendChild(createPlatformLink(msg.spotify_url, "Spotify ↗"));
                }
                if (msg.yt_music_url) {
                    detailMusicLinks.appendChild(createPlatformLink(msg.yt_music_url, "YT Music ↗"));
                }
            }
        }

        if (detailCopyLinkBtn) {
            detailCopyLinkBtn.textContent = "Salin Tautan";
            detailCopyLinkBtn.classList.remove("is-copied");
        }

        syncAllTrackUI();
    }

    function openDetailModal(msg, triggerEl, skipHistoryPush) {
        if (!detailModalEl || !msg) return;
        lastFocusedEl = triggerEl || document.activeElement;
        populateDetailModal(msg);

        if (!skipHistoryPush && window.history && window.history.pushState) {
            if (!window.location.pathname.startsWith("/p/")) {
                homePathBeforeModal = window.location.pathname + window.location.search;
            }
            const targetPath = getMessageSharePath(msg);
            if (window.location.pathname !== targetPath) {
                window.history.pushState({ publicId: getMessagePublicId(msg) }, "", targetPath);
            }
        }

        detailModalEl.classList.remove("is-closing");
        detailModalEl.classList.add("is-open");
        detailModalEl.setAttribute("aria-hidden", "false");
        document.body.classList.add("modal-open");

        if (detailCloseBtn) {
            window.setTimeout(function () {
                detailCloseBtn.focus();
            }, 60);
        }
    }

    function closeDetailModal(fromPopState) {
        if (!detailModalEl || !detailModalEl.classList.contains("is-open")) return;
        detailModalEl.classList.add("is-closing");
        detailModalEl.classList.remove("is-open");
        detailModalEl.setAttribute("aria-hidden", "true");
        document.body.classList.remove("modal-open");

        if (!fromPopState && window.history && window.history.replaceState) {
            if (window.location.pathname.startsWith("/p/")) {
                window.history.replaceState({}, "", homePathBeforeModal || "/");
            }
        }

        window.setTimeout(function () {
            detailModalEl.classList.remove("is-closing");
            if (lastFocusedEl && typeof lastFocusedEl.focus === "function") {
                lastFocusedEl.focus();
            }
        }, 260);
    }

    function openCardDetail(card) {
        const payloadEl = card.querySelector(".card-payload");
        if (!payloadEl) return;
        try {
            const msg = JSON.parse(payloadEl.textContent);
            openDetailModal(msg, card, false);
        } catch (_) {
            // Abaikan bila payload rusak
        }
    }

    document.addEventListener("click", function (event) {
        if (event.target.closest("[data-close-modal='true']")) {
            closeDetailModal(false);
            return;
        }

        const card = event.target.closest(".cassette-card");
        if (!card) return;
        if (event.target.closest("a, button, .preview-progress-track")) return;
        openCardDetail(card);
    });

    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
            closeDetailModal(false);
            return;
        }

        if (event.key === "Enter" || event.key === " ") {
            const active = document.activeElement;
            if (active && active.classList && active.classList.contains("cassette-card")) {
                event.preventDefault();
                openCardDetail(active);
            }
        }
    });

    window.addEventListener("popstate", function () {
        if (!window.location.pathname.startsWith("/p/")) {
            closeDetailModal(true);
        }
    });

    if (detailCloseBtn) {
        detailCloseBtn.addEventListener("click", function () {
            closeDetailModal(false);
        });
    }

    if (detailCopyLinkBtn) {
        detailCopyLinkBtn.addEventListener("click", function () {
            if (!activeModalMessage) return;
            const shareUrl = window.location.origin + getMessageSharePath(activeModalMessage);

            const showCopied = function () {
                detailCopyLinkBtn.textContent = "Tersalin ✓";
                detailCopyLinkBtn.classList.add("is-copied");
                window.setTimeout(function () {
                    detailCopyLinkBtn.textContent = "Salin Tautan";
                    detailCopyLinkBtn.classList.remove("is-copied");
                }, 2000);
            };

            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(shareUrl).then(showCopied).catch(showCopied);
            } else {
                showCopied();
            }
        });
    }

    // Jika halaman dibuka langsung melalui tautan unik /p/<public_id>
    if (detailModalEl) {
        const initialPayloadEl = document.getElementById("initial-message-payload");
        if (initialPayloadEl) {
            try {
                const initialMsg = JSON.parse(initialPayloadEl.textContent);
                if (initialMsg) {
                    window.setTimeout(function () {
                        openDetailModal(initialMsg, null, true);
                    }, 120);
                }
            } catch (_) {}
        } else {
            // Kompatibilitas lama untuk query ?pesan=...
            const params = new URLSearchParams(window.location.search);
            const targetId = params.get("pesan");
            if (targetId) {
                const matchingCard = document.querySelector(
                    '.cassette-card[data-message-id="' + targetId + '"]'
                );
                if (matchingCard) {
                    window.setTimeout(function () {
                        openCardDetail(matchingCard);
                    }, 180);
                } else {
                    fetch("/api/messages/" + encodeURIComponent(targetId), {
                        headers: { Accept: "application/json" },
                    })
                        .then(function (r) {
                            return r.ok ? r.json() : null;
                        })
                        .then(function (data) {
                            if (data && data.message) {
                                openDetailModal(data.message, null, false);
                            }
                        })
                        .catch(function () {});
                }
            }
        }
    }

    // =========================================================================
    // 3. Animasi Hero Frequency Tuner Lock-In (00.00 Hz)
    // =========================================================================
    const heroFreqEl = document.getElementById("hero-freq-display");
    if (heroFreqEl && !reduceMotion) {
        const digitsEl = heroFreqEl.querySelector(".freq-digits");
        if (digitsEl) {
            const target = heroFreqEl.getAttribute("data-target-freq") || "00.00";
            const duration = 780;
            const start = performance.now();

            function stepTuner(now) {
                const elapsed = now - start;
                const progress = Math.min(1, elapsed / duration);

                if (progress < 1) {
                    const eased = 1 - Math.pow(1 - progress, 3);
                    const val = (1 - eased) * (88 + Math.random() * 19.5);
                    digitsEl.textContent = val.toFixed(2).padStart(5, "0");
                    window.requestAnimationFrame(stepTuner);
                } else {
                    digitsEl.textContent = target;
                    heroFreqEl.classList.add("is-locked-in");
                }
            }

            window.requestAnimationFrame(stepTuner);
        }
    }

    // =========================================================================
    // 4. Kanvas Gelombang Soft & Fluid (Bezier Silk Ribbons + Beat Sync)
    // =========================================================================
    const canvas = document.getElementById("hz-canvas");
    let rollingBass = 0.08;
    let prevRawBass = 0;
    let beatPulse = 0;
    let smoothBass = 0;
    let smoothMid = 0;
    let smoothHigh = 0;
    let smoothOverall = 0;

    function smoothAsymmetric(current, target, attack, release) {
        const rate = target > current ? attack : release;
        return current + (target - current) * rate;
    }

    function readLiveAudioMetrics() {
        if (audioState !== "playing" || !webAudioReady || !analyser || !freqData || !timeData) {
            beatPulse *= 0.86;
            smoothBass *= 0.88;
            smoothMid *= 0.88;
            smoothHigh *= 0.88;
            smoothOverall *= 0.88;
            prevRawBass *= 0.82;
            document.documentElement.style.setProperty("--beat-energy", "0");
            document.documentElement.style.setProperty("--beat-pulse", "0");
            return {
                hasSignal: false,
                bass: smoothBass,
                mid: smoothMid,
                high: smoothHigh,
                overall: smoothOverall,
                beat: beatPulse,
            };
        }

        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);

        // Dengan fftSize=1024 (~43-47 Hz per bin):
        // Sub-bass, kick & bass hangat: bin 1-6 (~43-280 Hz)
        let bassSum = 0;
        let bassPeak = 0;
        for (let i = 1; i <= 6; i++) {
            const v = freqData[i];
            bassSum += v;
            if (v > bassPeak) bassPeak = v;
        }
        const rawBass = (bassSum / (6 * 255)) * 0.6 + (bassPeak / 255) * 0.4;

        // Low-mid & body instrumen: bin 7-18 (~300-850 Hz)
        let lowMidSum = 0;
        for (let i = 7; i <= 18; i++) lowMidSum += freqData[i];
        const rawLowMid = lowMidSum / (12 * 255);

        // Mid & vokal: bin 19-56 (~850-2600 Hz)
        let midSum = 0;
        for (let i = 19; i <= 56; i++) midSum += freqData[i];
        const rawMid = midSum / (38 * 255);

        // High & hi-hat: bin 57-120 (~2600-5600 Hz)
        let highSum = 0;
        for (let i = 57; i <= 120; i++) highSum += freqData[i];
        const rawHigh = highSum / (64 * 255);

        const combinedMid = rawLowMid * 0.55 + rawMid * 0.45;
        const rawOverall = Math.min(1, rawBass * 0.55 + combinedMid * 0.35 + rawHigh * 0.16);

        // Attack responsif agar beat langsung terasa, release lembut agar tetap mengalir
        smoothBass = smoothAsymmetric(smoothBass, rawBass, 0.52, 0.13);
        smoothMid = smoothAsymmetric(smoothMid, combinedMid, 0.38, 0.13);
        smoothHigh = smoothAsymmetric(smoothHigh, rawHigh, 0.32, 0.14);
        smoothOverall = smoothAsymmetric(smoothOverall, rawOverall, 0.42, 0.12);

        // Deteksi kick/beat adaptif (sensitif untuk lagu pelan maupun kencang)
        const bassRise = Math.max(0, rawBass - prevRawBass);
        prevRawBass = rawBass;
        rollingBass = rollingBass * 0.94 + rawBass * 0.06;

        const aboveAvg = rawBass > rollingBass * 1.07 && rawBass > 0.08;
        const punchyOnset = bassRise > 0.025 && rawBass > 0.09;
        if (aboveAvg || punchyOnset) {
            const kick = Math.min(
                1,
                Math.max(0, rawBass - rollingBass) * 3.8 + bassRise * 5.2 + rawBass * 0.42
            );
            beatPulse = Math.max(beatPulse, kick);
        } else {
            beatPulse *= 0.885;
        }

        const hasSignal = rawOverall > 0.008 || smoothOverall > 0.008;

        // Gerakkan header EQ, modal EQ, dan variabel CSS beat seluruh web
        if (hasSignal) {
            const headerBins = [2, 5, 14, 30, 62];
            headerEqSpans.forEach(function (span, idx) {
                const v = (freqData[headerBins[idx]] || 0) / 255;
                const scale = Math.max(0.24, Math.min(1.3, 0.24 + v * 1.08 + beatPulse * 0.16));
                span.style.transform = "scaleY(" + scale.toFixed(2) + ")";
                span.style.opacity = Math.min(1, 0.48 + v * 0.52).toFixed(2);
            });

            if (detailDialogEl && detailDialogEl.classList.contains("is-playing")) {
                const modalBins = [2, 4, 10, 18, 34, 60];
                modalEqSpans.forEach(function (span, idx) {
                    const v = (freqData[modalBins[idx]] || 0) / 255;
                    const px = Math.max(3, Math.round(3 + v * 12));
                    span.style.height = px + "px";
                    span.style.opacity = Math.min(1, 0.45 + v * 0.55).toFixed(2);
                });
            }

            const cssEnergy = Math.min(1, Math.pow(smoothOverall, 0.85) * 1.15);
            const cssPulse = Math.min(1, beatPulse);
            document.documentElement.style.setProperty("--beat-energy", cssEnergy.toFixed(3));
            document.documentElement.style.setProperty("--beat-pulse", cssPulse.toFixed(3));
        } else {
            document.documentElement.style.setProperty("--beat-energy", "0");
            document.documentElement.style.setProperty("--beat-pulse", "0");
        }

        return {
            hasSignal: hasSignal,
            bass: smoothBass,
            mid: smoothMid,
            high: smoothHigh,
            overall: smoothOverall,
            beat: beatPulse,
        };
    }

    if (canvas && canvas.getContext) {
        const ctx = canvas.getContext("2d");
        let phase = 0;
        let currentAmp = 0.62;
        let currentSpeed = 0.016;
        let pointerX = 0.5;
        let smoothPointerX = 0.5;
        let pointerActive = false;
        let pointerEnergy = 0;

        const CURVE_POINTS = 44;
        const ribbonStates = [
            new Float32Array(CURVE_POINTS),
            new Float32Array(CURVE_POINTS),
            new Float32Array(CURVE_POINTS),
            new Float32Array(CURVE_POINTS),
        ];

        function resizeCanvas() {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const rect = canvas.getBoundingClientRect();
            canvas.width = Math.max(300, Math.floor(rect.width * dpr));
            canvas.height = Math.max(96, Math.floor(rect.height * dpr));
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        canvas.addEventListener("mousemove", function (e) {
            if (audioState === "playing") {
                pointerActive = false;
                return;
            }
            const rect = canvas.getBoundingClientRect();
            pointerX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            pointerActive = true;
        });

        canvas.addEventListener("mouseleave", function () {
            pointerActive = false;
        });

        function traceSmoothSpline(pts) {
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length - 1; i++) {
                const xc = (pts[i].x + pts[i + 1].x) * 0.5;
                const yc = (pts[i].y + pts[i + 1].y) * 0.5;
                ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc);
            }
            const last = pts[pts.length - 1];
            ctx.lineTo(last.x, last.y);
        }

        function sampleSpectrumAt(t) {
            if (!freqData) return 0;
            const symDist = Math.abs(t - 0.5) * 2; // 0 di tengah, 1 di tepi
            // Pemetaan logaritmik lembut: bass di tengah, mid di sisi, high di ujung
            const centerBin = Math.max(1, Math.min(72, Math.floor(Math.pow(symDist, 1.85) * 62) + 1));
            const b0 = freqData[Math.max(1, centerBin - 1)] || 0;
            const b1 = freqData[centerBin] || 0;
            const b2 = freqData[Math.min(freqData.length - 1, centerBin + 1)] || 0;
            return (b0 * 0.25 + b1 * 0.5 + b2 * 0.25) / 255;
        }

        function buildSilkPoints(
            layerIdx,
            w,
            h,
            ampScale,
            freq,
            speedOffset,
            phaseShift,
            audioWeight,
            metrics
        ) {
            const mid = h / 2;
            const maxAmp = h * 0.45;
            const state = ribbonStates[layerIdx];
            const pts = [];

            for (let i = 0; i < CURVE_POINTS; i++) {
                const t = i / (CURVE_POINTS - 1);
                const x = t * w;
                // Envelope lembut agar kedua ujung menyatu halus ke sumbu tengah
                const env = Math.pow(Math.sin(t * Math.PI), 1.55);

                // Hover hanya aktif saat audio tidak sedang diputar
                const distToPointer = Math.abs(t - smoothPointerX);
                const pointerGaussian =
                    pointerEnergy > 0.005
                        ? Math.exp(-Math.pow(distToPointer * 4.2, 2)) * pointerEnergy
                        : 0;
                const pointerBoost = pointerGaussian * 0.95;
                const pointerRipple =
                    pointerGaussian * Math.sin(distToPointer * 14 - phase * 2.0 + phaseShift) * 0.22;

                // Gelombang organik dasar yang mengalir tenang
                const organic =
                    Math.sin(t * Math.PI * freq + phase * speedOffset + phaseShift) * 0.72 +
                    Math.sin(t * Math.PI * (freq * 1.55) - phase * (speedOffset * 0.8) + phaseShift * 0.7) * 0.28;

                // Modulasi lebih terasa dari spektrum frekuensi & beat audio asli
                let totalScale = ampScale;
                if (metrics.hasSignal && audioWeight > 0) {
                    const bandVal = sampleSpectrumAt(t);
                    const audioLift =
                        (bandVal * 1.15 + metrics.bass * 0.68 + metrics.beat * 0.92) * audioWeight;
                    totalScale = ampScale * 0.35 + audioLift;
                }

                const rawOffset =
                    (organic * totalScale * (1 + pointerBoost) + pointerRipple) *
                    (h * 0.36 * env);

                // Soft-limiting tanh agar puncak selalu membulat lembut dan tidak pernah flat/terpotong
                const targetYOffset = maxAmp * Math.tanh(rawOffset / maxAmp);

                const isRising = Math.abs(targetYOffset) > Math.abs(state[i]);
                const smoothing =
                    metrics.hasSignal
                        ? isRising
                            ? 0.42
                            : 0.16
                        : pointerEnergy > 0.05
                        ? 0.22
                        : 0.14;
                state[i] += (targetYOffset - state[i]) * smoothing;
                pts.push({ x: x, y: mid + state[i] });
            }

            return pts;
        }

        function drawSilkRibbon(pts, w, h, alpha, lineWidth, withGlow, fillAlpha, glowBlur) {
            const mid = h / 2;

            // Isi kabut tipis menyatu dari sumbu tengah ke kurva (tanpa batas kotak)
            if (fillAlpha > 0) {
                traceSmoothSpline(pts);
                ctx.lineTo(w, mid);
                ctx.lineTo(0, mid);
                ctx.closePath();

                const grad = ctx.createLinearGradient(0, mid - h * 0.44, 0, mid + h * 0.44);
                grad.addColorStop(0, "rgba(255, 255, 255, 0)");
                grad.addColorStop(0.32, "rgba(255, 255, 255, " + Math.min(0.16, fillAlpha).toFixed(3) + ")");
                grad.addColorStop(0.5, "rgba(255, 255, 255, " + Math.min(0.06, fillAlpha * 0.32).toFixed(3) + ")");
                grad.addColorStop(0.68, "rgba(255, 255, 255, " + Math.min(0.16, fillAlpha).toFixed(3) + ")");
                grad.addColorStop(1, "rgba(255, 255, 255, 0)");
                ctx.fillStyle = grad;
                ctx.fill();
            }

            ctx.save();
            traceSmoothSpline(pts);
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.strokeStyle = "rgba(255, 255, 255, " + Math.min(1, alpha).toFixed(3) + ")";
            ctx.lineWidth = lineWidth;

            if (withGlow) {
                ctx.shadowColor = "rgba(255, 255, 255, " + (0.28 + pointerEnergy * 0.18).toFixed(2) + ")";
                ctx.shadowBlur = glowBlur || 10;
            }

            ctx.stroke();
            ctx.restore();
        }

        function renderFrame() {
            const rect = canvas.getBoundingClientRect();
            const w = rect.width;
            const h = rect.height;

            ctx.clearRect(0, 0, w, h);

            const metrics = readLiveAudioMetrics();

            // Hover hanya aktif ketika musik sedang tidak diputar
            const hoverAllowed = audioState !== "playing";
            const targetPointerEnergy = hoverAllowed && pointerActive ? 1 : 0;
            const pointerEase = targetPointerEnergy > pointerEnergy ? 0.12 : 0.08;
            pointerEnergy += (targetPointerEnergy - pointerEnergy) * pointerEase;
            smoothPointerX += (pointerX - smoothPointerX) * 0.16;

            // Aura elips sangat halus mengikuti kursor (sepenuhnya pudar di dalam tinggi kanvas)
            if (pointerEnergy > 0.01) {
                const hx = smoothPointerX * w;
                const rx = Math.max(85, w * 0.15);
                const ry = h * 0.46;
                ctx.save();
                ctx.translate(hx, h / 2);
                ctx.scale(1, ry / rx);
                const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
                halo.addColorStop(0, "rgba(255, 255, 255, " + (0.09 * pointerEnergy).toFixed(3) + ")");
                halo.addColorStop(0.55, "rgba(255, 255, 255, " + (0.025 * pointerEnergy).toFixed(3) + ")");
                halo.addColorStop(1, "rgba(255, 255, 255, 0)");
                ctx.fillStyle = halo;
                ctx.beginPath();
                ctx.arc(0, 0, rx, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }

            // Aura elips sangat halus mengikuti beat musik saat playing (sepenuhnya pudar di dalam tinggi kanvas)
            if (metrics.hasSignal && metrics.beat > 0.04) {
                const bx = w * 0.5;
                const rx = w * (0.28 + metrics.beat * 0.16);
                const ry = h * 0.46;
                ctx.save();
                ctx.translate(bx, h / 2);
                ctx.scale(1, ry / rx);
                const bHalo = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
                bHalo.addColorStop(0, "rgba(255, 255, 255, " + (0.14 * metrics.beat).toFixed(3) + ")");
                bHalo.addColorStop(0.55, "rgba(255, 255, 255, " + (0.045 * metrics.beat).toFixed(3) + ")");
                bHalo.addColorStop(1, "rgba(255, 255, 255, 0)");
                ctx.fillStyle = bHalo;
                ctx.beginPath();
                ctx.arc(0, 0, rx, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }

            // Garis sumbu tengah sangat halus dengan pudar di kedua ujung
            const axisGrad = ctx.createLinearGradient(0, 0, w, 0);
            const axisAlpha = 0.055 + metrics.beat * 0.18 + pointerEnergy * 0.08;
            axisGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
            axisGrad.addColorStop(0.18, "rgba(255, 255, 255, " + axisAlpha.toFixed(3) + ")");
            axisGrad.addColorStop(0.82, "rgba(255, 255, 255, " + axisAlpha.toFixed(3) + ")");
            axisGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
            ctx.beginPath();
            ctx.moveTo(0, h / 2);
            ctx.lineTo(w, h / 2);
            ctx.strokeStyle = axisGrad;
            ctx.lineWidth = 1 + metrics.beat * 0.6;
            ctx.stroke();

            const targetAmp =
                (audioState === "playing"
                    ? metrics.hasSignal
                        ? 0.56 + metrics.overall * 1.15 + metrics.beat * 0.85
                        : 0.9
                    : audioState === "paused"
                    ? 0.28
                    : 0.62) +
                pointerEnergy * 0.2;
            const targetSpeed =
                (audioState === "playing"
                    ? 0.018 + metrics.overall * 0.048 + metrics.beat * 0.036
                    : audioState === "paused"
                    ? 0.005
                    : 0.015) +
                pointerEnergy * 0.01;

            currentAmp += (targetAmp - currentAmp) * (targetAmp > currentAmp ? 0.28 : 0.1);
            currentSpeed += (targetSpeed - currentSpeed) * 0.12;

            // 4 lapisan gelombang sutra yang menyatu lembut tanpa bar vertikal terpisah
            const ribbonBack = buildSilkPoints(0, w, h, currentAmp * 0.56, 2.2, 0.62, 0.9, 0.42, metrics);
            const ribbonMid = buildSilkPoints(1, w, h, currentAmp * 0.78, 2.8, -0.78, 1.85, 0.76, metrics);
            const ribbonEcho = buildSilkPoints(2, w, h, currentAmp * 0.9, 3.4, 0.96, 0.45, 0.62, metrics);
            const ribbonMain = buildSilkPoints(3, w, h, currentAmp * 1.0, 3.1, 1.12, 0, 1.0, metrics);

            drawSilkRibbon(ribbonBack, w, h, 0.12 + metrics.beat * 0.1 + pointerEnergy * 0.06, 1.0 + metrics.beat * 0.25, false, 0);
            drawSilkRibbon(
                ribbonMid,
                w,
                h,
                0.24 + metrics.beat * 0.16 + pointerEnergy * 0.08,
                1.2 + metrics.beat * 0.35 + pointerEnergy * 0.15,
                false,
                0.04 + metrics.beat * 0.065 + pointerEnergy * 0.02
            );
            drawSilkRibbon(
                ribbonEcho,
                w,
                h,
                0.38 + metrics.beat * 0.2 + pointerEnergy * 0.1,
                1.3 + metrics.beat * 0.4 + pointerEnergy * 0.18,
                false,
                0
            );
            drawSilkRibbon(
                ribbonMain,
                w,
                h,
                0.82 + metrics.beat * 0.18 + pointerEnergy * 0.12,
                1.65 + metrics.beat * 1.15 + pointerEnergy * 0.35,
                true,
                0.055 + metrics.beat * 0.09 + pointerEnergy * 0.035,
                10 + metrics.beat * 18 + pointerEnergy * 6
            );

            if (!reduceMotion) {
                phase += currentSpeed;
                window.requestAnimationFrame(renderFrame);
            }
        }

        resizeCanvas();
        window.addEventListener("resize", resizeCanvas);
        renderFrame();
    } else if (!reduceMotion) {
        function eqLoop() {
            if (audioState === "playing") {
                readLiveAudioMetrics();
            }
            window.requestAnimationFrame(eqLoop);
        }
        window.requestAnimationFrame(eqLoop);
    }

    // =========================================================================
    // 5. Efek Hidup Global: Spotlight Kursor, Spotlight Kartu, Scroll Dial & Reveal
    // =========================================================================
    const spotlightEl = document.getElementById("ambient-spotlight");
    if (spotlightEl && !reduceMotion && window.matchMedia("(pointer: fine)").matches) {
        let targetX = window.innerWidth * 0.5;
        let targetY = window.innerHeight * 0.25;
        let curX = targetX;
        let curY = targetY;
        let rafSpotlight = null;

        function animateSpotlight() {
            curX += (targetX - curX) * 0.09;
            curY += (targetY - curY) * 0.09;
            spotlightEl.style.transform =
                "translate3d(" + (curX - 260) + "px, " + (curY - 260) + "px, 0)";

            if (Math.abs(targetX - curX) > 0.5 || Math.abs(targetY - curY) > 0.5) {
                rafSpotlight = window.requestAnimationFrame(animateSpotlight);
            } else {
                rafSpotlight = null;
            }
        }

        window.addEventListener(
            "mousemove",
            function (e) {
                targetX = e.clientX;
                targetY = e.clientY;
                spotlightEl.classList.add("is-active");
                if (!rafSpotlight) {
                    rafSpotlight = window.requestAnimationFrame(animateSpotlight);
                }
            },
            { passive: true }
        );
    }

    if (!reduceMotion && window.matchMedia("(pointer: fine)").matches) {
        document.querySelectorAll(".cassette-card").forEach(function (card) {
            card.addEventListener("mousemove", function (e) {
                const rect = card.getBoundingClientRect();
                const x = e.clientX - rect.left;
                const y = e.clientY - rect.top;
                card.style.setProperty("--card-x", x + "px");
                card.style.setProperty("--card-y", y + "px");
            });
        });
    }

    const dialNeedle = document.getElementById("dial-needle");
    if (dialNeedle && !reduceMotion) {
        let ticking = false;
        window.addEventListener(
            "scroll",
            function () {
                if (ticking) return;
                ticking = true;
                window.requestAnimationFrame(function () {
                    const maxScroll = Math.max(
                        1,
                        document.documentElement.scrollHeight - window.innerHeight
                    );
                    const ratio = Math.min(1, window.scrollY / maxScroll);
                    const shift = (ratio - 0.5) * 6;
                    dialNeedle.style.transform = "translateX(" + shift.toFixed(1) + "px)";
                    ticking = false;
                });
            },
            { passive: true }
        );
    }

    const revealItems = Array.from(document.querySelectorAll(".reveal-item"));
    if (revealItems.length > 0) {
        if (!reduceMotion && "IntersectionObserver" in window) {
            let batchIndex = 0;
            const observer = new IntersectionObserver(
                function (entries) {
                    batchIndex = 0;
                    entries.forEach(function (entry) {
                        if (entry.isIntersecting) {
                            const el = entry.target;
                            el.style.setProperty("--reveal-delay", batchIndex * 65 + "ms");
                            el.classList.add("is-visible");
                            observer.unobserve(el);
                            batchIndex += 1;
                        }
                    });
                },
                { threshold: 0.08, rootMargin: "0px 0px -24px 0px" }
            );
            revealItems.forEach(function (item) {
                observer.observe(item);
            });
        } else {
            revealItems.forEach(function (item) {
                item.classList.add("is-visible");
            });
        }
    }

    // =========================================================================
    // 6. Zona Waktu Otomatis sesuai Perangkat Pengunjung + Jam Live di Hero
    // =========================================================================
    const BULAN_ID_SHORT = [
        "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
        "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
    ];

    function getVisitorTimezoneInfo() {
        const now = new Date();
        const offsetMin = now.getTimezoneOffset(); // WIB=-420, WITA=-480, WIT=-540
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
        else {
            try {
                const parts = new Intl.DateTimeFormat("id-ID", {
                    timeZoneName: "short",
                }).formatToParts(now);
                const tzPart = parts.find(function (p) {
                    return p.type === "timeZoneName";
                });
                if (tzPart && tzPart.value) shortName = tzPart.value;
            } catch (_) {}
        }

        const badgeLabel =
            shortName === utcLabel ? utcLabel : shortName + " (" + utcLabel + ")";
        return { shortName: shortName, utcLabel: utcLabel, badgeLabel: badgeLabel };
    }

    function formatLocalDisplay(isoStr) {
        if (!isoStr) return "";
        const d = new Date(isoStr);
        if (Number.isNaN(d.getTime())) return "";
        const tz = getVisitorTimezoneInfo();
        const day = String(d.getDate()).padStart(2, "0");
        const mon = BULAN_ID_SHORT[d.getMonth()];
        const year = d.getFullYear();
        const hh = String(d.getHours()).padStart(2, "0");
        const mm = String(d.getMinutes()).padStart(2, "0");
        return day + " " + mon + " " + year + ", " + hh + ":" + mm + " " + tz.shortName;
    }

    const footerTzEl = document.getElementById("footer-timezone");
    if (footerTzEl) {
        footerTzEl.textContent = getVisitorTimezoneInfo().badgeLabel;
    }

    document.querySelectorAll("[data-local-time]").forEach(function (el) {
        const iso = el.getAttribute("data-local-time");
        if (!iso) return;
        const formatted = formatLocalDisplay(iso);
        if (!formatted) return;
        const prefix = el.getAttribute("data-time-prefix") || "";
        el.textContent = prefix + formatted;
    });

    const clockEl = document.getElementById("live-wita-clock");
    if (clockEl) {
        function updateLocalClock() {
            try {
                const now = new Date();
                const tz = getVisitorTimezoneInfo();
                const formatted = new Intl.DateTimeFormat("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                    hour12: false,
                }).format(now);
                clockEl.textContent = formatted.replace(/\./g, ":") + " " + tz.shortName;
            } catch (_) {}
        }
        updateLocalClock();
        window.setInterval(updateLocalClock, 1000);
    }

    // =========================================================================
    // 7. Hitung Mundur Pesan Terjadwal (WITA)
    // =========================================================================
    const unlockingIds = new Set();

    function pad2(num) {
        return String(num).padStart(2, "0");
    }

    async function checkAndUnlockCapsule(msgId) {
        if (!msgId || unlockingIds.has(msgId)) return;
        unlockingIds.add(msgId);

        try {
            const resp = await fetch("/api/messages/" + encodeURIComponent(msgId), {
                headers: { Accept: "application/json" },
            });
            if (!resp.ok) return;
            const data = await resp.json();
            if (data.message && data.message.is_locked === false) {
                window.location.reload();
            } else {
                window.setTimeout(function () {
                    unlockingIds.delete(msgId);
                }, 3000);
            }
        } catch (_) {
            unlockingIds.delete(msgId);
        }
    }

    function setCountdownValue(el, nextText) {
        if (!el) return;
        if (el.textContent !== nextText) {
            el.textContent = nextText;
            if (!reduceMotion) {
                el.classList.remove("tick-pop");
                void el.offsetWidth;
                el.classList.add("tick-pop");
            }
        }
    }

    function updateSingleCountdown(el, nowMs) {
        const iso = el.getAttribute("data-countdown");
        if (!iso) return;
        const targetMs = Date.parse(iso);
        if (Number.isNaN(targetMs)) return;

        let diffSec = Math.floor((targetMs - nowMs) / 1000);
        if (diffSec <= 0) {
            diffSec = 0;
            const card = el.closest(".cassette-card");
            const msgId = card
                ? card.getAttribute("data-message-id")
                : activeModalMessage
                ? getMessagePublicId(activeModalMessage)
                : null;
            if (msgId) checkAndUnlockCapsule(msgId);
        }

        const days = Math.floor(diffSec / 86400);
        const hours = Math.floor((diffSec % 86400) / 3600);
        const minutes = Math.floor((diffSec % 3600) / 60);
        const seconds = diffSec % 60;

        setCountdownValue(el.querySelector('[data-cd="days"]'), pad2(days));
        setCountdownValue(el.querySelector('[data-cd="hours"]'), pad2(hours));
        setCountdownValue(el.querySelector('[data-cd="minutes"]'), pad2(minutes));
        setCountdownValue(el.querySelector('[data-cd="seconds"]'), pad2(seconds));
    }

    function updateAllCountdowns() {
        const nowMs = Date.now();
        document.querySelectorAll("[data-countdown]").forEach(function (el) {
            updateSingleCountdown(el, nowMs);
        });
    }

    if (document.querySelector("[data-countdown]") || detailCountdownRow) {
        updateAllCountdowns();
        window.setInterval(updateAllCountdowns, 1000);
    }

    syncGlobalAudioIndicators();
})();
