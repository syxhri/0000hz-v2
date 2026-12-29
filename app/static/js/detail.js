/**
 * 00.00 Hz — Skrip halaman detail pesan (/p/<public_id>):
 * 1. Visualizer wave khusus halaman detail (helai sutra ganda / orbital halus, berbeda dari beranda)
 * 2. Export preview pesan menjadi gambar PNG resolusi tinggi beserta detail & link pesan
 * 3. Berbagi PNG ke media sosial (Web Share API file + fallback unduh & share WhatsApp/Instagram/TikTok/X)
 */

(function () {
    "use strict";

    const payloadEl = document.getElementById("detail-message-payload");
    const shareUrlEl = document.getElementById("detail-share-url-payload");
    if (!payloadEl) return;

    let msg = null;
    try {
        msg = JSON.parse(payloadEl.textContent);
    } catch (_) {
        return;
    }

    const shareUrl = (function () {
        try {
            return shareUrlEl ? JSON.parse(shareUrlEl.textContent) : window.location.href;
        } catch (_) {
            return window.location.href;
        }
    })();

    const reduceMotion =
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function isLightTheme() {
        return document.documentElement.getAttribute("data-theme") === "light";
    }

    // =========================================================================
    // 1. Visualizer Wave Khusus Halaman Detail (Harmonic Silk Strands)
    // =========================================================================
    const canvas = document.getElementById("detail-hz-canvas");
    const waveStateEl = document.getElementById("detail-wave-state");
    const waveAudioEl = document.getElementById("detail-wave-audio-state");

    if (canvas && canvas.getContext) {
        const ctx = canvas.getContext("2d");
        const POINTS = 56;
        const STRANDS = 7;
        const strandHistory = Array.from({ length: STRANDS }, function () {
            return new Float32Array(POINTS);
        });
        let phase = 0;
        let rafId = null;
        let isVisible = true;

        function resize() {
            const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
            const rect = canvas.getBoundingClientRect();
            canvas.width = Math.max(280, Math.floor(rect.width * dpr));
            canvas.height = Math.max(110, Math.floor(rect.height * dpr));
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        function traceCurve(pts) {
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

        function renderDetailWave() {
            if (!isVisible || document.hidden) {
                rafId = null;
                return;
            }

            const rect = canvas.getBoundingClientRect();
            const w = rect.width;
            const h = rect.height;
            const mid = h / 2;
            const light = isLightTheme();
            const rgb = light ? "18, 18, 22" : "255, 255, 255";

            ctx.clearRect(0, 0, w, h);

            const api = window.ZeroHzBeat;
            const playing = document.body.dataset.audioState === "playing";
            const energy = api ? api.energy : 0;
            const beat = api ? api.beat : 0;
            const kick = api ? api.kick || 0 : 0;
            const bass = api ? api.bass : 0;
            const midFreq = api ? api.mid : 0;
            const td = api ? api.timeData : null;
            const waveStyle = document.documentElement.getAttribute("data-wave-style") || "silk";

            if (waveStateEl && waveAudioEl) {
                if (playing) {
                    waveStateEl.textContent = msg.song_title
                        ? "MEMUTAR · " + msg.song_title.toUpperCase()
                        : "MEMUTAR AUDIO";
                    waveAudioEl.textContent = "BEAT LOCK";
                } else if (document.body.dataset.audioState === "paused") {
                    waveStateEl.textContent = "DIJEDA";
                    waveAudioEl.textContent = "PAUSED";
                } else {
                    waveStateEl.textContent = "AMBIENT · MODE DETAIL";
                    waveAudioEl.textContent = "STANDBY";
                }
            }

            // Aura vertikal lembut di pusat saat beat berdenyut
            const haloAlpha = (playing ? 0.06 + beat * 0.14 : 0.035) * (light ? 0.7 : 1);
            const rx = Math.max(120, w * (0.34 + beat * 0.12));
            const ry = h * 0.48;
            ctx.save();
            ctx.translate(w * 0.5, mid);
            ctx.scale(1, ry / rx);
            const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
            grad.addColorStop(0, "rgba(" + rgb + ", " + haloAlpha.toFixed(3) + ")");
            grad.addColorStop(1, "rgba(" + rgb + ", 0)");
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(0, 0, rx, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            // Visualizer halaman detail disatukan dengan pengaturan Silk / Ocean / Orb / Line
            const speed = playing ? 0.018 + energy * 0.04 + kick * 0.03 : 0.011;
            phase += speed;
            const ampBoost = playing
                ? 0.34 + energy * 0.95 + kick * 0.85 + bass * 0.25
                : document.body.dataset.audioState === "paused"
                ? 0.2
                : 0.4;

            if (waveStyle === "pulse") {
                const baseR = Math.min(w, h) * 0.22;
                const liveR = baseR + energy * baseR * 0.95 + kick * baseR * 0.48;
                for (let r = 3; r >= 0; r--) {
                    const rr = liveR + r * (14 + kick * 10) + Math.sin(phase * 1.4 + r) * 3;
                    const op = (0.55 - r * 0.12) * (light ? 0.88 : 1);
                    ctx.beginPath();
                    ctx.arc(w / 2, mid, Math.max(6, rr), 0, Math.PI * 2);
                    ctx.strokeStyle = "rgba(" + rgb + ", " + Math.max(0.06, op).toFixed(3) + ")";
                    ctx.lineWidth = r === 0 ? 1.9 + kick : 0.9;
                    ctx.stroke();
                }
                const orbGrad = ctx.createRadialGradient(w / 2, mid, 2, w / 2, mid, liveR);
                orbGrad.addColorStop(0, "rgba(" + rgb + ", " + (0.28 + kick * 0.25).toFixed(3) + ")");
                orbGrad.addColorStop(1, "rgba(" + rgb + ", 0)");
                ctx.fillStyle = orbGrad;
                ctx.beginPath();
                ctx.arc(w / 2, mid, liveR, 0, Math.PI * 2);
                ctx.fill();
            } else if (waveStyle === "line") {
                const pts = [];
                const hist = strandHistory[0];
                for (let i = 0; i < POINTS; i++) {
                    const t = i / (POINTS - 1);
                    const env = Math.pow(Math.sin(t * Math.PI), 1.3);
                    let yOff;
                    if (td && playing) {
                        const idx = Math.min(td.length - 1, Math.floor(t * (td.length - 1)));
                        yOff = ((td[idx] - 128) / 128) * h * 1.35 * env * (0.85 + kick * 0.45);
                    } else {
                        yOff = Math.sin(t * Math.PI * 2.2 + phase * 1.4) * h * 0.18 * env * ampBoost;
                    }
                    const clamped = Math.max(-h * 0.44, Math.min(h * 0.44, yOff));
                    hist[i] += (clamped - hist[i]) * (playing ? 0.65 : 0.12);
                    pts.push({ x: t * w, y: mid + hist[i] });
                }
                ctx.save();
                traceCurve(pts);
                ctx.lineCap = "round";
                ctx.lineJoin = "round";
                ctx.strokeStyle = "rgba(" + rgb + ", " + (light ? "0.9" : "0.95") + ")";
                ctx.lineWidth = 2.0 + kick * 1.1;
                if (!light) {
                    ctx.shadowColor = "rgba(255, 255, 255, 0.35)";
                    ctx.shadowBlur = 10 + kick * 14;
                }
                ctx.stroke();
                ctx.restore();
            } else {
                const isOcean = waveStyle === "wave";
                const count = isOcean ? 4 : STRANDS;
                for (let s = 0; s < count; s++) {
                    const norm = count === 1 ? 0 : s / (count - 1) - 0.5;
                    const hist = strandHistory[s];
                    const pts = [];
                    const freq = isOcean ? 1.6 + s * 0.35 : 1.55 + s * 0.14;
                    const sp = isOcean ? 0.9 + s * 0.22 : 0.78 + (s % 4) * 0.16;

                    for (let i = 0; i < POINTS; i++) {
                        const t = i / (POINTS - 1);
                        const env = Math.pow(Math.sin(t * Math.PI), isOcean ? 0.85 : 1.35);
                        const flow =
                            Math.sin(t * Math.PI * freq + phase * sp + s * 0.45) * 0.65 +
                            Math.sin(t * Math.PI * (freq * 0.55) - phase * (sp * 0.7) + s * 0.8) * 0.35;

                        const rawY =
                            (flow * ampBoost * (h * 0.36) + norm * (isOcean ? h * 0.18 : h * 0.12)) * env;
                        const clamped = Math.max(-h * 0.45, Math.min(h * 0.45, rawY));
                        const lerp = playing ? 0.58 + kick * 0.28 : 0.1;
                        hist[i] += (clamped - hist[i]) * lerp;
                        pts.push({ x: t * w, y: mid + hist[i] });
                    }

                    const centerDist = Math.abs(norm) * 2;
                    const alpha =
                        Math.min(0.95, (1 - centerDist * 0.68) * 0.58 + (playing ? kick * 0.25 : 0)) *
                        (light ? 0.9 : 1);

                    ctx.save();
                    traceCurve(pts);
                    ctx.lineCap = "round";
                    ctx.lineJoin = "round";
                    ctx.strokeStyle = "rgba(" + rgb + ", " + alpha.toFixed(3) + ")";
                    ctx.lineWidth = s === Math.floor(count / 2) ? 1.7 + kick * 0.9 : 0.9 + (1 - centerDist) * 0.55;
                    ctx.stroke();

                    if (isOcean && s < 2) {
                        ctx.lineTo(w, h);
                        ctx.lineTo(0, h);
                        ctx.closePath();
                        ctx.fillStyle = "rgba(" + rgb + ", " + (0.045 + energy * 0.05).toFixed(3) + ")";
                        ctx.fill();
                    }
                    ctx.restore();
                }
            }

            if (!reduceMotion) {
                rafId = window.requestAnimationFrame(renderDetailWave);
            }
        }

        function startLoop() {
            if (!rafId && isVisible && !document.hidden) {
                rafId = window.requestAnimationFrame(renderDetailWave);
            }
        }

        if ("IntersectionObserver" in window) {
            const obs = new IntersectionObserver(function (entries) {
                isVisible = entries.some(function (e) {
                    return e.isIntersecting;
                });
                if (isVisible) startLoop();
            });
            obs.observe(canvas);
        }

        document.addEventListener("visibilitychange", function () {
            if (!document.hidden) startLoop();
        });

        resize();
        window.addEventListener("resize", resize, { passive: true });
        renderDetailWave();
    }

    // =========================================================================
    // 2. Salin Tautan Halaman Detail
    // =========================================================================
    const copyLinkBtn = document.getElementById("detail-copy-link-btn");
    if (copyLinkBtn) {
        const defaultHtml = copyLinkBtn.innerHTML;
        copyLinkBtn.addEventListener("click", function () {
            const url = copyLinkBtn.getAttribute("data-share-url") || shareUrl;
            const showCopied = function () {
                const label = copyLinkBtn.querySelector("span");
                if (label) label.textContent = "Tersalin";
                copyLinkBtn.classList.add("is-copied");
                window.setTimeout(function () {
                    copyLinkBtn.innerHTML = defaultHtml;
                    copyLinkBtn.classList.remove("is-copied");
                }, 2000);
            };
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(url).then(showCopied).catch(showCopied);
            } else {
                showCopied();
            }
        });
    }

    // =========================================================================
    // 3. Export Preview Pesan ke Gambar PNG + Share Media Sosial
    // =========================================================================
    const exportBtn = document.getElementById("export-png-btn");
    const exportPanel = document.getElementById("export-share-panel");
    const closePanelBtn = document.getElementById("close-export-panel-btn");
    const previewImg = document.getElementById("export-preview-img");
    const downloadLink = document.getElementById("export-download-link");
    const nativeShareBtn = document.getElementById("native-share-btn");
    const shareStatus = document.getElementById("export-share-status");

    let lastBlob = null;
    let lastDataUrl = null;
    let lastObjectUrl = null;
    let currentRatio = "auto";
    let customRatioW = 2;
    let customRatioH = 3;
    let storyBgMode = false; // Saat true, canvas luar tetap 9:16 (1080x1920) & card mengikuti rasio
    let transparentBgMode = false; // Saat true, background luar transparan (alpha)
    let cardThemeMode = "auto"; // "auto" | "dark" | "light"
    let cardAlign = "left"; // "left" | "center"
    const exportElements = {
        header: true,
        category: true,
        wave: true,
        recipient: true,
        message: true,
        gif: true,
        song: true,
        footer: true,
        link: true,
        date: true,
    };
    const sandbox = {
        bgHex: "",
        cardHex: "",
        textHex: "",
        fontScale: 100,
        cardRadius: 38,
        waveOpacity: 100,
    };

    // Transform & Hit-box untuk editor interaktif (drag, pindah, zoom in/out SEMUA elemen selain background)
    const EL_LABELS = {
        header: "Header",
        category: "Kategori",
        wave: "Wave",
        recipient: "Penerima",
        message: "Isi Pesan",
        gif: "GIF",
        song: "Musik",
        footer: "Tautan",
    };
    const defaultTransforms = function () {
        return {
            header: { x: 0, y: 0, s: 1 },
            category: { x: 0, y: 0, s: 1 },
            wave: { x: 0, y: 0, s: 1 },
            recipient: { x: 0, y: 0, s: 1 },
            message: { x: 0, y: 0, s: 1 },
            gif: { x: 0, y: 0, s: 1 },
            song: { x: 0, y: 0, s: 1 },
            footer: { x: 0, y: 0, s: 1 },
        };
    };
    let elTransforms = defaultTransforms();
    let elBoxes = {};
    let selectedElKey = null;
    let lastCleanCanvas = null;

    // Undo / Redo history stack
    const historyStack = [];
    let historyIndex = -1;
    let isRestoringHistory = false;
    const editorUndoBtn = document.getElementById("editor-undo-btn");
    const editorRedoBtn = document.getElementById("editor-redo-btn");

    function snapshotEditorState() {
        return JSON.stringify({
            elTransforms: elTransforms,
            sandbox: sandbox,
            currentRatio: currentRatio,
            storyBgMode: storyBgMode,
            cardThemeMode: cardThemeMode,
            cardAlign: cardAlign,
            exportElements: exportElements,
        });
    }

    function syncUndoRedoButtons() {
        if (editorUndoBtn) editorUndoBtn.disabled = historyIndex <= 0;
        if (editorRedoBtn) editorRedoBtn.disabled = historyIndex >= historyStack.length - 1;
    }

    function pushHistory() {
        if (isRestoringHistory) return;
        const snap = snapshotEditorState();
        if (historyIndex >= 0 && historyStack[historyIndex] === snap) return;
        if (historyIndex < historyStack.length - 1) {
            historyStack.splice(historyIndex + 1);
        }
        historyStack.push(snap);
        if (historyStack.length > 50) {
            historyStack.shift();
        }
        historyIndex = historyStack.length - 1;
        syncUndoRedoButtons();
    }

    function restoreHistory(snapStr) {
        if (!snapStr) return;
        isRestoringHistory = true;
        try {
            const st = JSON.parse(snapStr);
            if (st.elTransforms) elTransforms = st.elTransforms;
            if (st.sandbox) Object.assign(sandbox, st.sandbox);
            if (st.currentRatio) currentRatio = st.currentRatio;
            if (typeof st.storyBgMode === "boolean") storyBgMode = st.storyBgMode;
            if (st.cardThemeMode) cardThemeMode = st.cardThemeMode;
            if (st.cardAlign) cardAlign = st.cardAlign;
            if (st.exportElements) Object.assign(exportElements, st.exportElements);

            // Sync toolbar UI
            if (fontScaleSlider) fontScaleSlider.value = String(sandbox.fontScale);
            if (fontScaleVal) fontScaleVal.textContent = sandbox.fontScale + "%";
            if (radiusSlider) radiusSlider.value = String(sandbox.cardRadius);
            if (radiusVal) radiusVal.textContent = sandbox.cardRadius + "px";
            if (waveOpSlider) waveOpSlider.value = String(sandbox.waveOpacity);
            if (waveOpVal) waveOpVal.textContent = sandbox.waveOpacity + "%";
            if (colorBgHex) colorBgHex.value = sandbox.bgHex || "";
            if (colorCardHex) colorCardHex.value = sandbox.cardHex || "";
            if (colorTextHex) colorTextHex.value = sandbox.textHex || "";
            if (storyBgBtn) storyBgBtn.classList.toggle("is-active", storyBgMode);
            document.querySelectorAll(".ratio-chip").forEach(function (c) {
                c.classList.toggle("is-active", c.getAttribute("data-ratio") === currentRatio);
            });
            document.querySelectorAll("[data-card-theme]").forEach(function (c) {
                c.classList.toggle("is-active", c.getAttribute("data-card-theme") === cardThemeMode);
            });
            document.querySelectorAll("[data-card-align]").forEach(function (c) {
                c.classList.toggle("is-active", c.getAttribute("data-card-align") === cardAlign);
            });
            document.querySelectorAll("[data-toggle-el]").forEach(function (c) {
                const k = c.getAttribute("data-toggle-el");
                if (k && k in exportElements) c.classList.toggle("is-active", exportElements[k]);
            });
            syncStoryBgRow();
            updateEditorToolbar();
            renderMessagePng().catch(function () {});
        } finally {
            isRestoringHistory = false;
            syncUndoRedoButtons();
        }
    }

    function performUndo() {
        if (historyIndex > 0) {
            historyIndex -= 1;
            restoreHistory(historyStack[historyIndex]);
        }
    }

    function performRedo() {
        if (historyIndex < historyStack.length - 1) {
            historyIndex += 1;
            restoreHistory(historyStack[historyIndex]);
        }
    }

    const editorCanvas = document.getElementById("export-editor-canvas");
    const editorSelLabel = document.getElementById("editor-selected-label");
    const editorZoomVal = document.getElementById("editor-zoom-val");
    const editorZoomInBtn = document.getElementById("editor-zoom-in");
    const editorZoomOutBtn = document.getElementById("editor-zoom-out");
    const editorDeleteBtn = document.getElementById("editor-delete-btn");
    const editorResetPosBtn = document.getElementById("editor-reset-pos-btn");
    const toggleAdvBtn = document.getElementById("toggle-advanced-export-btn");
    const advPanelEl = document.getElementById("export-advanced-panel");

    if (toggleAdvBtn && advPanelEl) {
        toggleAdvBtn.addEventListener("click", function () {
            const isOpen = !advPanelEl.classList.contains("is-hidden");
            advPanelEl.classList.toggle("is-hidden", isOpen);
            toggleAdvBtn.setAttribute("aria-expanded", String(!isOpen));
        });
    }

    function updateEditorToolbar() {
        if (editorSelLabel) {
            editorSelLabel.textContent = selectedElKey
                ? "Dipilih: " + (EL_LABELS[selectedElKey] || selectedElKey)
                : "Pilih & geser elemen";
        }
        if (editorZoomVal) {
            const sc = selectedElKey ? elTransforms[selectedElKey].s : 1;
            editorZoomVal.textContent = Math.round(sc * 100) + "%";
        }
        if (editorDeleteBtn) {
            editorDeleteBtn.disabled = !selectedElKey;
        }
    }

    function deleteSelectedElement() {
        if (!selectedElKey) return;
        const key = selectedElKey;
        if (key === "footer") {
            exportElements.footer = false;
            exportElements.link = false;
            exportElements.date = false;
        } else if (key in exportElements) {
            exportElements[key] = false;
        }
        document.querySelectorAll("[data-toggle-el]").forEach(function (c) {
            const k = c.getAttribute("data-toggle-el");
            if (k && k in exportElements) c.classList.toggle("is-active", exportElements[k]);
        });
        selectedElKey = null;
        pushHistory();
        updateEditorToolbar();
        renderMessagePng().catch(function () {});
    }

    function paintEditorDisplay() {
        if (!editorCanvas || !lastCleanCanvas) return;
        editorCanvas.width = lastCleanCanvas.width;
        editorCanvas.height = lastCleanCanvas.height;
        const ectx = editorCanvas.getContext("2d");
        ectx.clearRect(0, 0, editorCanvas.width, editorCanvas.height);
        ectx.drawImage(lastCleanCanvas, 0, 0);

        if (selectedElKey && elBoxes[selectedElKey]) {
            const b = elBoxes[selectedElKey];
            ectx.save();
            ectx.strokeStyle = isLightTheme() ? "rgba(17,17,20,0.65)" : "rgba(255,255,255,0.75)";
            ectx.lineWidth = 3;
            ectx.setLineDash([12, 8]);
            ectx.strokeRect(b.x - 10, b.y - 10, b.w + 20, b.h + 20);
            ectx.restore();
        }
        updateEditorToolbar();
    }

    // Custom Font state (client-side only, validated for security)
    const MAX_FONT_BYTES = 5 * 1024 * 1024; // 5 MB
    const ALLOWED_FONT_EXT = /\.(ttf|otf|woff|woff2)$/i;
    let customFontFamily = "";
    let activeFontLinkEl = null;

    function validateFontMagicBytes(buffer) {
        if (!buffer || buffer.byteLength < 4) return false;
        const b = new Uint8Array(buffer, 0, 4);
        // TTF: 00 01 00 00  | 'true' (74 72 75 65)
        const isTtf = (b[0] === 0x00 && b[1] === 0x01 && b[2] === 0x00 && b[3] === 0x00) ||
                      (b[0] === 0x74 && b[1] === 0x72 && b[2] === 0x75 && b[3] === 0x65);
        // OTF: 'OTTO' (4F 54 54 4F)
        const isOtf = b[0] === 0x4f && b[1] === 0x54 && b[2] === 0x54 && b[3] === 0x4f;
        // WOFF: 'wOFF' (77 4F 46 46)
        const isWoff = b[0] === 0x77 && b[1] === 0x4f && b[2] === 0x46 && b[3] === 0x46;
        // WOFF2: 'wOF2' (77 4F 46 32)
        const isWoff2 = b[0] === 0x77 && b[1] === 0x4f && b[2] === 0x46 && b[3] === 0x32;
        return isTtf || isOtf || isWoff || isWoff2;
    }

    function isSafeFontUrl(rawUrl) {
        try {
            const u = new URL(String(rawUrl || "").trim());
            if (u.protocol !== "https:") return false;
            const host = u.hostname.toLowerCase();
            if (
                host === "localhost" ||
                host === "127.0.0.1" ||
                host === "::1" ||
                /^10\./.test(host) ||
                /^192\.168\./.test(host) ||
                /^172\.(1[6-9]|2\d|3[01])\./.test(host)
            ) {
                return false;
            }
            if (host === "fonts.googleapis.com" && u.pathname.startsWith("/css")) {
                return true;
            }
            return ALLOWED_FONT_EXT.test(u.pathname);
        } catch (_) {
            return false;
        }
    }

    // =========================================================================
    // Apple Emoji Sprite Renderer (Khusus Export PNG & Video)
    // Menggambar emoji Apple iOS sebagai PNG via ctx.drawImage sehingga
    // 100% akurat di Windows, Android, Linux, macOS, dan iOS (karena
    // AppleColorEmoji.ttf memakai tabel bitmap sbix yang ditolak DirectWrite/Skia).
    // =========================================================================
    const APPLE_EMOJI_CDN = "https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.2/img/apple/64/";
    const appleEmojiCache = new Map();
    const EMOJI_SEQ_RE = (function () {
        try {
            return new RegExp(
                "(?:\\p{Regional_Indicator}{2})|(?:[0-9#*]\\ufe0f?\\u20e3)|(?:\\p{Extended_Pictographic}(?:\\ufe0f|\\u200d\\p{Extended_Pictographic}|\\p{Emoji_Modifier})*)",
                "gu"
            );
        } catch (_) {
            return null;
        }
    })();

    function emojiToCodepoints(emoji, stripFe0f) {
        const cps = [];
        for (const ch of emoji) {
            const cp = ch.codePointAt(0);
            if (stripFe0f && cp === 0xfe0f) continue;
            cps.push(cp.toString(16));
        }
        return cps.join("-");
    }

    function loadSingleEmojiUrl(url) {
        return new Promise(function (resolve) {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = function () { resolve(img); };
            img.onerror = function () { resolve(null); };
            img.src = url;
        });
    }

    function loadAppleEmojiImage(emoji) {
        if (appleEmojiCache.has(emoji)) {
            return Promise.resolve(appleEmojiCache.get(emoji));
        }
        const primary = emojiToCodepoints(emoji, false);
        const stripped = emojiToCodepoints(emoji, true);
        return (async function () {
            let img = await loadSingleEmojiUrl(APPLE_EMOJI_CDN + primary + ".png");
            if (!img && stripped !== primary) {
                img = await loadSingleEmojiUrl(APPLE_EMOJI_CDN + stripped + ".png");
            }
            if (!img && !primary.includes("fe0f") && primary.indexOf("-") === -1) {
                img = await loadSingleEmojiUrl(APPLE_EMOJI_CDN + primary + "-fe0f.png");
            }
            appleEmojiCache.set(emoji, img || null);
            return img || null;
        })();
    }

    function preloadAppleEmojisForTexts(texts) {
        if (!EMOJI_SEQ_RE) return Promise.resolve();
        const unique = new Set();
        texts.forEach(function (t) {
            const s = String(t || "");
            EMOJI_SEQ_RE.lastIndex = 0;
            let m;
            while ((m = EMOJI_SEQ_RE.exec(s)) !== null) {
                unique.add(m[0]);
            }
        });
        if (!unique.size) return Promise.resolve();
        return Promise.all(Array.from(unique).map(loadAppleEmojiImage));
    }

    function splitEmojiSegments(text) {
        const s = String(text || "");
        if (!EMOJI_SEQ_RE || !s) return [{ type: "text", value: s }];
        const segs = [];
        let last = 0;
        EMOJI_SEQ_RE.lastIndex = 0;
        let m;
        while ((m = EMOJI_SEQ_RE.exec(s)) !== null) {
            if (m.index > last) {
                segs.push({ type: "text", value: s.slice(last, m.index) });
            }
            segs.push({ type: "emoji", value: m[0] });
            last = m.index + m[0].length;
        }
        if (last < s.length) {
            segs.push({ type: "text", value: s.slice(last) });
        }
        return segs;
    }

    function measureTextWithEmoji(ctx, text, fontSize) {
        const segs = splitEmojiSegments(text);
        if (segs.length === 1 && segs[0].type === "text") {
            return ctx.measureText(text).width;
        }
        const emojiSize = fontSize * 1.06;
        const pad = Math.max(1, fontSize * 0.05);
        let w = 0;
        for (let i = 0; i < segs.length; i++) {
            const seg = segs[i];
            if (seg.type === "emoji" && appleEmojiCache.get(seg.value)) {
                w += emojiSize + pad * 2;
            } else {
                w += ctx.measureText(seg.value).width;
            }
        }
        return w;
    }

    function drawTextWithAppleEmoji(ctx, text, x, y, fontSize) {
        const segs = splitEmojiSegments(text);
        if (segs.length === 1 && segs[0].type === "text") {
            ctx.fillText(text, x, y);
            return;
        }
        const emojiSize = fontSize * 1.06;
        const pad = Math.max(1, fontSize * 0.05);
        const totalW = measureTextWithEmoji(ctx, text, fontSize);
        const prevAlign = ctx.textAlign;
        let curX = x;
        if (prevAlign === "center") curX = x - totalW / 2;
        else if (prevAlign === "right" || prevAlign === "end") curX = x - totalW;

        ctx.save();
        ctx.textAlign = "left";
        for (let i = 0; i < segs.length; i++) {
            const seg = segs[i];
            if (seg.type === "emoji") {
                const img = appleEmojiCache.get(seg.value);
                if (img) {
                    ctx.drawImage(img, curX + pad, y - fontSize * 0.85, emojiSize, emojiSize);
                    curX += emojiSize + pad * 2;
                    continue;
                }
            }
            ctx.fillText(seg.value, curX, y);
            curX += ctx.measureText(seg.value).width;
        }
        ctx.restore();
    }

    function getMessageFontCss(fontSize) {
        if (customFontFamily) {
            return "400 " + fontSize + "px '" + customFontFamily + "', 'Lora', Georgia, serif";
        }
        return "400 " + fontSize + "px 'Lora', Georgia, serif";
    }

    function isValidHex(val) {
        return /^#[0-9a-fA-F]{6}$/.test(String(val || "").trim());
    }

    function hexToRgbTuple(hex) {
        const clean = hex.replace("#", "");
        const n = parseInt(clean, 16);
        return ((n >> 16) & 255) + ", " + ((n >> 8) & 255) + ", " + (n & 255);
    }

    function shiftHex(hex, amount) {
        const clean = hex.replace("#", "");
        const n = parseInt(clean, 16);
        const clamp = function (v) { return Math.max(0, Math.min(255, v)); };
        const r = clamp(((n >> 16) & 255) + amount);
        const g = clamp(((n >> 8) & 255) + amount);
        const b = clamp((n & 255) + amount);
        return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
    }

    function wrapText(ctx, text, maxWidth) {
        const paragraphs = String(text || "").split(/\r?\n/);
        const lines = [];
        paragraphs.forEach(function (para) {
            const words = para.split(/\s+/).filter(Boolean);
            if (!words.length) {
                lines.push("");
                return;
            }
            let line = words[0];
            for (let i = 1; i < words.length; i++) {
                const test = line + " " + words[i];
                if (ctx.measureText(test).width > maxWidth) {
                    lines.push(line);
                    line = words[i];
                } else {
                    line = test;
                }
            }
            lines.push(line);
        });
        return lines;
    }

    function drawRoundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    function loadArtworkImage(src) {
        return new Promise(function (resolve) {
            if (!src) {
                resolve(null);
                return;
            }
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = function () {
                resolve(img);
            };
            img.onerror = function () {
                resolve(null);
            };
            img.src = src;
        });
    }

    async function renderMessagePng() {
        const light = cardThemeMode === "auto" ? isLightTheme() : cardThemeMode === "light";
        const isCentered = cardAlign === "center";
        const fxMode = document.documentElement.getAttribute("data-fx-mode") || "aura";
        const waveStyle = document.documentElement.getAttribute("data-wave-style") || "silk";
        const width = 1080;

        // Preload hanya emoji Apple yang muncul di pesan (ringan, beberapa KB)
        await Promise.race([
            preloadAppleEmojisForTexts([
                msg.recipient_name,
                msg.content,
                msg.song_title,
                msg.song_artist,
            ]),
            new Promise(function (r) { window.setTimeout(r, 4000); }),
        ]);

        if (document.fonts && document.fonts.ready) {
            try {
                await Promise.race([
                    document.fonts.ready,
                    new Promise(function (r) { window.setTimeout(r, 400); }),
                ]);
            } catch (_) {}
        }

        const ratioMap = {
            "9:16": 1920,
            "3:4": 1440,
            "4:5": 1350,
            "1:1": 1080,
        };
        if (currentRatio === "custom") {
            const cw = Math.max(1, Math.min(32, Number(customRatioW) || 2));
            const ch = Math.max(1, Math.min(32, Number(customRatioH) || 3));
            ratioMap.custom = Math.max(640, Math.min(2400, Math.round((width * ch) / cw)));
        }

        const rawContent = msg.is_locked
            ? "Pesan ini masih terjadwal.\nAkan terbuka otomatis pada " + (msg.unlock_at_display || "")
            : (msg.content || "");

        const isTall = currentRatio === "9:16";
        const isSquare = currentRatio === "1:1";
        const hasFixedRatio = Boolean(ratioMap[currentRatio]);
        const fontMult = sandbox.fontScale / 100;
        const cardRadius = Math.max(0, Math.min(64, Number(sandbox.cardRadius) || 0));
        const waveAlphaMult = Math.max(0, Math.min(2, (Number(sandbox.waveOpacity) || 0) / 100));

        // Hitung ukuran kartu target (tanpa Story BG) terlebih dahulu
        let targetCardH = ratioMap[currentRatio] || 1350;
        const useStoryBg = storyBgMode && !isTall;

        const baseMargin = useStoryBg ? 64 : (isSquare ? 44 : 52);
        const cardW = width - baseMargin * 2;
        const pad = baseMargin + (isSquare ? 52 : isTall ? 68 : 68);
        const innerW = width - pad * 2;

        const hasSong = !msg.is_locked && msg.has_song && exportElements.song;
        const hasGif = !msg.is_locked && msg.has_gif && exportElements.gif;
        const gifBoxH = hasGif ? (isSquare ? 185 : isTall ? 310 : 250) : 0;
        const gifGap = hasGif ? (isTall ? 56 : 46) : 0;
        const songBoxH = hasSong ? (isSquare ? 138 : isTall ? 228 : 166) : 0;
        const songGap = hasSong ? (isTall ? 68 : 56) : 0;
        const footerAreaH = exportElements.link || exportElements.date
            ? (isSquare ? 156 : isTall ? 236 : 184)
            : 56;
        const headerAreaH = isSquare ? 190 : isTall ? 290 : 240;

        // Skala teks & elemen jauh lebih proporsional & besar untuk 9:16
        let msgFontSize = Math.round(
            (isTall
                ? (rawContent.length > 260 ? 48 : rawContent.length > 140 ? 58 : 68)
                : isSquare
                ? (rawContent.length > 220 ? 30 : rawContent.length > 120 ? 36 : 44)
                : (rawContent.length > 260 ? 36 : rawContent.length > 150 ? 42 : 50)) *
                fontMult
        );
        let lineHeight = Math.round(msgFontSize * 1.44);
        let contentLines = [];
        const probe = document.createElement("canvas").getContext("2d");

        if (hasFixedRatio) {
            const innerAvailH = Math.max(
                100,
                targetCardH -
                    (useStoryBg ? 0 : baseMargin * 2) -
                    headerAreaH -
                    (gifBoxH + gifGap) -
                    (songBoxH + songGap) -
                    footerAreaH -
                    240
            );
            if (rawContent) {
                for (let attempt = 0; attempt < 22; attempt++) {
                    probe.font = getMessageFontCss(msgFontSize);
                    contentLines = wrapText(probe, rawContent, innerW);
                    if (contentLines.length * lineHeight <= innerAvailH || msgFontSize <= 18) break;
                    msgFontSize -= 2;
                    lineHeight = Math.round(msgFontSize * 1.36);
                }
            }
        } else {
            const MAX_H = hasGif && hasSong ? 1860 : 1620;
            const MIN_H = hasGif && hasSong ? 1320 : 1060;
            const chromeH =
                headerAreaH +
                (gifBoxH + gifGap) +
                (songBoxH + songGap) +
                footerAreaH +
                300 +
                (useStoryBg ? 0 : baseMargin * 2);
            if (rawContent) {
                for (let attempt = 0; attempt < 18; attempt++) {
                    probe.font = getMessageFontCss(msgFontSize);
                    contentLines = wrapText(probe, rawContent, innerW);
                    const needed = chromeH + contentLines.length * lineHeight;
                    if (needed <= MAX_H) {
                        targetCardH = Math.max(MIN_H, needed);
                        break;
                    }
                    if (msgFontSize <= 20) {
                        targetCardH = MAX_H;
                        break;
                    }
                    msgFontSize -= 2;
                    lineHeight = Math.round(msgFontSize * 1.36);
                    targetCardH = MAX_H;
                }
            } else {
                targetCardH = Math.max(MIN_H, chromeH);
            }
        }

        // Jika Story BG aktif, canvas luar tetap 9:16 (1080x1920) & card ditempatkan tepat di tengah!
        const height = useStoryBg ? 1920 : targetCardH;
        const cardX = baseMargin;
        const cardH = useStoryBg ? Math.min(1920 - 120, Math.round(targetCardH * 0.92)) : (height - baseMargin * 2);
        const cardY = useStoryBg ? Math.round((height - cardH) / 2) : baseMargin;

        const off = document.createElement("canvas");
        off.width = width;
        off.height = height;
        const ctx = off.getContext("2d");

        // Resolusi warna (custom hex override atau tema default)
        const bgTop = isValidHex(sandbox.bgHex) ? sandbox.bgHex : (light ? "#f3f2ee" : "#0b0b0f");
        const bgBot = isValidHex(sandbox.bgHex) ? shiftHex(sandbox.bgHex, light ? -16 : -14) : (light ? "#e3e2dc" : "#040406");
        const cardFillA = isValidHex(sandbox.cardHex) ? sandbox.cardHex : (light ? "#ffffff" : "#121216");
        const cardFillB = isValidHex(sandbox.cardHex) ? shiftHex(sandbox.cardHex, -10) : (light ? "#f9f8f4" : "#09090c");
        const fgPrimary = isValidHex(sandbox.textHex) ? sandbox.textHex : (light ? "#111114" : "#f7f7f9");
        const fgRgb = isValidHex(sandbox.textHex) ? hexToRgbTuple(sandbox.textHex) : (light ? "17, 17, 20" : "247, 247, 249");
        const fgSecondary = "rgba(" + fgRgb + ", 0.88)";
        const fgMuted = "rgba(" + fgRgb + ", 0.6)";
        const borderInner = "rgba(" + fgRgb + ", 0.12)";
        const waveRgb = fgRgb;

        // Background canvas penuh (skip bila mode Tanpa Background / transparan aktif)
        if (transparentBgMode) {
            ctx.clearRect(0, 0, width, height);
        } else {
            const bgGrad = ctx.createLinearGradient(0, 0, width, height);
            bgGrad.addColorStop(0, bgTop);
            bgGrad.addColorStop(1, bgBot);
            ctx.fillStyle = bgGrad;
            ctx.fillRect(0, 0, width, height);

            // Glow atmosfer di background luar saat mode Story BG 9:16
            if (useStoryBg && fxMode !== "off") {
                const og = ctx.createRadialGradient(width * 0.5, height * 0.5, 40, width * 0.5, height * 0.5, 760);
                og.addColorStop(0, "rgba(" + fgRgb + ", 0.12)");
                og.addColorStop(1, "rgba(0,0,0,0)");
                ctx.fillStyle = og;
                ctx.fillRect(0, 0, width, height);
            }
        }

        // Kartu utama tanpa outline kasar
        ctx.save();
        ctx.shadowColor = light ? "rgba(17,17,20,0.12)" : "rgba(0,0,0,0.72)";
        ctx.shadowBlur = useStoryBg ? 64 : 52;
        ctx.shadowOffsetY = 22;
        drawRoundRect(ctx, cardX, cardY, cardW, cardH, cardRadius);
        const cardGrad = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH);
        cardGrad.addColorStop(0, cardFillA);
        cardGrad.addColorStop(1, cardFillB);
        ctx.fillStyle = cardGrad;
        ctx.fill();
        ctx.restore();

        // Glow atmosfer & Wave dalam kartu
        ctx.save();
        drawRoundRect(ctx, cardX, cardY, cardW, cardH, cardRadius);
        ctx.clip();

        if (fxMode !== "off") {
            const glowCenterY = cardY + cardH * 0.42;
            const glowRadius = fxMode === "studio" ? width * 0.78 : width * 0.58;
            const g1 = ctx.createRadialGradient(width * 0.5, glowCenterY, 10, width * 0.5, glowCenterY, glowRadius);
            g1.addColorStop(0, "rgba(" + waveRgb + ", " + (fxMode === "studio" ? 0.14 : 0.08) + ")");
            g1.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = g1;
            ctx.fillRect(cardX, cardY, cardW, cardH);
        }

        elBoxes = {};
        function drawWithTransform(key, baseX, baseY, baseW, baseH, drawFn) {
            const tr = elTransforms[key] || { x: 0, y: 0, s: 1 };
            const cx = baseX + baseW / 2 + tr.x;
            const cy = baseY + baseH / 2 + tr.y;
            ctx.save();
            ctx.translate(cx, cy);
            ctx.scale(tr.s, tr.s);
            ctx.translate(-(baseX + baseW / 2), -(baseY + baseH / 2));
            drawFn();
            ctx.restore();

            const sw = baseW * tr.s;
            const sh = baseH * tr.s;
            elBoxes[key] = { x: cx - sw / 2, y: cy - sh / 2, w: sw, h: sh };
        }

        if (exportElements.wave && waveAlphaMult > 0) {
            const waveY = cardY + (isTall ? 195 : isSquare ? 132 : 168);
            const waveAmpScale = isTall ? 1.2 : isSquare ? 0.65 : 0.85;
            drawWithTransform("wave", cardX + 20, waveY - 70, cardW - 40, 140, function () {
                if (waveStyle === "pulse") {
                    for (let r = 0; r < (isTall ? 5 : 4); r++) {
                        ctx.beginPath();
                        ctx.arc(width * 0.5, waveY, (42 + r * 32) * waveAmpScale, 0, Math.PI * 2);
                        const a = Math.min(0.65, (0.14 - r * 0.02) * waveAlphaMult);
                        ctx.strokeStyle = "rgba(" + waveRgb + ", " + a.toFixed(3) + ")";
                        ctx.lineWidth = r === 0 ? 2.4 : 1.3;
                        ctx.stroke();
                    }
                } else if (waveStyle === "line") {
                    ctx.beginPath();
                    for (let x = cardX; x <= cardX + cardW; x += 12) {
                        const t = (x - cardX) / cardW;
                        const env = Math.pow(Math.sin(t * Math.PI), 1.1);
                        const wy = waveY + Math.sin(t * Math.PI * 5.2) * 34 * waveAmpScale * env;
                        if (x === cardX) ctx.moveTo(x, wy);
                        else ctx.lineTo(x, wy);
                    }
                    ctx.strokeStyle = "rgba(" + waveRgb + ", " + Math.min(0.8, 0.26 * waveAlphaMult).toFixed(3) + ")";
                    ctx.lineWidth = 2.8;
                    ctx.stroke();
                } else {
                    const isOcean = waveStyle === "wave";
                    const count = isOcean ? 4 : 11;
                    for (let s = 0; s < count; s++) {
                        const norm = s / Math.max(1, count - 1) - 0.5;
                        ctx.beginPath();
                        for (let x = cardX; x <= cardX + cardW; x += 14) {
                            const t = (x - cardX) / cardW;
                            const env = Math.pow(Math.sin(t * Math.PI), isOcean ? 0.75 : 1.15);
                            const wy =
                                waveY +
                                norm * (isOcean ? 54 : 72) * waveAmpScale * env +
                                Math.sin(t * Math.PI * (isOcean ? 2.4 + s * 0.4 : 1.8 + s * 0.14) + s * 0.45) *
                                    28 *
                                    waveAmpScale *
                                    env;
                            if (x === cardX) ctx.moveTo(x, wy);
                            else ctx.lineTo(x, wy);
                        }
                        const a = Math.min(0.7, (0.05 + (1 - Math.abs(norm) * 1.7) * 0.14) * waveAlphaMult);
                        ctx.strokeStyle = "rgba(" + waveRgb + ", " + a.toFixed(3) + ")";
                        ctx.lineWidth = s === Math.floor(count / 2) ? 2.3 : 1.2;
                        ctx.stroke();
                    }
                }
            });
        }
        ctx.restore();

        // === HEADER (editable) ===
        const headY = cardY + (isSquare ? 72 : isTall ? 104 : 90);
        if (exportElements.header) {
            drawWithTransform("header", pad, headY - 30, innerW, 42, function () {
                ctx.beginPath();
                ctx.arc(pad + 9, headY - 8, isTall ? 9 : 7, 0, Math.PI * 2);
                ctx.fillStyle = fgPrimary;
                ctx.fill();

                ctx.font = "700 " + (isTall ? 30 : 24) + "px 'JetBrains Mono', monospace";
                ctx.fillStyle = fgPrimary;
                ctx.fillText("00.00 HZ", pad + (isTall ? 34 : 28), headY);

                const codeText = (msg.public_id || "").toUpperCase() + (msg.channel_code ? " · " + msg.channel_code : "");
                ctx.font = "600 " + (isTall ? 23 : 19) + "px 'JetBrains Mono', monospace";
                ctx.fillStyle = fgMuted;
                const codeW = ctx.measureText(codeText).width;
                ctx.fillText(codeText, width - pad - codeW, headY);
            });
        }

        // === KATEGORI PILL (editable) ===
        if (msg.category_label && exportElements.category) {
            const catY = headY + (isSquare ? 44 : isTall ? 68 : 56);
            const catText = msg.category_label.toUpperCase();
            ctx.font = "600 " + (isTall ? 21 : 17) + "px 'JetBrains Mono', monospace";
            const cw = ctx.measureText(catText).width + (isTall ? 42 : 34);
            const ch = isTall ? 44 : 36;
            drawWithTransform("category", pad, catY - ch + 10, cw, ch, function () {
                drawRoundRect(ctx, pad, catY - ch + 10, cw, ch, ch / 2);
                ctx.fillStyle = "rgba(" + fgRgb + ", 0.09)";
                ctx.fill();
                ctx.fillStyle = fgPrimary;
                ctx.fillText(catText, pad + (isTall ? 21 : 17), catY - 2);
            });
        }

        // === GRUP FOKAL TENGAH ===
        const footerTopY = cardY + cardH - footerAreaH;
        const centerStartY = cardY + headerAreaH;
        const centerEndY = footerTopY - 24;
        const recFontSize = Math.round((isTall ? 90 : isSquare ? 54 : 66) * Math.min(1.2, Math.max(0.82, fontMult)));
        const recBlockH = 38 + recFontSize + 40;
        const quoteBlockH = contentLines.length ? 58 + contentLines.length * lineHeight : 0;
        const totalGroupH =
            recBlockH +
            quoteBlockH +
            (hasGif ? gifGap + gifBoxH : 0) +
            (hasSong ? songGap + songBoxH : 0);

        let midY = centerStartY + Math.max(0, (centerEndY - centerStartY - totalGroupH) * (isTall ? 0.44 : 0.36));
        const anchorX = isCentered ? width * 0.5 : pad;

        // Penerima (bisa digeser, zoom, & hapus independen)
        const recTopBase = midY - 24;
        const recLineH = recFontSize + 52;
        if (exportElements.recipient) {
            drawWithTransform("recipient", pad, recTopBase, innerW, recLineH, function () {
                ctx.textAlign = isCentered ? "center" : "left";
                ctx.font = "700 " + (isTall ? 28 : 21) + "px 'JetBrains Mono', monospace";
                ctx.fillStyle = fgSecondary;
                ctx.fillText("UNTUK", anchorX, midY);

                const nameY = midY + recFontSize + 10;
                ctx.font = "700 " + recFontSize + "px 'Plus Jakarta Sans', sans-serif";
                ctx.fillStyle = fgPrimary;
                const recName = msg.recipient_name || "Tanpa Nama";
                const displayRec = recName.length > 26 ? recName.slice(0, 25) + "…" : recName;
                drawTextWithAppleEmoji(ctx, displayRec, anchorX, nameY, recFontSize);

                const divY = nameY + (isSquare ? 28 : isTall ? 44 : 38);
                ctx.strokeStyle = fgPrimary;
                ctx.lineWidth = isTall ? 2.6 : 2;
                if (isCentered) {
                    ctx.beginPath();
                    ctx.moveTo(width * 0.5 - 56, divY);
                    ctx.lineTo(width * 0.5 + 56, divY);
                    ctx.stroke();
                } else {
                    ctx.beginPath();
                    ctx.moveTo(pad, divY);
                    ctx.lineTo(pad + (isTall ? 120 : 96), divY);
                    ctx.stroke();
                    ctx.strokeStyle = borderInner;
                    ctx.lineWidth = 1.4;
                    ctx.beginPath();
                    ctx.moveTo(pad + (isTall ? 132 : 106), divY);
                    ctx.lineTo(width - pad, divY);
                    ctx.stroke();
                }
            });
            midY += recFontSize + 10 + (isSquare ? 28 : isTall ? 44 : 38);
        }

        // Isi Pesan (bisa digeser, zoom, & hapus independen)
        if (contentLines.length && exportElements.message) {
            const msgTopBase = midY + (isSquare ? 24 : isTall ? 40 : 32);
            const msgHBase = 64 + contentLines.length * lineHeight;
            drawWithTransform("message", pad, msgTopBase, innerW, msgHBase, function () {
                ctx.textAlign = isCentered ? "center" : "left";
                let ly = midY + (isSquare ? 42 : isTall ? 68 : 56);
                ctx.font = "700 " + (isTall ? 116 : 82) + "px 'Lora', Georgia, serif";
                ctx.fillStyle = "rgba(" + fgRgb + ", 0.16)";
                ctx.fillText("“", isCentered ? anchorX : pad - 6, ly + 14);

                ly += isSquare ? 26 : isTall ? 42 : 34;
                ctx.font = getMessageFontCss(msgFontSize);
                ctx.fillStyle = fgSecondary;
                contentLines.forEach(function (line) {
                    drawTextWithAppleEmoji(ctx, line, anchorX, ly, msgFontSize);
                    ly += lineHeight;
                });
            });
            midY = msgTopBase + msgHBase;
        }

        // === GIF (Rapi tanpa bentrok dengan kartu lagu!) ===
        if (hasGif) {
            const gifSrc = msg.gif_proxy_url || msg.gif_url;
            const gifImg = await loadArtworkImage(gifSrc);
            const gifTopY = midY + gifGap;
            const drawH = gifBoxH;
            let drawW = innerW;
            if (gifImg && gifImg.naturalWidth && gifImg.naturalHeight) {
                const ratio = gifImg.naturalWidth / gifImg.naturalHeight;
                drawW = Math.min(innerW, Math.round(drawH * ratio));
            }
            const gifX = isCentered ? Math.round((width - drawW) / 2) : pad;

            drawWithTransform("gif", gifX, gifTopY, drawW, drawH, function () {
                drawRoundRect(ctx, gifX, gifTopY, drawW, drawH, Math.min(26, cardRadius));
                ctx.clip();
                if (gifImg) {
                    ctx.drawImage(gifImg, gifX, gifTopY, drawW, drawH);
                } else {
                    ctx.fillStyle = "rgba(" + fgRgb + ", 0.08)";
                    ctx.fillRect(gifX, gifTopY, drawW, drawH);
                }
            });
            midY = gifTopY + drawH;
        }

        // === KARTU LAGU (Dipastikan tidak pernah menembus garis divider footer!) ===
        if (hasSong) {
            const maxSongTopY = footerTopY - songBoxH - 28;
            const songTopY = Math.max(centerStartY, Math.min(midY + songGap, maxSongTopY));
            const artImg = await loadArtworkImage(msg.song_artwork);
            drawWithTransform("song", pad, songTopY, innerW, songBoxH, function () {
                ctx.save();
                ctx.shadowColor = light ? "rgba(17,17,20,0.08)" : "rgba(0,0,0,0.55)";
                ctx.shadowBlur = 28;
                ctx.shadowOffsetY = 10;
                drawRoundRect(ctx, pad, songTopY, innerW, songBoxH, Math.min(30, cardRadius));
                ctx.fillStyle = "rgba(" + fgRgb + ", 0.06)";
                ctx.fill();
                ctx.restore();

                const artSize = songBoxH - (isTall ? 46 : 42);
                const artX = pad + (isTall ? 23 : 21);
                const artY = songTopY + (isTall ? 23 : 21);

                ctx.save();
                drawRoundRect(ctx, artX, artY, artSize, artSize, 18);
                ctx.clip();
                if (artImg) {
                    ctx.drawImage(artImg, artX, artY, artSize, artSize);
                } else {
                    const cx = artX + artSize / 2;
                    const cy = artY + artSize / 2;
                    ctx.fillStyle = light ? "#1f1f24" : "#0e0e12";
                    ctx.fillRect(artX, artY, artSize, artSize);
                    ctx.beginPath();
                    ctx.arc(cx, cy, artSize * 0.3, 0, Math.PI * 2);
                    ctx.strokeStyle = "rgba(255,255,255,0.22)";
                    ctx.lineWidth = 2;
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.arc(cx, cy, artSize * 0.1, 0, Math.PI * 2);
                    ctx.fillStyle = "#f5f5f7";
                    ctx.fill();
                }
                ctx.restore();

                const textX = artX + artSize + (isTall ? 32 : 26);
                ctx.font = "600 " + (isTall ? 18 : 14) + "px 'JetBrains Mono', monospace";
                ctx.fillStyle = fgMuted;
                ctx.fillText("SOUNDTRACK", textX, songTopY + Math.round(songBoxH * 0.28));

                const songTitleSize = isSquare ? 27 : isTall ? 40 : 32;
                ctx.font = "700 " + songTitleSize + "px 'Plus Jakarta Sans', sans-serif";
                ctx.fillStyle = fgPrimary;
                const songT = String(msg.song_title || "");
                const displaySongT = songT.length > (msg.song_explicit ? 21 : 24) ? songT.slice(0, msg.song_explicit ? 20 : 23) + "…" : songT;
                const titleBaselineY = songTopY + Math.round(songBoxH * 0.56);
                drawTextWithAppleEmoji(ctx, displaySongT, textX, titleBaselineY, songTitleSize);
                if (msg.song_explicit) {
                    const tw = measureTextWithEmoji(ctx, displaySongT, songTitleSize);
                    const bSize = Math.round(songTitleSize * 0.72);
                    const bx = textX + tw + 10;
                    const by = titleBaselineY - bSize + 2;
                    drawRoundRect(ctx, bx, by, bSize, bSize, 5);
                    ctx.fillStyle = fgMuted;
                    ctx.fill();
                    ctx.font = "700 " + Math.round(bSize * 0.68) + "px 'JetBrains Mono', monospace";
                    ctx.fillStyle = light ? "#ffffff" : "#0b0b0e";
                    ctx.textAlign = "center";
                    ctx.fillText("E", bx + bSize / 2, by + bSize * 0.75);
                    ctx.textAlign = "left";
                }

                const songArtistSize = isSquare ? 21 : isTall ? 29 : 24;
                ctx.font = "400 " + songArtistSize + "px 'Plus Jakarta Sans', sans-serif";
                ctx.fillStyle = fgMuted;
                const songA = String(msg.song_artist || "");
                drawTextWithAppleEmoji(ctx, songA.length > 30 ? songA.slice(0, 29) + "…" : songA, textX, songTopY + Math.round(songBoxH * 0.78), songArtistSize);

                const eqHeights = isTall ? [18, 38, 26, 48, 22] : [14, 30, 20, 38, 16];
                eqHeights.forEach(function (eh, idx) {
                    const ex = pad + innerW - (isTall ? 68 : 58) + idx * (isTall ? 11 : 9);
                    drawRoundRect(ctx, ex, songTopY + songBoxH / 2 - eh / 2, isTall ? 5 : 4, eh, 2.5);
                    ctx.fillStyle = fgPrimary;
                    ctx.fill();
                });
            });
        }

        // === FOOTER MINIMALIS (editable) ===
        if (exportElements.footer && (exportElements.link || exportElements.date)) {
            drawWithTransform("footer", pad, footerTopY, innerW, footerAreaH - 30, function () {
                ctx.strokeStyle = borderInner;
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(pad, footerTopY);
                ctx.lineTo(width - pad, footerTopY);
                ctx.stroke();

                let fy = footerTopY + (isTall ? 56 : 46);
                if (exportElements.link) {
                    const shortLink = shareUrl.replace(/^https?:\/\//, "");
                    const drawLink = shortLink.length > 46 ? shortLink.slice(0, 45) + "…" : shortLink;

                    ctx.font = "600 " + (isTall ? 18 : 15) + "px 'JetBrains Mono', monospace";
                    ctx.fillStyle = fgMuted;
                    ctx.fillText("TAUTAN PESAN", pad, fy);

                    ctx.font = "700 " + (isTall ? 30 : 22) + "px 'JetBrains Mono', monospace";
                    ctx.fillStyle = fgPrimary;
                    ctx.fillText(drawLink, pad, fy + (isTall ? 40 : 34));
                    fy += isTall ? 88 : 74;
                }

                if (exportElements.date) {
                    ctx.font = "500 " + (isTall ? 21 : 17) + "px 'JetBrains Mono', monospace";
                    ctx.fillStyle = fgMuted;
                    ctx.fillText(msg.created_at_display || "00.00 Hz", pad, fy + 6);

                    const tagName = useStoryBg ? currentRatio.toUpperCase() + " IN 9:16" : currentRatio.toUpperCase();
                    const rightTag = "00.00 HZ · " + tagName;
                    const rtW = ctx.measureText(rightTag).width;
                    ctx.fillText(rightTag, width - pad - rtW, fy + 6);
                }
            });
        }

        const dataUrl = off.toDataURL("image/png");
        const blob = await new Promise(function (resolve) {
            off.toBlob(resolve, "image/png");
        });

        lastDataUrl = dataUrl;
        lastBlob = blob;

        if (lastObjectUrl) URL.revokeObjectURL(lastObjectUrl);
        lastObjectUrl = blob ? URL.createObjectURL(blob) : dataUrl;

        lastCleanCanvas = off;
        paintEditorDisplay();

        if (previewImg) previewImg.src = lastObjectUrl;
        if (downloadLink) {
            downloadLink.href = lastObjectUrl;
            downloadLink.download =
                "0000hz-" +
                (msg.public_id || "pesan") +
                "-" +
                (useStoryBg ? "story-" : "") +
                currentRatio.replace(":", "x") +
                ".png";
        }
        return { blob: blob, dataUrl: dataUrl };
    }

    function setShareStatus(text) {
        if (shareStatus) shareStatus.textContent = text;
    }

    async function copyPngToClipboard(blob) {
        if (!blob || !navigator.clipboard || !navigator.clipboard.write || typeof ClipboardItem === "undefined") {
            return false;
        }
        try {
            await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
            return true;
        } catch (_) {
            return false;
        }
    }

    async function shareImageFile(platformHint) {
        if (!lastBlob) {
            await renderMessagePng();
        }
        const fileName = "0000hz-" + (msg.public_id || "pesan") + ".png";
        const baseText =
            (msg.recipient_name ? "Untuk " + msg.recipient_name + " — " : "") +
            "Pesan di 00.00 Hz";
        const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");

        const tryNativeFileShare = async function () {
            if (!(lastBlob && navigator.share && navigator.canShare)) return false;
            try {
                const file = new File([lastBlob], fileName, { type: "image/png" });
                if (navigator.canShare({ files: [file] })) {
                    await navigator.share({
                        title: "00.00 Hz",
                        text: baseText,
                        url: shareUrl,
                        files: [file],
                    });
                    setShareStatus("Gambar berhasil dibagikan.");
                    return true;
                }
            } catch (err) {
                if (err && err.name === "AbortError") return true;
            }
            return false;
        };

        // Tombol utama "Bagikan Gambar" selalu pakai Share Sheet OS dengan file PNG
        if (platformHint === "native") {
            if (await tryNativeFileShare()) return true;
            const copied = await copyPngToClipboard(lastBlob);
            if (copied) {
                setShareStatus("Gambar PNG disalin ke clipboard (tanpa unduh). Tinggal tempel di aplikasi tujuan.");
                return true;
            }
            if (downloadLink) downloadLink.click();
            setShareStatus("Gambar PNG diunduh.");
            return false;
        }

        // Perilaku khusus per platform: salin gambar PNG ke clipboard (tanpa unduh) lalu buka platform tujuan
        if (platformHint === "whatsapp") {
            const copied = await copyPngToClipboard(lastBlob);
            if (copied) {
                window.open(
                    "https://wa.me/?text=" + encodeURIComponent(baseText + "\n" + shareUrl),
                    "_blank",
                    "noopener,noreferrer"
                );
                setShareStatus("Gambar disalin ke clipboard & WhatsApp dibuka — tinggal tempel (Paste) gambarnya.");
                return true;
            }
            if (await tryNativeFileShare()) return true;
            window.open(
                "https://wa.me/?text=" + encodeURIComponent(baseText + "\n" + shareUrl),
                "_blank",
                "noopener,noreferrer"
            );
            setShareStatus("WhatsApp dibuka. Browser ini tidak mendukung salin gambar otomatis.");
            return true;
        }

        if (platformHint === "x") {
            const copied = await copyPngToClipboard(lastBlob);
            const xUrl =
                "https://twitter.com/intent/tweet?text=" +
                encodeURIComponent(baseText) +
                "&url=" +
                encodeURIComponent(shareUrl);
            if (copied) {
                window.open(xUrl, "_blank", "noopener,noreferrer");
                setShareStatus("Gambar disalin ke clipboard & X dibuka — tinggal tempel (Paste) di postingan.");
                return true;
            }
            if (await tryNativeFileShare()) return true;
            window.open(xUrl, "_blank", "noopener,noreferrer");
            setShareStatus("X dibuka. Browser ini tidak mendukung salin gambar otomatis.");
            return true;
        }

        if (platformHint === "instagram") {
            const copied = await copyPngToClipboard(lastBlob);
            if (copied) {
                if (isMobile) {
                    window.location.href = "instagram://story-camera";
                } else {
                    window.open("https://www.instagram.com/", "_blank", "noopener,noreferrer");
                }
                setShareStatus("Gambar disalin ke clipboard — buka Instagram lalu tempel (Paste) di Story atau Chat.");
                return true;
            }
            if (await tryNativeFileShare()) return true;
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(shareUrl).catch(function () {});
            }
            setShareStatus("Browser ini tidak mendukung salin gambar. Tautan disalin, gunakan Unduh Gambar untuk Instagram.");
            return true;
        }

        if (platformHint === "tiktok") {
            const copied = await copyPngToClipboard(lastBlob);
            if (copied) {
                window.open("https://www.tiktok.com/upload", "_blank", "noopener,noreferrer");
                setShareStatus("Gambar disalin ke clipboard & TikTok dibuka.");
                return true;
            }
            if (await tryNativeFileShare()) return true;
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(shareUrl).catch(function () {});
            }
            setShareStatus("Browser ini tidak mendukung salin gambar. Tautan disalin, gunakan Unduh Gambar untuk TikTok.");
            return true;
        }

        if (await tryNativeFileShare()) return true;
        if (await copyPngToClipboard(lastBlob)) {
            setShareStatus("Gambar PNG disalin ke clipboard.");
            return true;
        }
        if (downloadLink) downloadLink.click();
        setShareStatus("Gambar PNG diunduh.");
        return false;
    }

    if (exportBtn && exportPanel) {
        exportBtn.addEventListener("click", async function () {
            const labelEl = exportBtn.querySelector("span");
            if (labelEl) labelEl.textContent = "Merender...";
            exportBtn.disabled = true;
            try {
                await renderMessagePng();
                exportPanel.classList.remove("is-hidden");
                exportPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
                setShareStatus(
                    "Gambar PNG siap diunduh atau dibagikan ke WhatsApp, Instagram, TikTok, dan X."
                );
            } catch (_) {
                setShareStatus("Gagal merender gambar PNG. Coba ulangi.");
            } finally {
                exportBtn.disabled = false;
                if (labelEl) labelEl.textContent = "Export PNG";
            }
        });
    }

    if (closePanelBtn && exportPanel) {
        closePanelBtn.addEventListener("click", function () {
            exportPanel.classList.add("is-hidden");
        });
    }

    if (nativeShareBtn) {
        nativeShareBtn.addEventListener("click", function () {
            shareImageFile("native");
        });
    }

    document.querySelectorAll(".social-btn[data-social]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            const platform = btn.getAttribute("data-social") || "";
            shareImageFile(platform);
        });
    });

    const customRatioRow = document.getElementById("export-custom-ratio-row");
    const customRatioWInput = document.getElementById("custom-ratio-w");
    const customRatioHInput = document.getElementById("custom-ratio-h");
    const storyBgBtn = document.getElementById("story-bg-toggle-btn");
    const transparentBgBtn = document.getElementById("transparent-bg-toggle-btn");
    const storyBgRow = document.getElementById("story-bg-toggle-row");
    const resetSandboxBtn = document.getElementById("reset-export-sandbox-btn");

    const colorBgPicker = document.getElementById("color-bg-picker");
    const colorBgHex = document.getElementById("color-bg-hex");
    const colorCardPicker = document.getElementById("color-card-picker");
    const colorCardHex = document.getElementById("color-card-hex");
    const colorTextPicker = document.getElementById("color-text-picker");
    const colorTextHex = document.getElementById("color-text-hex");

    const fontScaleSlider = document.getElementById("sandbox-font-scale");
    const fontScaleVal = document.getElementById("val-font-scale");
    const radiusSlider = document.getElementById("sandbox-card-radius");
    const radiusVal = document.getElementById("val-card-radius");
    const waveOpSlider = document.getElementById("sandbox-wave-opacity");
    const waveOpVal = document.getElementById("val-wave-opacity");

    let sandboxRenderTimer = null;
    function scheduleSandboxRender() {
        window.clearTimeout(sandboxRenderTimer);
        sandboxRenderTimer = window.setTimeout(function () {
            renderMessagePng().catch(function () {});
        }, 55);
    }

    function syncStoryBgRow() {
        if (!storyBgBtn) return;
        storyBgBtn.classList.toggle("is-hidden", currentRatio === "9:16");
    }

    function bindColorPair(pickerEl, hexEl, key) {
        if (!pickerEl || !hexEl) return;
        pickerEl.addEventListener("input", function () {
            sandbox[key] = pickerEl.value;
            hexEl.value = pickerEl.value.toUpperCase();
            scheduleSandboxRender();
        });
        hexEl.addEventListener("input", function () {
            let v = hexEl.value.trim();
            if (v && !v.startsWith("#")) v = "#" + v;
            if (!v) {
                sandbox[key] = "";
                scheduleSandboxRender();
                return;
            }
            if (isValidHex(v)) {
                sandbox[key] = v;
                pickerEl.value = v;
                scheduleSandboxRender();
            }
        });
    }

    bindColorPair(colorBgPicker, colorBgHex, "bgHex");
    bindColorPair(colorCardPicker, colorCardHex, "cardHex");
    bindColorPair(colorTextPicker, colorTextHex, "textHex");

    if (storyBgBtn) {
        storyBgBtn.addEventListener("click", function () {
            storyBgMode = !storyBgMode;
            storyBgBtn.classList.toggle("is-active", storyBgMode);
            pushHistory();
            renderMessagePng().catch(function () {});
        });
    }

    if (transparentBgBtn) {
        transparentBgBtn.addEventListener("click", function () {
            transparentBgMode = !transparentBgMode;
            transparentBgBtn.classList.toggle("is-active", transparentBgMode);
            pushHistory();
            renderMessagePng().catch(function () {});
        });
    }

    if (customRatioWInput && customRatioHInput) {
        const onRatioInput = function () {
            customRatioW = Math.max(1, Math.min(32, parseInt(customRatioWInput.value, 10) || 2));
            customRatioH = Math.max(1, Math.min(32, parseInt(customRatioHInput.value, 10) || 3));
            if (currentRatio === "custom") scheduleSandboxRender();
        };
        customRatioWInput.addEventListener("input", onRatioInput);
        customRatioHInput.addEventListener("input", onRatioInput);
    }

    if (fontScaleSlider) {
        fontScaleSlider.addEventListener("input", function () {
            sandbox.fontScale = parseInt(fontScaleSlider.value, 10) || 100;
            if (fontScaleVal) fontScaleVal.textContent = sandbox.fontScale + "%";
            scheduleSandboxRender();
        });
    }
    if (radiusSlider) {
        radiusSlider.addEventListener("input", function () {
            sandbox.cardRadius = parseInt(radiusSlider.value, 10) || 0;
            if (radiusVal) radiusVal.textContent = sandbox.cardRadius + "px";
            scheduleSandboxRender();
        });
    }
    if (waveOpSlider) {
        waveOpSlider.addEventListener("input", function () {
            sandbox.waveOpacity = parseInt(waveOpSlider.value, 10) || 0;
            if (waveOpVal) waveOpVal.textContent = sandbox.waveOpacity + "%";
            scheduleSandboxRender();
        });
    }

    const customFontFileInput = document.getElementById("custom-font-file");
    const customFontUrlInput = document.getElementById("custom-font-url");
    const applyFontUrlBtn = document.getElementById("apply-font-url-btn");
    const customFontStatusEl = document.getElementById("custom-font-status");

    if (customFontFileInput) {
        customFontFileInput.addEventListener("change", async function () {
            const file = customFontFileInput.files && customFontFileInput.files[0];
            if (!file) return;
            if (!ALLOWED_FONT_EXT.test(file.name)) {
                if (customFontStatusEl) customFontStatusEl.textContent = "Format harus .ttf/.otf/.woff/.woff2";
                customFontFileInput.value = "";
                return;
            }
            if (file.size > MAX_FONT_BYTES) {
                if (customFontStatusEl) customFontStatusEl.textContent = "Ukuran font maks 5 MB";
                customFontFileInput.value = "";
                return;
            }
            try {
                const buf = await file.arrayBuffer();
                if (!validateFontMagicBytes(buf)) {
                    if (customFontStatusEl) customFontStatusEl.textContent = "File font tidak valid / ditolak";
                    customFontFileInput.value = "";
                    return;
                }
                const family = "ZeroHzCustomFont_" + Date.now();
                const face = new FontFace(family, buf);
                await face.load();
                document.fonts.add(face);
                customFontFamily = family;
                if (customFontStatusEl) customFontStatusEl.textContent = file.name.slice(0, 22);
                renderMessagePng().catch(function () {});
            } catch (_) {
                if (customFontStatusEl) customFontStatusEl.textContent = "Gagal memuat file font";
            }
        });
    }

    if (applyFontUrlBtn && customFontUrlInput) {
        applyFontUrlBtn.addEventListener("click", async function () {
            const url = customFontUrlInput.value.trim();
            if (!url) {
                customFontFamily = "";
                if (customFontStatusEl) customFontStatusEl.textContent = "Default (Lora)";
                renderMessagePng().catch(function () {});
                return;
            }
            if (!isSafeFontUrl(url)) {
                if (customFontStatusEl) customFontStatusEl.textContent = "Gunakan URL HTTPS font valid";
                return;
            }
            try {
                const parsed = new URL(url);
                if (parsed.hostname.toLowerCase() === "fonts.googleapis.com") {
                    const famParam = parsed.searchParams.get("family") || "";
                    const famName = famParam.split(":")[0].replace(/\+/g, " ").trim();
                    if (!famName) {
                        if (customFontStatusEl) customFontStatusEl.textContent = "URL Google Fonts tidak valid";
                        return;
                    }
                    if (activeFontLinkEl && activeFontLinkEl.parentNode) {
                        activeFontLinkEl.parentNode.removeChild(activeFontLinkEl);
                    }
                    const link = document.createElement("link");
                    link.rel = "stylesheet";
                    link.href = url;
                    link.crossOrigin = "anonymous";
                    document.head.appendChild(link);
                    activeFontLinkEl = link;
                    await new Promise(function (resolve) {
                        link.onload = resolve;
                        link.onerror = resolve;
                        window.setTimeout(resolve, 1500);
                    });
                    customFontFamily = famName.replace(/['"]/g, "");
                    if (customFontStatusEl) customFontStatusEl.textContent = customFontFamily.slice(0, 22);
                    renderMessagePng().catch(function () {});
                } else {
                    const family = "ZeroHzUrlFont_" + Date.now();
                    const face = new FontFace(family, "url(" + url + ")");
                    await face.load();
                    document.fonts.add(face);
                    customFontFamily = family;
                    if (customFontStatusEl) customFontStatusEl.textContent = "Font URL aktif";
                    renderMessagePng().catch(function () {});
                }
            } catch (_) {
                if (customFontStatusEl) customFontStatusEl.textContent = "Gagal memuat font dari URL";
            }
        });
    }

    // === Interaksi Drag, Pindah & Zoom In/Out Langsung pada Canvas Editor ===
    if (editorCanvas) {
        let dragging = false;
        let dragStartX = 0;
        let dragStartY = 0;
        let origX = 0;
        let origY = 0;

        function toCanvasCoords(clientX, clientY) {
            const rect = editorCanvas.getBoundingClientRect();
            const scaleX = editorCanvas.width / Math.max(1, rect.width);
            const scaleY = editorCanvas.height / Math.max(1, rect.height);
            return {
                x: (clientX - rect.left) * scaleX,
                y: (clientY - rect.top) * scaleY,
            };
        }

        function hitTestElement(cx, cy) {
            const priority = ["song", "gif", "message", "recipient", "category", "header", "footer", "wave"];
            for (let i = 0; i < priority.length; i++) {
                const k = priority[i];
                const b = elBoxes[k];
                if (b && cx >= b.x - 16 && cx <= b.x + b.w + 16 && cy >= b.y - 16 && cy <= b.y + b.h + 16) {
                    return k;
                }
            }
            return null;
        }

        editorCanvas.addEventListener("pointerdown", function (e) {
            if (!editorCanvas.width) return;
            const pt = toCanvasCoords(e.clientX, e.clientY);
            const hit = hitTestElement(pt.x, pt.y);
            selectedElKey = hit;
            if (hit) {
                dragging = true;
                dragStartX = pt.x;
                dragStartY = pt.y;
                origX = elTransforms[hit].x;
                origY = elTransforms[hit].y;
                try {
                    editorCanvas.setPointerCapture(e.pointerId);
                } catch (_) {}
            }
            paintEditorDisplay();
        });

        editorCanvas.addEventListener("pointermove", function (e) {
            if (!dragging || !selectedElKey) return;
            const pt = toCanvasCoords(e.clientX, e.clientY);
            elTransforms[selectedElKey].x = origX + (pt.x - dragStartX);
            elTransforms[selectedElKey].y = origY + (pt.y - dragStartY);
            scheduleSandboxRender();
        });

        const endDrag = function () {
            if (dragging) {
                dragging = false;
                pushHistory();
                renderMessagePng().catch(function () {});
            }
        };
        editorCanvas.addEventListener("pointerup", endDrag);
        editorCanvas.addEventListener("pointercancel", endDrag);

        editorCanvas.addEventListener(
            "wheel",
            function (e) {
                if (!selectedElKey) return;
                e.preventDefault();
                const delta = e.deltaY < 0 ? 0.08 : -0.08;
                const next = Math.max(0.4, Math.min(2.4, elTransforms[selectedElKey].s + delta));
                elTransforms[selectedElKey].s = Number(next.toFixed(2));
                updateEditorToolbar();
                scheduleSandboxRender();
            },
            { passive: false }
        );
    }

    function nudgeSelectedScale(delta) {
        if (!selectedElKey) return;
        const next = Math.max(0.4, Math.min(2.4, elTransforms[selectedElKey].s + delta));
        elTransforms[selectedElKey].s = Number(next.toFixed(2));
        pushHistory();
        updateEditorToolbar();
        renderMessagePng().catch(function () {});
    }

    if (editorZoomInBtn) editorZoomInBtn.addEventListener("click", function () { nudgeSelectedScale(0.1); });
    if (editorZoomOutBtn) editorZoomOutBtn.addEventListener("click", function () { nudgeSelectedScale(-0.1); });
    if (editorDeleteBtn) editorDeleteBtn.addEventListener("click", deleteSelectedElement);
    if (editorUndoBtn) editorUndoBtn.addEventListener("click", performUndo);
    if (editorRedoBtn) editorRedoBtn.addEventListener("click", performRedo);
    if (editorResetPosBtn) {
        editorResetPosBtn.addEventListener("click", function () {
            elTransforms = defaultTransforms();
            Object.keys(exportElements).forEach(function (k) { exportElements[k] = true; });
            selectedElKey = null;
            document.querySelectorAll("[data-toggle-el]").forEach(function (c) {
                c.classList.add("is-active");
            });
            pushHistory();
            updateEditorToolbar();
            renderMessagePng().catch(function () {});
        });
    }

    document.addEventListener("keydown", function (e) {
        if (!exportPanel || exportPanel.classList.contains("is-hidden")) return;
        const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
        const type = (e.target && e.target.type) ? String(e.target.type).toLowerCase() : "";
        const isTextInput = tag === "textarea" || (tag === "input" && ["text", "url", "search", "number", "password"].indexOf(type) !== -1);
        if (isTextInput) return;

        const key = (e.key || "").toLowerCase();
        if (key === "escape" && selectedElKey) {
            e.preventDefault();
            selectedElKey = null;
            paintEditorDisplay();
        } else if ((key === "delete" || key === "backspace") && selectedElKey) {
            e.preventDefault();
            deleteSelectedElement();
        } else if ((e.ctrlKey || e.metaKey) && key === "z") {
            e.preventDefault();
            if (e.shiftKey) performRedo();
            else performUndo();
        } else if ((e.ctrlKey || e.metaKey) && key === "y") {
            e.preventDefault();
            performRedo();
        }
    });

    // Simpan snapshot awal ketika panel export dibuka pertama kali
    pushHistory();

    if (resetSandboxBtn) {
        resetSandboxBtn.addEventListener("click", function () {
            sandbox.bgHex = "";
            sandbox.cardHex = "";
            sandbox.textHex = "";
            sandbox.fontScale = 100;
            sandbox.cardRadius = 38;
            sandbox.waveOpacity = 100;
            elTransforms = defaultTransforms();
            selectedElKey = null;
            customFontFamily = "";
            if (customFontFileInput) customFontFileInput.value = "";
            if (customFontUrlInput) customFontUrlInput.value = "";
            if (customFontStatusEl) customFontStatusEl.textContent = "Default (Lora)";
            if (colorBgHex) colorBgHex.value = "";
            if (colorCardHex) colorCardHex.value = "";
            if (colorTextHex) colorTextHex.value = "";
            if (fontScaleSlider) fontScaleSlider.value = "100";
            if (fontScaleVal) fontScaleVal.textContent = "100%";
            if (radiusSlider) radiusSlider.value = "38";
            if (radiusVal) radiusVal.textContent = "38px";
            if (waveOpSlider) waveOpSlider.value = "100";
            if (waveOpVal) waveOpVal.textContent = "100%";
            pushHistory();
            renderMessagePng().catch(function () {});
        });
    }

    document.querySelectorAll(".ratio-chip[data-ratio]").forEach(function (chip) {
        chip.addEventListener("click", function () {
            currentRatio = chip.getAttribute("data-ratio") || "auto";
            document.querySelectorAll(".ratio-chip").forEach(function (c) {
                c.classList.toggle("is-active", c === chip);
            });
            if (customRatioRow) {
                customRatioRow.classList.toggle("is-hidden", currentRatio !== "custom");
            }
            syncStoryBgRow();
            pushHistory();
            renderMessagePng().catch(function () {});
        });
    });
    syncStoryBgRow();

    document.querySelectorAll("[data-card-theme]").forEach(function (chip) {
        chip.addEventListener("click", function () {
            cardThemeMode = chip.getAttribute("data-card-theme") || "auto";
            document.querySelectorAll("[data-card-theme]").forEach(function (c) {
                c.classList.toggle("is-active", c === chip);
            });
            pushHistory();
            renderMessagePng().catch(function () {});
        });
    });

    document.querySelectorAll("[data-card-align]").forEach(function (chip) {
        chip.addEventListener("click", function () {
            cardAlign = chip.getAttribute("data-card-align") || "left";
            document.querySelectorAll("[data-card-align]").forEach(function (c) {
                c.classList.toggle("is-active", c === chip);
            });
            pushHistory();
            renderMessagePng().catch(function () {});
        });
    });

    document.querySelectorAll("[data-toggle-el]").forEach(function (chip) {
        chip.addEventListener("click", function () {
            const key = chip.getAttribute("data-toggle-el");
            if (!key || !(key in exportElements)) return;
            exportElements[key] = !exportElements[key];
            chip.classList.toggle("is-active", exportElements[key]);
            pushHistory();
            renderMessagePng().catch(function () {});
        });
    });

    // =========================================================================
    // 4. Export Video Bersuara (Kartu PNG + Wave Live Beat + Musik Preview 30 dtk)
    // =========================================================================
    const exportVideoBtn = document.getElementById("export-video-btn");
    const videoPanel = document.getElementById("export-video-panel");
    const videoStatusEl = document.getElementById("export-video-status");
    const stopVideoBtn = document.getElementById("stop-video-btn");
    const videoProgressBar = document.getElementById("video-progress-bar");
    const videoPreviewEl = document.getElementById("export-video-preview");
    const videoActionsEl = document.getElementById("export-video-actions");
    const videoDownloadLink = document.getElementById("export-video-download");
    const shareVideoBtn = document.getElementById("share-video-btn");

    let activeRecorder = null;
    let activeRecStopFn = null;
    let lastVideoBlob = null;
    let lastVideoUrl = null;
    let lastVideoExt = "webm";

    function pickVideoMimeType() {
        const candidates = [
            { mime: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", ext: "mp4" },
            { mime: "video/mp4", ext: "mp4" },
            { mime: "video/webm;codecs=vp8,opus", ext: "webm" },
            { mime: "video/webm;codecs=vp9,opus", ext: "webm" },
            { mime: "video/webm", ext: "webm" },
        ];
        if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) {
            return { mime: "", ext: "webm" };
        }
        for (let i = 0; i < candidates.length; i++) {
            if (MediaRecorder.isTypeSupported(candidates[i].mime)) {
                return candidates[i];
            }
        }
        return { mime: "", ext: "webm" };
    }

    async function startVideoExport() {
        if (!msg || !msg.has_song || !msg.song_preview_url) return;
        if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
            if (videoPanel) videoPanel.classList.remove("is-hidden");
            if (videoStatusEl) videoStatusEl.textContent = "Browser ini belum mendukung perekaman video otomatis.";
            return;
        }

        // Hentikan audio global agar tidak dobel suara saat merekam
        if (window.ZeroHzAudio) window.ZeroHzAudio.stop();
        if (activeRecStopFn) activeRecStopFn();

        // Pastikan panel preview & base canvas sudah dirender
        if (exportPanel) {
            exportPanel.classList.remove("is-hidden");
            exportPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
        if (videoPanel) videoPanel.classList.remove("is-hidden");
        if (videoActionsEl) videoActionsEl.classList.add("is-hidden");
        if (videoPreviewEl) videoPreviewEl.classList.add("is-hidden");
        if (videoProgressBar) videoProgressBar.style.width = "0%";
        if (stopVideoBtn) stopVideoBtn.classList.remove("is-hidden");
        if (videoStatusEl) videoStatusEl.textContent = "Menyiapkan audio & kartu...";

        try {
            await renderMessagePng();
        } catch (_) {}
        if (!lastCleanCanvas) return;

        const isMobileRec =
            /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "") ||
            window.innerWidth < 768;
        const maxRecW = isMobileRec ? 540 : 720;
        const recScale = Math.min(1, maxRecW / lastCleanCanvas.width);
        const recW = Math.max(240, Math.round((lastCleanCanvas.width * recScale) / 2) * 2);
        const recH = Math.max(240, Math.round((lastCleanCanvas.height * recScale) / 2) * 2);
        const recFps = isMobileRec ? 20 : 30;
        const recBitrate = isMobileRec ? 1100000 : 2000000;

        // Downscale canvas agar RAM/GPU mobile tidak overload (cegah force close & layar hitam)
        const baseSnapshot = document.createElement("canvas");
        baseSnapshot.width = recW;
        baseSnapshot.height = recH;
        const bctx = baseSnapshot.getContext("2d");
        bctx.fillStyle = cardThemeMode === "light" ? "#f3f2ee" : "#0b0b0f";
        bctx.fillRect(0, 0, recW, recH);
        bctx.drawImage(lastCleanCanvas, 0, 0, recW, recH);

        const recCanvas = document.createElement("canvas");
        recCanvas.width = recW;
        recCanvas.height = recH;
        const rctx = recCanvas.getContext("2d", { alpha: false });
        rctx.drawImage(baseSnapshot, 0, 0);

        // Audio same-origin proxy agar bisa masuk MediaStream tanpa diblokir CORS
        const audioSrc = msg.audio_proxy_url || msg.song_preview_url;
        const recAudio = new Audio();
        recAudio.preload = "auto";
        recAudio.playsInline = true;
        recAudio.src = audioSrc;

        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const actx = new AudioCtx();
        const dest = actx.createMediaStreamDestination();
        const analyser = actx.createAnalyser();
        analyser.fftSize = 128;
        const srcNode = actx.createMediaElementSource(recAudio);
        srcNode.connect(analyser);
        analyser.connect(dest);
        analyser.connect(actx.destination);

        const freqBins = new Uint8Array(analyser.frequencyBinCount);
        const canvasStream = recCanvas.captureStream(recFps);
        const combinedStream = new MediaStream();
        canvasStream.getVideoTracks().forEach(function (t) { combinedStream.addTrack(t); });
        dest.stream.getAudioTracks().forEach(function (t) { combinedStream.addTrack(t); });

        const picked = pickVideoMimeType();
        lastVideoExt = picked.ext;
        const recorder = new MediaRecorder(
            combinedStream,
            picked.mime
                ? {
                    mimeType: picked.mime,
                    videoBitsPerSecond: recBitrate,
                    audioBitsPerSecond: 128000,
                }
                : undefined
        );
        activeRecorder = recorder;

        const chunks = [];
        recorder.ondataavailable = function (e) {
            if (e.data && e.data.size > 0) chunks.push(e.data);
        };

        let animRunning = true;
        let frameTimer = null;
        let safetyTimer = null;
        const light = cardThemeMode === "auto" ? isLightTheme() : cardThemeMode === "light";
        const barColor = isValidHex(sandbox.textHex)
            ? sandbox.textHex
            : (light ? "#111114" : "#f7f7f9");

        function finishRecording() {
            if (!animRunning) return;
            animRunning = false;
            if (frameTimer) {
                window.clearInterval(frameTimer);
                frameTimer = null;
            }
            if (safetyTimer) {
                window.clearTimeout(safetyTimer);
                safetyTimer = null;
            }
            try { recAudio.pause(); } catch (_) {}
            if (recorder.state === "recording") {
                try {
                    recorder.stop();
                } catch (_) {}
            }
            if (stopVideoBtn) stopVideoBtn.classList.add("is-hidden");
        }
        activeRecStopFn = finishRecording;

        recorder.onstop = function () {
            animRunning = false;
            if (frameTimer) {
                window.clearInterval(frameTimer);
                frameTimer = null;
            }
            if (safetyTimer) {
                window.clearTimeout(safetyTimer);
                safetyTimer = null;
            }
            try { actx.close(); } catch (_) {}
            // Segera bebaskan memori canvas setelah perekaman selesai (penting untuk mobile)
            baseSnapshot.width = 0;
            baseSnapshot.height = 0;
            recCanvas.width = 0;
            recCanvas.height = 0;
            const blob = new Blob(chunks, { type: picked.mime || "video/webm" });
            lastVideoBlob = blob;
            if (lastVideoUrl) URL.revokeObjectURL(lastVideoUrl);
            lastVideoUrl = URL.createObjectURL(blob);

            if (videoPreviewEl) {
                videoPreviewEl.src = lastVideoUrl;
                videoPreviewEl.classList.remove("is-hidden");
            }
            if (videoDownloadLink) {
                videoDownloadLink.href = lastVideoUrl;
                videoDownloadLink.download = "0000hz-" + (msg.public_id || "pesan") + "." + lastVideoExt;
            }
            if (videoActionsEl) videoActionsEl.classList.remove("is-hidden");
            if (videoProgressBar) videoProgressBar.style.width = "100%";
            if (videoStatusEl) {
                videoStatusEl.textContent = "Video siap diunduh / dibagikan (." + lastVideoExt.toUpperCase() + ")";
            }
            activeRecorder = null;
            activeRecStopFn = null;
        };

        const stripH = Math.max(40, Math.round(recCanvas.height * 0.065));
        const stripY = 0;

        function drawFrame() {
            if (!animRunning) return;
            // Hanya repaint strip equalizer kecil di bagian atas agar main thread ringan & audio tidak tersendat
            rctx.drawImage(baseSnapshot, 0, stripY, recW, stripH, 0, stripY, recW, stripH);

            analyser.getByteFrequencyData(freqBins);
            let sum = 0;
            for (let i = 0; i < 16; i++) sum += freqBins[i];
            const energy = sum / (16 * 255);

            // Overlay indikator live beat wave tipis & elegan di bagian paling atas kartu
            const bars = 24;
            const totalW = recW * 0.42;
            const startX = (recW - totalW) / 2;
            const barW = Math.max(2, (totalW / bars) * 0.55);
            const stepX = totalW / bars;
            const baseY = Math.round(stripH * 0.55);
            const maxBar = Math.max(10, Math.round(stripH * 0.42));
            rctx.save();
            rctx.fillStyle = barColor;
            rctx.globalAlpha = 0.55 + energy * 0.35;
            for (let i = 0; i < bars; i++) {
                const v = (freqBins[Math.min(freqBins.length - 1, i)] || 0) / 255;
                const bh = Math.max(3, 3 + v * maxBar);
                rctx.fillRect(startX + i * stepX, baseY - bh / 2, barW, bh);
            }
            rctx.restore();

            const dur = recAudio.duration && Number.isFinite(recAudio.duration) ? recAudio.duration : 30;
            const pct = Math.min(100, (recAudio.currentTime / dur) * 100);
            if (videoProgressBar) videoProgressBar.style.width = pct.toFixed(1) + "%";
            if (videoStatusEl) {
                videoStatusEl.textContent = "Merekam video bersuara... " + Math.round(pct) + "%";
            }
        }

        recAudio.addEventListener("ended", finishRecording, { once: true });

        try {
            if (actx.state === "suspended") await actx.resume();
            drawFrame();
            // Beri waktu 1 frame awal ter-paint agar frame pertama tidak pernah hitam di mobile
            await new Promise(function (r) { window.setTimeout(r, 80); });
            // Start TANPA timeslice agar file MP4/WebM utuh & memiliki header/metadata lengkap untuk galeri & aplikasi lain
            recorder.start();
            await recAudio.play();
            frameTimer = window.setInterval(drawFrame, Math.round(1000 / recFps));
            safetyTimer = window.setTimeout(finishRecording, 32000);
        } catch (_) {
            finishRecording();
            if (videoStatusEl) videoStatusEl.textContent = "Gagal memutar audio untuk rekaman video.";
        }
    }

    if (exportVideoBtn) {
        exportVideoBtn.addEventListener("click", function () {
            startVideoExport();
        });
    }
    if (stopVideoBtn) {
        stopVideoBtn.addEventListener("click", function () {
            if (activeRecStopFn) activeRecStopFn();
        });
    }
    if (shareVideoBtn) {
        shareVideoBtn.addEventListener("click", async function () {
            if (!lastVideoBlob) return;
            const fileName = "0000hz-" + (msg.public_id || "pesan") + "." + lastVideoExt;
            const baseText =
                (msg.recipient_name ? "Untuk " + msg.recipient_name + " — " : "") +
                "Pesan di 00.00 Hz";
            if (navigator.share && navigator.canShare) {
                try {
                    const file = new File([lastVideoBlob], fileName, {
                        type: lastVideoBlob.type || "video/" + lastVideoExt,
                    });
                    if (navigator.canShare({ files: [file] })) {
                        await navigator.share({
                            title: "00.00 Hz",
                            text: baseText,
                            url: shareUrl,
                            files: [file],
                        });
                        return;
                    }
                } catch (_) {}
            }
            if (videoDownloadLink) videoDownloadLink.click();
        });
    }

    // Render ulang gambar saat tema berubah jika panel export sedang terbuka
    document.addEventListener("zeroHzThemeChanged", function () {
        if (exportPanel && !exportPanel.classList.contains("is-hidden")) {
            renderMessagePng().catch(function () {});
        }
    });
})();
