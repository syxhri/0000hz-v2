/**
 * 00.00 Hz — Skrip utama:
 * 1. Pemutar preview audio 30 detik dengan Gain Boost & Compressor agar volume jelas & bertenaga
 * 2. Web Audio API real-time beat detector (spectral flux + adaptive threshold) untuk seluruh web
 * 3. Kanvas gelombang lembut ala helai rambut (Silk Hair) dengan 4 gaya wave yang bisa diganti
 * 4. Tema Dark/Light + Favicon dinamis + Pengaturan Efek Website (tersimpan di localStorage)
 * 5. Autocomplete pencarian penerima & filter kategori ringkas
 * 6. Optimasi performa (pause rAF saat tab hidden/offscreen, cap DPR, GPU compositing)
 */

(function () {
    "use strict";

    const reduceMotion =
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const SVG_PLAY =
        '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>';
    const SVG_PLAY_LG =
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>';
    const SVG_PAUSE =
        '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>';
    const SVG_PAUSE_LG =
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>';

    // State global beat yang dapat dibaca halaman detail (/p/<public_id>)
    const beatState = {
        energy: 0,
        rms: 0,
        beat: 0,
        kick: 0,
        bass: 0,
        mid: 0,
        high: 0,
        hasSignal: false,
        timeData: null,
    };
    window.ZeroHzBeat = beatState;

    // =========================================================================
    // 0. Tema Dark/Light, Favicon Dinamis, Efek Website & Gaya Wave
    // =========================================================================
    const rootEl = document.documentElement;
    const faviconEl = document.getElementById("dynamic-favicon");
    const themeToggleBtn = document.getElementById("theme-toggle-btn");
    const fxMenuToggle = document.getElementById("fx-menu-toggle");
    const fxPopover = document.getElementById("fx-popover");

    const DARK_FAVICON =
        "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230c0c0e'/%3E%3Cpath d='M5 18c4-9 7-9 11 0s7 9 11 0' fill='none' stroke='%23f5f5f7' stroke-width='2.4' stroke-linecap='round'/%3E%3C/svg%3E";
    const LIGHT_FAVICON =
        "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23ffffff' stroke='%23111113' stroke-opacity='0.14' stroke-width='1.5'/%3E%3Cpath d='M5 18c4-9 7-9 11 0s7 9 11 0' fill='none' stroke='%23111113' stroke-width='2.4' stroke-linecap='round'/%3E%3C/svg%3E";

    function isLightTheme() {
        return rootEl.getAttribute("data-theme") === "light";
    }

    function applyTheme(theme) {
        const next = theme === "light" ? "light" : "dark";
        rootEl.setAttribute("data-theme", next);
        if (faviconEl) {
            faviconEl.setAttribute("href", next === "light" ? LIGHT_FAVICON : DARK_FAVICON);
        }
        try {
            localStorage.setItem("hz_theme", next);
        } catch (_) {}
        document.dispatchEvent(new CustomEvent("zeroHzThemeChanged", { detail: { theme: next } }));
    }

    function syncFxChips() {
        const curFx = rootEl.getAttribute("data-fx-mode") || "aura";
        const curWave = rootEl.getAttribute("data-wave-style") || "silk";
        document.querySelectorAll("[data-set-fx]").forEach(function (btn) {
            btn.classList.toggle("is-active", btn.getAttribute("data-set-fx") === curFx);
        });
        document.querySelectorAll("[data-set-wave]").forEach(function (btn) {
            btn.classList.toggle("is-active", btn.getAttribute("data-set-wave") === curWave);
        });
    }

    if (themeToggleBtn) {
        themeToggleBtn.addEventListener("click", function () {
            applyTheme(isLightTheme() ? "dark" : "light");
        });
    }

    if (fxMenuToggle && fxPopover) {
        syncFxChips();
        fxMenuToggle.addEventListener("click", function (e) {
            e.stopPropagation();
            const isOpen = !fxPopover.classList.contains("is-hidden");
            fxPopover.classList.toggle("is-hidden", isOpen);
            fxMenuToggle.setAttribute("aria-expanded", String(!isOpen));
        });

        fxPopover.addEventListener("click", function (e) {
            const fxBtn = e.target.closest("[data-set-fx]");
            if (fxBtn) {
                const mode = fxBtn.getAttribute("data-set-fx");
                rootEl.setAttribute("data-fx-mode", mode);
                try {
                    localStorage.setItem("hz_fx_mode", mode);
                } catch (_) {}
                syncFxChips();
                return;
            }
            const waveBtn = e.target.closest("[data-set-wave]");
            if (waveBtn) {
                const style = waveBtn.getAttribute("data-set-wave");
                rootEl.setAttribute("data-wave-style", style);
                try {
                    localStorage.setItem("hz_wave_style", style);
                } catch (_) {}
                syncFxChips();
            }
        });

        document.addEventListener("click", function (e) {
            if (!fxPopover.classList.contains("is-hidden")) {
                if (!fxPopover.contains(e.target) && !fxMenuToggle.contains(e.target)) {
                    fxPopover.classList.add("is-hidden");
                    fxMenuToggle.setAttribute("aria-expanded", "false");
                }
            }
        });
    }

    // =========================================================================
    // 1. Pemutar Audio Preview + Gain Boost + Beat Analyzer Real-Time
    // =========================================================================
    const audio = new Audio();
    audio.preload = "metadata";
    audio.volume = 1.0;

    // Audio element cadangan TANPA Web Audio API agar fallback CDN eksternal
    // tidak pernah dibisukan/diblokir CORS oleh browser
    const fallbackAudio = new Audio();
    fallbackAudio.preload = "metadata";
    fallbackAudio.volume = 1.0;

    function getActiveAudio() {
        return usedFallback ? fallbackAudio : audio;
    }

    const shockwaveLayer = document.getElementById("beat-shockwave-layer");

    function triggerShockwave(strength) {
        if (!shockwaveLayer || reduceMotion) return;
        const mode = rootEl.getAttribute("data-fx-mode") || "aura";
        if (mode !== "beat") return;
        if (shockwaveLayer.children.length >= 3) {
            shockwaveLayer.removeChild(shockwaveLayer.firstChild);
        }
        const ring = document.createElement("span");
        ring.className = "beat-ring-burst";
        ring.style.setProperty("--ring-strength", Math.min(1, strength).toFixed(2));
        shockwaveLayer.appendChild(ring);
        ring.addEventListener("animationend", function () {
            if (ring.parentNode) ring.parentNode.removeChild(ring);
        });
    }

    let audioCtx = null;
    let analyser = null;
    let gainNode = null;
    let compressor = null;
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
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.2;

            // Gain Boost ringan + Compressor transparan agar suara lantang tanpa pumping/putus-putus
            gainNode = audioCtx.createGain();
            gainNode.gain.value = 1.25;

            compressor = audioCtx.createDynamicsCompressor();
            compressor.threshold.setValueAtTime(-6, audioCtx.currentTime);
            compressor.knee.setValueAtTime(24, audioCtx.currentTime);
            compressor.ratio.setValueAtTime(2.5, audioCtx.currentTime);
            compressor.attack.setValueAtTime(0.015, audioCtx.currentTime);
            compressor.release.setValueAtTime(0.22, audioCtx.currentTime);

            mediaSource = audioCtx.createMediaElementSource(audio);
            mediaSource.connect(analyser);
            analyser.connect(gainNode);
            gainNode.connect(compressor);
            compressor.connect(audioCtx.destination);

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
    let currentClipStart = 0;
    let currentClipDuration = 30;
    let audioState = "idle"; // "idle" | "playing" | "paused"

    const waveStateLabel = document.getElementById("wave-state-label");
    const waveAudioState = document.getElementById("wave-audio-state");
    const detailPageCard = document.getElementById("detail-page-card");
    const detailProgressBar = document.getElementById("detail-progress-bar");
    const detailTimeCurrent = document.getElementById("detail-time-current");
    const detailTimeTotal = document.getElementById("detail-time-total");
    const headerEqSpans = Array.from(document.querySelectorAll("#header-eq-bars span"));
    const modalEqSpans = Array.from(document.querySelectorAll(".detail-wave-mini span"));

    function formatSeconds(sec) {
        if (!Number.isFinite(sec) || sec < 0) return "0:00";
        const total = Math.floor(sec);
        return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
    }

    function getTrackKeyFromButton(btn) {
        const msgId = btn.getAttribute("data-message-id");
        const url = btn.getAttribute("data-preview-url") || "";
        return msgId ? "msg-" + msgId : "url-" + url;
    }

    function clearInlineEqStyles() {
        for (let i = 0; i < headerEqSpans.length; i++) {
            headerEqSpans[i].style.transform = "";
            headerEqSpans[i].style.opacity = "";
        }
        for (let i = 0; i < modalEqSpans.length; i++) {
            modalEqSpans[i].style.height = "";
            modalEqSpans[i].style.opacity = "";
        }
        rootEl.style.setProperty("--beat-energy", "0");
        rootEl.style.setProperty("--beat-pulse", "0");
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
            if (audioState === "playing") waveAudioState.textContent = "BEAT SYNC";
            else if (audioState === "paused") waveAudioState.textContent = "PAUSED";
            else waveAudioState.textContent = "SILK";
        }
    }

    function syncAllTrackUI() {
        const activeEl = getActiveAudio();
        const relTime = Math.max(0, activeEl.currentTime - currentClipStart);
        const effDur =
            activeEl.duration && Number.isFinite(activeEl.duration)
                ? Math.min(currentClipDuration, Math.max(1, activeEl.duration - currentClipStart))
                : currentClipDuration;
        const pct = Math.min(100, (relTime / Math.max(1, effDur)) * 100);

        // Hentikan otomatis tepat di akhir bagian lagu yang dipilih pengirim
        if (audioState === "playing" && activeEl.currentTime >= currentClipStart + currentClipDuration) {
            stopBothAudio();
            activeEl.currentTime = currentClipStart;
            resetAudioState();
            return;
        }

        document.querySelectorAll(".preview-btn").forEach(function (btn) {
            const btnKey = getTrackKeyFromButton(btn);
            const isMatch = currentKey && btnKey === currentKey;
            const icon = btn.querySelector(".preview-icon");
            const label = btn.querySelector(".preview-label");
            const isLarge = btn.classList.contains("preview-btn-lg");

            btn.classList.toggle("is-active", Boolean(isMatch && audioState === "playing"));
            btn.classList.toggle("is-paused", Boolean(isMatch && audioState === "paused"));

            if (isMatch && audioState === "playing") {
                if (icon) icon.innerHTML = isLarge ? SVG_PAUSE_LG : SVG_PAUSE;
                if (label) label.textContent = "Jeda";
            } else if (isMatch && audioState === "paused") {
                if (icon) icon.innerHTML = isLarge ? SVG_PLAY_LG : SVG_PLAY;
                if (label) label.textContent = "Lanjut";
            } else {
                if (icon) icon.innerHTML = isLarge ? SVG_PLAY_LG : SVG_PLAY;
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

        if (detailPageCard) {
            const pubId = detailPageCard.getAttribute("data-message-id");
            const detailKey = pubId ? "msg-" + pubId : null;
            const isDetailMatch = Boolean(currentKey && detailKey === currentKey);
            detailPageCard.classList.toggle("is-playing", isDetailMatch && audioState === "playing");
            detailPageCard.classList.toggle("is-paused", isDetailMatch && audioState === "paused");

            if (detailProgressBar) {
                detailProgressBar.style.width =
                    isDetailMatch && audioState !== "idle" ? pct.toFixed(1) + "%" : "0%";
            }
            if (detailTimeCurrent) {
                detailTimeCurrent.textContent =
                    isDetailMatch && audioState !== "idle" ? formatSeconds(activeEl.currentTime) : "0:00";
            }
            if (detailTimeTotal) {
                detailTimeTotal.textContent =
                    isDetailMatch && activeEl.duration && Number.isFinite(activeEl.duration)
                        ? formatSeconds(activeEl.duration)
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

    function stopBothAudio() {
        audio.pause();
        fallbackAudio.pause();
    }

    function playViaFallback() {
        if (!currentFallbackUrl || usedFallback) {
            resetAudioState();
            return;
        }
        usedFallback = true;
        audio.pause();
        fallbackAudio.src = currentFallbackUrl;
        fallbackAudio.currentTime = 0;
        syncAllTrackUI();
        fallbackAudio.play().catch(resetAudioState);
    }

    function togglePreview(btn) {
        const url = btn.getAttribute("data-preview-url");
        if (!url) return;

        const key = getTrackKeyFromButton(btn);
        const title = btn.getAttribute("data-song-title") || "";
        const fallbackUrl = btn.getAttribute("data-fallback-url") || "";

        if (currentKey === key && audioState === "playing") {
            stopBothAudio();
            audioState = "paused";
            syncAllTrackUI();
            return;
        }

        if (currentKey === key && audioState === "paused") {
            const activeEl = getActiveAudio();
            if (!usedFallback) ensureWebAudio();
            audioState = "playing";
            syncAllTrackUI();
            activeEl.play().catch(function () {
                if (!usedFallback) playViaFallback();
                else resetAudioState();
            });
            return;
        }

        stopBothAudio();

        currentKey = key;
        currentUrl = url;
        currentFallbackUrl = fallbackUrl;
        usedFallback = false;
        currentTitle = title;
        currentClipStart = Math.max(0, Math.min(25, parseFloat(btn.getAttribute("data-clip-start") || "0") || 0));
        currentClipDuration = Math.max(5, Math.min(30, parseFloat(btn.getAttribute("data-clip-duration") || "30") || 30));
        audioState = "playing";

        const seekToClipStart = function (el) {
            if (currentClipStart > 0) {
                const applySeek = function () {
                    try { el.currentTime = currentClipStart; } catch (_) {}
                };
                if (el.readyState >= 1) applySeek();
                else el.addEventListener("loadedmetadata", applySeek, { once: true });
            }
        };

        const isSameOrigin = url.startsWith("/") || url.startsWith(window.location.origin);
        if (isSameOrigin) {
            ensureWebAudio();
            audio.src = url;
            seekToClipStart(audio);
            syncAllTrackUI();
            audio.play().catch(function () {
                playViaFallback();
            });
        } else {
            usedFallback = true;
            fallbackAudio.src = url;
            seekToClipStart(fallbackAudio);
            syncAllTrackUI();
            fallbackAudio.play().catch(resetAudioState);
        }
    }

    function seekTrack(trackEl, clientX) {
        const rect = trackEl.getBoundingClientRect();
        if (!rect.width) return;
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        const targetMsgId = trackEl.getAttribute("data-progress-for");
        const targetKey = targetMsgId ? "msg-" + targetMsgId : null;
        const activeEl = getActiveAudio();
        if (targetKey && currentKey === targetKey && activeEl.duration && Number.isFinite(activeEl.duration)) {
            activeEl.currentTime = ratio * activeEl.duration;
            syncAllTrackUI();
        }
    }

    audio.addEventListener("timeupdate", function () { if (!usedFallback) syncAllTrackUI(); });
    audio.addEventListener("loadedmetadata", function () { if (!usedFallback) syncAllTrackUI(); });
    audio.addEventListener("ended", function () {
        if (!usedFallback) {
            audio.currentTime = 0;
            resetAudioState();
        }
    });
    audio.addEventListener("error", function () {
        if (!usedFallback && audioState === "playing") {
            playViaFallback();
        }
    });

    fallbackAudio.addEventListener("timeupdate", function () { if (usedFallback) syncAllTrackUI(); });
    fallbackAudio.addEventListener("loadedmetadata", function () { if (usedFallback) syncAllTrackUI(); });
    fallbackAudio.addEventListener("ended", function () {
        if (usedFallback) {
            fallbackAudio.currentTime = 0;
            resetAudioState();
        }
    });
    fallbackAudio.addEventListener("error", function () {
        if (usedFallback) resetAudioState();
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
            stopBothAudio();
            try {
                audio.currentTime = 0;
                fallbackAudio.currentTime = 0;
            } catch (_) {}
            resetAudioState();
        },
        playClip: function (url, fallbackUrl, title, startSec, durSec) {
            stopBothAudio();
            currentKey = "clip-preview";
            currentUrl = url;
            currentFallbackUrl = fallbackUrl || "";
            usedFallback = false;
            currentTitle = title || "";
            currentClipStart = Math.max(0, Math.min(25, Number(startSec) || 0));
            currentClipDuration = Math.max(5, Math.min(30, Number(durSec) || 30));
            audioState = "playing";
            ensureWebAudio();
            audio.src = url;
            const apply = function () {
                try { audio.currentTime = currentClipStart; } catch (_) {}
            };
            audio.addEventListener("loadedmetadata", apply, { once: true });
            audio.play().catch(playViaFallback);
            syncAllTrackUI();
        },
        sync: syncAllTrackUI,
    };

    // =========================================================================
    // 2. Pembaca Beat & Energi Audio Real-Time (Kick-Locked, Lebih Akurat)
    // =========================================================================
    let rollingBass = 0.14;
    let prevBass = 0;
    let beatPulse = 0;
    let kickImpulse = 0;
    let smoothBass = 0;
    let smoothMid = 0;
    let smoothHigh = 0;
    let smoothOverall = 0;
    let lastBeatTime = 0;
    let lastRingTime = 0;
    let silentFrames = 0;

    function smoothAsym(cur, tgt, attack, release) {
        return cur + (tgt - cur) * (tgt > cur ? attack : release);
    }

    function readLiveAudioMetrics() {
        if (audioState !== "playing") {
            beatPulse *= 0.8;
            kickImpulse *= 0.74;
            smoothBass *= 0.84;
            smoothMid *= 0.84;
            smoothHigh *= 0.84;
            smoothOverall *= 0.84;
            prevBass = 0;
            silentFrames = 0;
            beatState.energy = smoothOverall;
            beatState.rms = smoothOverall;
            beatState.beat = beatPulse;
            beatState.kick = kickImpulse;
            beatState.bass = smoothBass;
            beatState.mid = smoothMid;
            beatState.high = smoothHigh;
            beatState.hasSignal = false;
            beatState.timeData = null;
            return beatState;
        }

        let rawRms = 0;
        let rawBass = 0;
        let rawMid = 0;
        let rawHigh = 0;
        let rawOverall = 0;
        let analyserAlive = false;

        if (webAudioReady && analyser && freqData && timeData && !usedFallback) {
            analyser.getByteTimeDomainData(timeData);
            analyser.getByteFrequencyData(freqData);

            // True RMS loudness dari time-domain waveform (paling akurat mengikuti beat di semua genre!)
            let sq = 0;
            for (let i = 0; i < timeData.length; i++) {
                const n = (timeData[i] - 128) / 128;
                sq += n * n;
            }
            rawRms = Math.min(1, Math.sqrt(sq / timeData.length) * 3.1);

            let bassSum = 0;
            let bassPeak = 0;
            for (let i = 0; i <= 3; i++) {
                const v = freqData[i] / 255;
                bassSum += v;
                if (v > bassPeak) bassPeak = v;
            }
            if (rawRms > 0.02 || bassPeak > 0.06) {
                analyserAlive = true;
                silentFrames = 0;
                rawBass = Math.min(1, (bassSum / 4) * 0.45 + bassPeak * 0.65);

                let midSum = 0;
                for (let i = 4; i <= 16; i++) midSum += freqData[i];
                rawMid = Math.min(1, (midSum / (13 * 255)) * 1.25);

                let highSum = 0;
                for (let i = 17; i <= 42; i++) highSum += freqData[i];
                rawHigh = Math.min(1, (highSum / (26 * 255)) * 1.4);

                rawOverall = Math.min(1, rawRms * 0.55 + rawBass * 0.45);
            } else {
                silentFrames += 1;
            }
        } else {
            silentFrames += 1;
        }

        if (!analyserAlive && silentFrames > 20) {
            const t = audio.currentTime || performance.now() * 0.001;
            const pulseWave = Math.pow(Math.max(0, Math.sin(t * Math.PI * 2.0)), 6);
            rawRms = 0.25 + pulseWave * 0.55;
            rawBass = 0.22 + pulseWave * 0.65;
            rawMid = 0.2 + Math.abs(Math.sin(t * 3.1)) * 0.35;
            rawHigh = 0.16 + Math.abs(Math.cos(t * 5.2)) * 0.25;
            rawOverall = Math.min(1, rawRms * 0.6 + rawBass * 0.4);
        }

        // Attack hampir instan agar visual tepat di beat, decay halus agar tidak patah
        smoothBass = smoothAsym(smoothBass, rawBass, 0.92, 0.24);
        smoothMid = smoothAsym(smoothMid, rawMid, 0.78, 0.22);
        smoothHigh = smoothAsym(smoothHigh, rawHigh, 0.7, 0.22);
        smoothOverall = smoothAsym(smoothOverall, rawOverall, 0.88, 0.22);

        const nowMs = performance.now();
        const combinedEnergy = rawBass * 0.65 + rawRms * 0.35;
        const flux = Math.max(0, combinedEnergy - prevBass);
        prevBass = combinedEnergy;
        rollingBass = rollingBass * 0.86 + combinedEnergy * 0.14;

        const isKick =
            nowMs - lastBeatTime > 180 &&
            combinedEnergy > 0.24 &&
            (flux > 0.06 || combinedEnergy > rollingBass * 1.15);

        if (isKick) {
            const strength = Math.min(1, 0.55 + flux * 4.5 + (combinedEnergy - rollingBass) * 2.2);
            beatPulse = Math.max(beatPulse, strength);
            kickImpulse = 1.0;
            lastBeatTime = nowMs;
            if (nowMs - lastRingTime > 220) {
                triggerShockwave(strength);
                lastRingTime = nowMs;
            }
        } else {
            beatPulse *= 0.82;
            kickImpulse *= 0.72;
        }

        const hasSignal = rawOverall > 0.015 || smoothOverall > 0.015;

        if (hasSignal) {
            const headerBins = [1, 3, 6, 12, 24];
            for (let i = 0; i < headerEqSpans.length; i++) {
                const v = analyserAlive
                    ? (freqData[headerBins[i]] || 0) / 255
                    : Math.min(1, smoothBass * (0.7 + (i % 2) * 0.35));
                const scale = Math.max(0.2, Math.min(1.45, 0.2 + v * 1.2 + kickImpulse * 0.25));
                headerEqSpans[i].style.transform = "scaleY(" + scale.toFixed(2) + ")";
                headerEqSpans[i].style.opacity = Math.min(1, 0.45 + v * 0.55).toFixed(2);
            }

            if (modalEqSpans.length && detailPageCard && detailPageCard.classList.contains("is-playing")) {
                const modalBins = [1, 2, 4, 8, 14, 24];
                for (let i = 0; i < modalEqSpans.length; i++) {
                    const v = analyserAlive
                        ? (freqData[modalBins[i]] || 0) / 255
                        : Math.min(1, smoothMid + kickImpulse * 0.4);
                    const px = Math.max(3, Math.round(3 + v * 15 + kickImpulse * 3));
                    modalEqSpans[i].style.height = px + "px";
                    modalEqSpans[i].style.opacity = Math.min(1, 0.48 + v * 0.52).toFixed(2);
                }
            }

            rootEl.style.setProperty("--beat-energy", Math.min(1, smoothOverall * 1.3).toFixed(3));
            rootEl.style.setProperty("--beat-pulse", Math.min(1, beatPulse).toFixed(3));
            rootEl.style.setProperty("--beat-kick", Math.min(1, kickImpulse).toFixed(3));
        } else {
            rootEl.style.setProperty("--beat-energy", "0");
            rootEl.style.setProperty("--beat-pulse", "0");
            rootEl.style.setProperty("--beat-kick", "0");
        }

        beatState.energy = smoothOverall;
        beatState.rms = rawRms;
        beatState.beat = beatPulse;
        beatState.kick = kickImpulse;
        beatState.bass = smoothBass;
        beatState.mid = smoothMid;
        beatState.high = smoothHigh;
        beatState.hasSignal = hasSignal;
        beatState.timeData = analyserAlive ? timeData : null;
        return beatState;
    }

    // Loop audio metrics tetap berjalan saat berada di halaman tanpa #hz-canvas (mis. halaman detail)
    const canvas = document.getElementById("hz-canvas");
    if (!canvas && !reduceMotion) {
        function audioOnlyLoop() {
            readLiveAudioMetrics();
            window.requestAnimationFrame(audioOnlyLoop);
        }
        window.requestAnimationFrame(audioOnlyLoop);
    }

    // =========================================================================
    // 3. Kanvas Gelombang Beranda — Soft Silk Hair (Lembut seperti Rambut)
    // =========================================================================
    if (canvas && canvas.getContext) {
        const ctx = canvas.getContext("2d");
        const POINTS = 52;
        const STRAND_COUNT = 10;
        const strands = Array.from({ length: STRAND_COUNT }, function () {
            return new Float32Array(POINTS);
        });

        let phase = 0;
        let currentAmp = 0.55;
        let currentSpeed = 0.011;
        let pointerX = 0.5;
        let smoothPointerX = 0.5;
        let pointerActive = false;
        let pointerEnergy = 0;
        let isCanvasVisible = true;
        let rafId = null;

        function resizeCanvas() {
            const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
            const rect = canvas.getBoundingClientRect();
            canvas.width = Math.max(280, Math.floor(rect.width * dpr));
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

        function renderFrame() {
            if (!isCanvasVisible || document.hidden) {
                rafId = null;
                return;
            }

            const rect = canvas.getBoundingClientRect();
            const w = rect.width;
            const h = rect.height;
            const mid = h / 2;
            const light = isLightTheme();
            const rgb = light ? "18, 18, 22" : "255, 255, 255";
            const style = rootEl.getAttribute("data-wave-style") || "silk";

            ctx.clearRect(0, 0, w, h);

            const metrics = readLiveAudioMetrics();

            const hoverAllowed = audioState !== "playing";
            const tgtPointer = hoverAllowed && pointerActive ? 1 : 0;
            pointerEnergy += (tgtPointer - pointerEnergy) * (tgtPointer > pointerEnergy ? 0.1 : 0.06);
            smoothPointerX += (pointerX - smoothPointerX) * 0.12;

            const ampBoost =
                audioState === "playing"
                    ? 0.35 + metrics.energy * 1.05 + metrics.kick * 0.85
                    : audioState === "paused"
                    ? 0.2
                    : 0.42 + pointerEnergy * 0.18;
            currentAmp += (ampBoost - currentAmp) * (ampBoost > currentAmp ? 0.72 : 0.18);
            currentSpeed =
                audioState === "playing"
                    ? 0.018 + metrics.energy * 0.045 + metrics.kick * 0.03
                    : audioState === "paused"
                    ? 0.004
                    : 0.012;

            // Mode 1: PULSE (Breathing Orb & Concentric Beat Rings)
            if (style === "pulse") {
                const baseR = Math.min(w, h) * 0.2;
                const liveR = baseR + metrics.energy * baseR * 1.05 + metrics.kick * baseR * 0.5;
                for (let r = 3; r >= 0; r--) {
                    const rr = liveR + r * (14 + metrics.kick * 12) + Math.sin(phase * 1.4 + r) * 3;
                    const op = (0.55 - r * 0.12) * (light ? 0.85 : 1);
                    ctx.beginPath();
                    ctx.arc(w / 2, mid, Math.max(6, rr), 0, Math.PI * 2);
                    ctx.strokeStyle = "rgba(" + rgb + ", " + Math.max(0.06, op).toFixed(3) + ")";
                    ctx.lineWidth = r === 0 ? 1.8 + metrics.kick : 0.9;
                    ctx.stroke();
                }
                const orbGrad = ctx.createRadialGradient(w / 2, mid, 2, w / 2, mid, liveR);
                orbGrad.addColorStop(0, "rgba(" + rgb + ", " + (0.28 + metrics.kick * 0.25).toFixed(3) + ")");
                orbGrad.addColorStop(1, "rgba(" + rgb + ", 0)");
                ctx.fillStyle = orbGrad;
                ctx.beginPath();
                ctx.arc(w / 2, mid, liveR, 0, Math.PI * 2);
                ctx.fill();
            }
            // Mode 2: LINE (Single Calligraphic Waveform Curve from live time-domain audio)
            else if (style === "line") {
                const pts = [];
                const td = metrics.timeData;
                for (let i = 0; i < POINTS; i++) {
                    const t = i / (POINTS - 1);
                    const env = Math.pow(Math.sin(t * Math.PI), 1.3);
                    let yOff;
                    if (td && audioState === "playing") {
                        const idx = Math.min(td.length - 1, Math.floor(t * (td.length - 1)));
                        const raw = (td[idx] - 128) / 128;
                        yOff = raw * h * 1.45 * env * (0.85 + metrics.kick * 0.45);
                    } else {
                        yOff = Math.sin(t * Math.PI * 2.2 + phase * 1.4) * h * 0.16 * env * currentAmp;
                    }
                    strands[0][i] += (yOff - strands[0][i]) * 0.68;
                    pts.push({ x: t * w, y: mid + Math.max(-h * 0.44, Math.min(h * 0.44, strands[0][i])) });
                }
                ctx.save();
                traceSmoothSpline(pts);
                ctx.lineCap = "round";
                ctx.lineJoin = "round";
                ctx.strokeStyle = "rgba(" + rgb + ", " + (light ? "0.88" : "0.94") + ")";
                ctx.lineWidth = 2.0 + metrics.kick * 1.1;
                if (!light) {
                    ctx.shadowColor = "rgba(255, 255, 255, 0.35)";
                    ctx.shadowBlur = 10 + metrics.kick * 14;
                }
                ctx.stroke();
                ctx.restore();
            }
            // Mode 3: WAVE (Layered Ocean Sine Swells) & Mode 4: SILK (Soft Flowing Hair Strands)
            else {
                const isOcean = style === "wave";
                const count = isOcean ? 4 : 9;
                for (let s = 0; s < count; s++) {
                    const norm = count === 1 ? 0 : s / (count - 1) - 0.5;
                    const state = strands[s];
                    const pts = [];
                    const freq = isOcean ? 1.6 + s * 0.35 : 1.55 + s * 0.12;
                    const sp = isOcean ? 0.9 + s * 0.22 : 0.78 + (s % 4) * 0.16;

                    for (let i = 0; i < POINTS; i++) {
                        const t = i / (POINTS - 1);
                        const env = Math.pow(Math.sin(t * Math.PI), isOcean ? 0.85 : 1.4);
                        const pDist = Math.abs(t - smoothPointerX);
                        const pBoost =
                            pointerEnergy > 0.01 ? Math.exp(-Math.pow(pDist * 3.8, 2)) * pointerEnergy * 0.65 : 0;

                        const flow =
                            Math.sin(t * Math.PI * freq + phase * sp + s * 0.45) * 0.65 +
                            Math.sin(t * Math.PI * (freq * 0.55) - phase * (sp * 0.7) + s * 0.8) * 0.35;

                        const rawY =
                            (flow * currentAmp * (1 + pBoost) * (h * 0.38) +
                                norm * (isOcean ? h * 0.18 : h * 0.12)) *
                            env;
                        const clamped = Math.max(-h * 0.45, Math.min(h * 0.45, rawY));
                        const ease = audioState === "playing" ? 0.62 + metrics.kick * 0.25 : 0.1;
                        state[i] += (clamped - state[i]) * ease;
                        pts.push({ x: t * w, y: mid + state[i] });
                    }

                    const centerDist = Math.abs(norm) * 2;
                    const alpha =
                        Math.min(0.95, (1 - centerDist * 0.7) * 0.56 + metrics.kick * 0.25) *
                        (light ? 0.9 : 1);

                    ctx.save();
                    traceSmoothSpline(pts);
                    ctx.lineCap = "round";
                    ctx.lineJoin = "round";
                    ctx.strokeStyle = "rgba(" + rgb + ", " + alpha.toFixed(3) + ")";
                    ctx.lineWidth = s === Math.floor(count / 2) ? 1.65 + metrics.kick * 0.9 : 0.85 + (1 - centerDist) * 0.55;
                    ctx.stroke();

                    if (isOcean && s < 2) {
                        ctx.lineTo(w, h);
                        ctx.lineTo(0, h);
                        ctx.closePath();
                        ctx.fillStyle = "rgba(" + rgb + ", " + (0.04 + metrics.energy * 0.05).toFixed(3) + ")";
                        ctx.fill();
                    }
                    ctx.restore();
                }
            }

            if (!reduceMotion) {
                phase += currentSpeed;
                rafId = window.requestAnimationFrame(renderFrame);
            }
        }

        function resumeCanvasLoop() {
            if (!rafId && isCanvasVisible && !document.hidden) {
                rafId = window.requestAnimationFrame(renderFrame);
            }
        }

        if ("IntersectionObserver" in window) {
            const cObs = new IntersectionObserver(function (entries) {
                isCanvasVisible = entries.some(function (e) {
                    return e.isIntersecting;
                });
                if (isCanvasVisible) resumeCanvasLoop();
            });
            cObs.observe(canvas);
        }

        document.addEventListener("visibilitychange", function () {
            if (!document.hidden) resumeCanvasLoop();
        });

        resizeCanvas();
        window.addEventListener("resize", resizeCanvas, { passive: true });
        renderFrame();
    }

    // =========================================================================
    // 4. Hero Frequency Lock-In
    // =========================================================================
    const heroFreqEl = document.getElementById("hero-freq-display");
    if (heroFreqEl && !reduceMotion) {
        const digitsEl = heroFreqEl.querySelector(".freq-digits");
        if (digitsEl) {
            const target = heroFreqEl.getAttribute("data-target-freq") || "00.00";
            const duration = 700;
            const start = performance.now();

            function stepTuner(now) {
                const progress = Math.min(1, (now - start) / duration);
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
    // 5. Custom Styled Dropdowns & Autocomplete Pencarian Penerima
    // =========================================================================
    function closeAllDropdowns(except) {
        document.querySelectorAll(".custom-dropdown").forEach(function (dd) {
            if (dd === except) return;
            const menu = dd.querySelector(".dropdown-menu");
            const trig = dd.querySelector(".dropdown-trigger");
            if (menu) menu.classList.add("is-hidden");
            if (trig) trig.setAttribute("aria-expanded", "false");
            dd.classList.remove("is-open");
        });
    }

    document.querySelectorAll(".custom-dropdown").forEach(function (dd) {
        const trigger = dd.querySelector(".dropdown-trigger");
        const menu = dd.querySelector(".dropdown-menu");
        const valueEl = dd.querySelector(".dropdown-value");
        const hiddenInput = dd.querySelector("input[type='hidden']");
        const autoSubmit = dd.getAttribute("data-auto-submit") === "true";

        if (!trigger || !menu || !hiddenInput) return;

        trigger.addEventListener("click", function (e) {
            e.stopPropagation();
            const isOpen = !menu.classList.contains("is-hidden");
            closeAllDropdowns(dd);
            menu.classList.toggle("is-hidden", isOpen);
            trigger.setAttribute("aria-expanded", String(!isOpen));
            dd.classList.toggle("is-open", !isOpen);
        });

        menu.querySelectorAll(".dropdown-option").forEach(function (opt) {
            opt.addEventListener("click", function () {
                const val = opt.getAttribute("data-value") || "";
                const label =
                    opt.getAttribute("data-label") || opt.textContent.replace(/\s+/g, " ").trim();
                hiddenInput.value = val;
                if (valueEl) valueEl.textContent = label;
                menu.querySelectorAll(".dropdown-option").forEach(function (o) {
                    o.classList.toggle("is-selected", o === opt);
                });
                closeAllDropdowns();
                hiddenInput.dispatchEvent(new Event("change", { bubbles: true }));
                if (autoSubmit) {
                    const form = dd.closest("form");
                    if (form) form.submit();
                }
            });
        });
    });

    document.addEventListener("click", function (e) {
        if (!e.target.closest(".custom-dropdown")) {
            closeAllDropdowns();
        }
    });

    const searchInput = document.getElementById("search-recipient-input");
    const searchClearBtn = document.getElementById("search-clear-btn");
    const suggestList = document.getElementById("recipient-suggest-list");
    const searchForm = document.getElementById("search-recipient-form");

    if (searchInput && suggestList) {
        let suggestTimer = null;
        let suggestAbort = null;
        let activeIdx = -1;
        let currentItems = [];
        let isSearchFocused = false;

        function syncClearBtn() {
            if (searchClearBtn) {
                searchClearBtn.classList.toggle("is-hidden", !searchInput.value.trim());
            }
        }

        function cancelPendingSuggest() {
            window.clearTimeout(suggestTimer);
            suggestTimer = null;
            if (suggestAbort) {
                suggestAbort.abort();
                suggestAbort = null;
            }
        }

        function closeSuggestions() {
            cancelPendingSuggest();
            suggestList.classList.add("is-hidden");
            searchInput.setAttribute("aria-expanded", "false");
            activeIdx = -1;
        }

        function renderSuggestions(items) {
            // Jangan pernah buka ulang dropdown bila input sudah tidak fokus / sudah ditutup
            if (!isSearchFocused) return;
            currentItems = items || [];
            activeIdx = -1;
            suggestList.replaceChildren();
            if (!currentItems.length) {
                closeSuggestions();
                return;
            }
            const header = document.createElement("li");
            header.className = "autocomplete-header mono-text";
            header.textContent = "SARAN PENERIMA";
            header.setAttribute("aria-hidden", "true");
            suggestList.appendChild(header);

            currentItems.forEach(function (name) {
                const li = document.createElement("li");
                li.className = "autocomplete-item";
                li.setAttribute("role", "option");
                li.textContent = name;
                li.addEventListener("mousedown", function (e) {
                    e.preventDefault();
                    searchInput.value = name;
                    syncClearBtn();
                    isSearchFocused = false;
                    closeSuggestions();
                    if (searchForm) searchForm.submit();
                });
                suggestList.appendChild(li);
            });
            suggestList.classList.remove("is-hidden");
            searchInput.setAttribute("aria-expanded", "true");
        }

        async function fetchSuggestions(q) {
            cancelPendingSuggest();
            if (!isSearchFocused) return;
            const ctrl = new AbortController();
            suggestAbort = ctrl;
            try {
                const resp = await fetch(
                    "/api/recipients/suggest?q=" + encodeURIComponent(q) + "&limit=7",
                    { signal: ctrl.signal, headers: { Accept: "application/json" } }
                );
                if (!resp.ok || suggestAbort !== ctrl) return;
                const data = await resp.json();
                if (suggestAbort !== ctrl || !isSearchFocused) return;
                renderSuggestions(data.suggestions || []);
            } catch (_) {}
        }

        syncClearBtn();

        searchInput.addEventListener("input", function () {
            syncClearBtn();
            window.clearTimeout(suggestTimer);
            const q = searchInput.value.trim();
            if (!q) {
                closeSuggestions();
                return;
            }
            suggestTimer = window.setTimeout(function () {
                fetchSuggestions(q);
            }, 220);
        });

        searchInput.addEventListener("focus", function () {
            isSearchFocused = true;
            const q = searchInput.value.trim();
            if (q) {
                fetchSuggestions(q);
            }
        });

        searchInput.addEventListener("blur", function () {
            isSearchFocused = false;
            window.setTimeout(closeSuggestions, 120);
        });

        if (searchClearBtn) {
            searchClearBtn.addEventListener("click", function () {
                searchInput.value = "";
                currentItems = [];
                isSearchFocused = false;
                syncClearBtn();
                closeSuggestions();
                searchInput.focus();
            });
        }

        document.addEventListener("click", function (e) {
            if (!e.target.closest(".search-autocomplete-wrap")) {
                isSearchFocused = false;
                closeSuggestions();
            }
        });

        searchInput.addEventListener("keydown", function (e) {
            const opts = suggestList.querySelectorAll(".autocomplete-item");
            if (!opts.length || suggestList.classList.contains("is-hidden")) return;
            if (e.key === "ArrowDown") {
                e.preventDefault();
                activeIdx = (activeIdx + 1) % opts.length;
                opts.forEach(function (el, i) {
                    el.classList.toggle("is-active", i === activeIdx);
                });
            } else if (e.key === "ArrowUp") {
                e.preventDefault();
                activeIdx = activeIdx <= 0 ? opts.length - 1 : activeIdx - 1;
                opts.forEach(function (el, i) {
                    el.classList.toggle("is-active", i === activeIdx);
                });
            } else if (e.key === "Enter" && activeIdx >= 0) {
                e.preventDefault();
                searchInput.value = currentItems[activeIdx];
                closeSuggestions();
                if (searchForm) searchForm.submit();
            } else if (e.key === "Escape") {
                closeSuggestions();
            }
        });
    }

    // =========================================================================
    // 6. Spotlight Kursor (Desktop Only), Scroll Dial & Scroll Reveal
    // =========================================================================
    const isFinePointer = window.matchMedia && window.matchMedia("(pointer: fine)").matches;
    const spotlightEl = document.getElementById("ambient-spotlight");
    if (spotlightEl && !reduceMotion && isFinePointer) {
        let targetX = window.innerWidth * 0.5;
        let targetY = window.innerHeight * 0.25;
        let curX = targetX;
        let curY = targetY;
        let rafSpot = null;

        function animateSpot() {
            curX += (targetX - curX) * 0.09;
            curY += (targetY - curY) * 0.09;
            spotlightEl.style.transform =
                "translate3d(" + (curX - 240).toFixed(1) + "px, " + (curY - 240).toFixed(1) + "px, 0)";
            if (Math.abs(targetX - curX) > 0.6 || Math.abs(targetY - curY) > 0.6) {
                rafSpot = window.requestAnimationFrame(animateSpot);
            } else {
                rafSpot = null;
            }
        }

        window.addEventListener(
            "mousemove",
            function (e) {
                targetX = e.clientX;
                targetY = e.clientY;
                spotlightEl.classList.add("is-active");
                if (!rafSpot) rafSpot = window.requestAnimationFrame(animateSpot);
            },
            { passive: true }
        );
    }

    if (!reduceMotion && isFinePointer) {
        document.querySelectorAll(".cassette-card").forEach(function (card) {
            card.addEventListener(
                "mousemove",
                function (e) {
                    const rect = card.getBoundingClientRect();
                    card.style.setProperty("--card-x", e.clientX - rect.left + "px");
                    card.style.setProperty("--card-y", e.clientY - rect.top + "px");
                },
                { passive: true }
            );
        });
    }

    const dialNeedle = document.getElementById("dial-needle");
    const dialTrack = document.getElementById("dial-ruler-track");
    if (dialNeedle && !reduceMotion) {
        let ticking = false;
        function updateDialNeedle() {
            const maxScroll = Math.max(
                1,
                document.documentElement.scrollHeight - window.innerHeight
            );
            const ratio = Math.max(0, Math.min(1, window.scrollY / maxScroll));
            const trackW = dialTrack ? dialTrack.getBoundingClientRect().width : 600;
            const maxTravel = Math.max(80, Math.min(200, trackW * 0.24));
            // Di paling atas (ratio=0) tepat di 00.00 (0px), lalu bergerak mulus ke kanan-kiri saat scroll
            const shift = Math.sin(ratio * Math.PI * 2) * maxTravel;
            dialNeedle.style.transform = "translateX(" + shift.toFixed(1) + "px)";
            ticking = false;
        }
        updateDialNeedle();
        window.addEventListener(
            "scroll",
            function () {
                if (ticking) return;
                ticking = true;
                window.requestAnimationFrame(updateDialNeedle);
            },
            { passive: true }
        );
    }

    const revealItems = Array.from(document.querySelectorAll(".reveal-item"));
    if (revealItems.length > 0) {
        if (!reduceMotion && "IntersectionObserver" in window) {
            const observer = new IntersectionObserver(
                function (entries) {
                    let batch = 0;
                    entries.forEach(function (entry) {
                        if (entry.isIntersecting) {
                            entry.target.style.setProperty("--reveal-delay", batch * 55 + "ms");
                            entry.target.classList.add("is-visible");
                            observer.unobserve(entry.target);
                            batch += 1;
                        }
                    });
                },
                { threshold: 0.06, rootMargin: "0px 0px -20px 0px" }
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
    // 7. Zona Waktu Otomatis & Jam Live
    // =========================================================================
    const BULAN_ID_SHORT = [
        "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
        "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
    ];

    function getVisitorTimezoneInfo() {
        const now = new Date();
        const offsetMin = now.getTimezoneOffset();
        const utcHours = -offsetMin / 60;
        const sign = utcHours >= 0 ? "+" : "-";
        const absH = Math.abs(utcHours);
        const hPart = Math.floor(absH);
        const mPart = Math.round((absH - hPart) * 60);
        const utcLabel =
            "UTC" + sign + hPart + (mPart ? ":" + String(mPart).padStart(2, "0") : "");

        let shortName = utcLabel;
        if (offsetMin === -420) shortName = "WIB";
        else if (offsetMin === -480) shortName = "WITA";
        else if (offsetMin === -540) shortName = "WIT";
        return {
            shortName: shortName,
            badgeLabel: shortName === utcLabel ? utcLabel : shortName + " (" + utcLabel + ")",
        };
    }

    function formatLocalDisplay(isoStr) {
        if (!isoStr) return "";
        const d = new Date(isoStr);
        if (Number.isNaN(d.getTime())) return "";
        const tz = getVisitorTimezoneInfo();
        return (
            String(d.getDate()).padStart(2, "0") +
            " " +
            BULAN_ID_SHORT[d.getMonth()] +
            " " +
            d.getFullYear() +
            ", " +
            String(d.getHours()).padStart(2, "0") +
            ":" +
            String(d.getMinutes()).padStart(2, "0") +
            " " +
            tz.shortName
        );
    }

    const footerTzEl = document.getElementById("footer-timezone");
    if (footerTzEl) footerTzEl.textContent = getVisitorTimezoneInfo().badgeLabel;

    document.querySelectorAll("[data-local-time]").forEach(function (el) {
        const iso = el.getAttribute("data-local-time");
        if (!iso) return;
        const formatted = formatLocalDisplay(iso);
        if (!formatted) return;
        el.textContent = (el.getAttribute("data-time-prefix") || "") + formatted;
    });

    const clockEl = document.getElementById("live-wita-clock");
    if (clockEl) {
        function updateClock() {
            try {
                const tz = getVisitorTimezoneInfo();
                const fmt = new Intl.DateTimeFormat("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                    hour12: false,
                }).format(new Date());
                clockEl.textContent = fmt.replace(/\./g, ":") + " " + tz.shortName;
            } catch (_) {}
        }
        updateClock();
        window.setInterval(updateClock, 1000);
    }

    // =========================================================================
    // 8. Hitung Mundur Pesan Terjadwal
    // =========================================================================
    const unlockingIds = new Set();

    function pad2(n) {
        return String(n).padStart(2, "0");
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

    function updateAllCountdowns() {
        const nowMs = Date.now();
        document.querySelectorAll("[data-countdown]").forEach(function (el) {
            const iso = el.getAttribute("data-countdown");
            if (!iso) return;
            const targetMs = Date.parse(iso);
            if (Number.isNaN(targetMs)) return;

            let diffSec = Math.floor((targetMs - nowMs) / 1000);
            if (diffSec <= 0) {
                diffSec = 0;
                const holder = el.closest("[data-message-id]");
                const msgId = holder ? holder.getAttribute("data-message-id") : null;
                if (msgId) checkAndUnlockCapsule(msgId);
            }

            const d = el.querySelector('[data-cd="days"]');
            const h = el.querySelector('[data-cd="hours"]');
            const m = el.querySelector('[data-cd="minutes"]');
            const s = el.querySelector('[data-cd="seconds"]');
            if (d) d.textContent = pad2(Math.floor(diffSec / 86400));
            if (h) h.textContent = pad2(Math.floor((diffSec % 86400) / 3600));
            if (m) m.textContent = pad2(Math.floor((diffSec % 3600) / 60));
            if (s) s.textContent = pad2(diffSec % 60);
        });
    }

    if (document.querySelector("[data-countdown]")) {
        updateAllCountdowns();
        window.setInterval(updateAllCountdowns, 1000);
    }

    // =========================================================================
    // 9. Eye Toggle View Curtain + Anti-Spam Views Counter (3 Menit) & Reply Counter
    // =========================================================================
    const csrfMeta = document.querySelector('meta[name="csrf-token"]');
    const csrfToken = csrfMeta ? csrfMeta.getAttribute("content") : "";
    const viewCooldownSent = new Set();

    document.addEventListener("click", function (event) {
        const eyeBtn = event.target.closest("[data-toggle-view]");
        if (!eyeBtn) return;
        event.preventDefault();
        event.stopPropagation();

        const publicId = eyeBtn.getAttribute("data-toggle-view");
        if (!publicId) return;

        const isOpen = eyeBtn.getAttribute("aria-pressed") === "true";
        const nextOpen = !isOpen;

        // Sinkronkan semua tombol & curtain untuk public_id yang sama (beranda + marquee)
        document.querySelectorAll('[data-toggle-view="' + publicId + '"]').forEach(function (b) {
            b.setAttribute("aria-pressed", String(nextOpen));
        });
        document.querySelectorAll('[data-secret-for="' + publicId + '"]').forEach(function (wrap) {
            wrap.classList.toggle("is-concealed", !nextOpen);
        });

        // Hanya kirim POST view saat membuka, dan cegah spam klik cepat di sisi client
        if (nextOpen && !viewCooldownSent.has(publicId)) {
            viewCooldownSent.add(publicId);
            fetch("/api/messages/" + encodeURIComponent(publicId) + "/view", {
                method: "POST",
                headers: {
                    Accept: "application/json",
                    "X-CSRFToken": csrfToken,
                },
            })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (data) {
                    if (data && typeof data.views_count === "number") {
                        document.querySelectorAll('[data-views-for="' + publicId + '"]').forEach(function (el) {
                            el.textContent = String(data.views_count);
                        });
                    }
                })
                .catch(function () {});
        }
    });

    const replyTextarea = document.getElementById("reply_content");
    const replyCounter = document.getElementById("reply-char-counter");
    if (replyTextarea && replyCounter) {
        const maxLen = parseInt(replyTextarea.getAttribute("maxlength") || "1500", 10) || 1500;
        const syncReplyCounter = function () {
            const len = replyTextarea.value.length;
            replyCounter.textContent = len + " / " + maxLen;
            replyCounter.classList.toggle("is-warn", len >= maxLen - 150 && len < maxLen);
            replyCounter.classList.toggle("is-limit", len >= maxLen);
        };
        syncReplyCounter();
        replyTextarea.addEventListener("input", syncReplyCounter);
    }

    // =========================================================================
    // 9b. Toggle 6 Reaction SVG Bertema 00.00 Hz
    // =========================================================================
    document.addEventListener("click", function (event) {
        const reactBtn = event.target.closest(".hz-react-btn");
        if (!reactBtn) return;
        event.preventDefault();

        const bar = reactBtn.closest("[data-react-msg]");
        const publicId = bar ? bar.getAttribute("data-react-msg") : "";
        const key = reactBtn.getAttribute("data-react-key") || "";
        if (!publicId || !key) return;

        reactBtn.classList.remove("react-pop");
        void reactBtn.offsetWidth;
        reactBtn.classList.add("react-pop");

        fetch("/api/messages/" + encodeURIComponent(publicId) + "/react", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Accept: "application/json",
                "X-CSRFToken": csrfToken,
            },
            body: JSON.stringify({ reaction: key }),
        })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (data) {
                if (!data || !data.counts) return;
                const mineSet = new Set(data.mine || []);
                bar.querySelectorAll(".hz-react-btn").forEach(function (btn) {
                    const bk = btn.getAttribute("data-react-key");
                    const isMine = mineSet.has(bk);
                    btn.classList.toggle("is-active", isMine);
                    btn.setAttribute("aria-pressed", String(isMine));
                    const cntEl = btn.querySelector(".hz-react-count");
                    if (cntEl && bk in data.counts) {
                        cntEl.textContent = String(data.counts[bk]);
                    }
                });
            })
            .catch(function () {});
    });

    // =========================================================================
    // 10. Switcher Tampilan Frekuensi (Grid / List) + Tight 2-Col Desktop Masonry
    // =========================================================================
    const feedGrid = document.querySelector(".cassette-grid");
    const layoutBtns = Array.from(document.querySelectorAll("[data-set-layout]"));
    if (feedGrid) {
        const originalCards = Array.from(feedGrid.querySelectorAll(":scope > .cassette-card"));
        let currentCols = 0;
        let layoutMode = "grid";
        try {
            const saved = localStorage.getItem("hz_feed_layout");
            if (saved === "list" || saved === "grid") layoutMode = saved;
        } catch (_) {}

        function syncLayoutBtns() {
            layoutBtns.forEach(function (b) {
                b.classList.toggle("is-active", b.getAttribute("data-set-layout") === layoutMode);
            });
        }

        function layoutMasonry() {
            feedGrid.classList.toggle("is-list-mode", layoutMode === "list");
            feedGrid.classList.toggle("is-mobile-grid-3", layoutMode === "grid" && window.innerWidth < 860);

            if (layoutMode === "list" || window.innerWidth < 860) {
                if (currentCols !== 1) {
                    currentCols = 1;
                    feedGrid.classList.remove("is-masonry-ready");
                    feedGrid.replaceChildren();
                    originalCards.forEach(function (card) {
                        feedGrid.appendChild(card);
                    });
                }
                return;
            }

            if (currentCols === 2) return;
            currentCols = 2;

            feedGrid.replaceChildren();
            const cols = [document.createElement("div"), document.createElement("div")];
            cols[0].className = "masonry-col";
            cols[1].className = "masonry-col";
            feedGrid.classList.add("is-masonry-ready");
            feedGrid.appendChild(cols[0]);
            feedGrid.appendChild(cols[1]);

            originalCards.forEach(function (card, idx) {
                cols[idx % 2].appendChild(card);
            });
        }

        layoutBtns.forEach(function (btn) {
            btn.addEventListener("click", function () {
                layoutMode = btn.getAttribute("data-set-layout") || "grid";
                try { localStorage.setItem("hz_feed_layout", layoutMode); } catch (_) {}
                syncLayoutBtns();
                layoutMasonry();
            });
        });

        syncLayoutBtns();
        layoutMasonry();
        window.addEventListener("resize", layoutMasonry, { passive: true });
    }

    syncGlobalAudioIndicators();
})();
