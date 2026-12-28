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
    let cardThemeMode = "auto"; // "auto" | "dark" | "light"
    let cardAlign = "left"; // "left" | "center"
    const exportElements = { wave: true, song: true, link: true, date: true };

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
        const isTall = currentRatio === "9:16";
        const isSquare = currentRatio === "1:1";
        const hasFixedRatio = Boolean(ratioMap[currentRatio]);

        const rawContent = msg.is_locked
            ? "Pesan ini masih terjadwal.\nAkan terbuka otomatis pada " + (msg.unlock_at_display || "")
            : (msg.content || "");

        const cardMargin = isSquare ? 44 : 56;
        const cardX = cardMargin;
        const cardY = cardMargin;
        const cardW = width - cardMargin * 2;
        const pad = cardX + (isSquare ? 56 : 72);
        const innerW = width - pad * 2;

        const hasSong = !msg.is_locked && msg.has_song && exportElements.song;
        const songBoxH = hasSong ? (isSquare ? 136 : isTall ? 196 : 162) : 0;
        const songGap = hasSong ? (isTall ? 68 : 44) : 0;
        const footerAreaH = exportElements.link || exportElements.date
            ? (isSquare ? 158 : isTall ? 200 : 184)
            : 64;
        const headerAreaH = isSquare ? 186 : isTall ? 250 : 226;

        const probe = document.createElement("canvas").getContext("2d");
        let height = ratioMap[currentRatio] || 1350;

        let msgFontSize = isTall
            ? rawContent.length > 260 ? 40 : rawContent.length > 140 ? 48 : 56
            : isSquare
            ? rawContent.length > 220 ? 28 : rawContent.length > 120 ? 34 : 42
            : rawContent.length > 260 ? 34 : rawContent.length > 150 ? 40 : 48;
        let lineHeight = Math.round(msgFontSize * 1.46);
        let contentLines = [];

        if (hasFixedRatio) {
            const availForMsg = height - cardMargin * 2 - headerAreaH - (songBoxH + songGap) - footerAreaH - 170;
            if (rawContent) {
                for (let attempt = 0; attempt < 16; attempt++) {
                    probe.font = "italic 400 " + msgFontSize + "px 'Lora', Georgia, serif";
                    contentLines = wrapText(probe, rawContent, innerW);
                    if (contentLines.length * lineHeight <= availForMsg || msgFontSize <= 22) break;
                    msgFontSize -= 2;
                    lineHeight = Math.round(msgFontSize * 1.38);
                }
            }
        } else {
            const MAX_H = 1520;
            const MIN_H = 1040;
            const baseChrome = cardMargin * 2 + headerAreaH + (songBoxH + songGap) + footerAreaH + 170;
            if (rawContent) {
                for (let attempt = 0; attempt < 12; attempt++) {
                    probe.font = "italic 400 " + msgFontSize + "px 'Lora', Georgia, serif";
                    contentLines = wrapText(probe, rawContent, innerW);
                    const needed = baseChrome + contentLines.length * lineHeight;
                    if (needed <= MAX_H) {
                        height = Math.max(MIN_H, needed);
                        break;
                    }
                    if (msgFontSize <= 24) {
                        height = MAX_H;
                        break;
                    }
                    msgFontSize -= 3;
                    lineHeight = Math.round(msgFontSize * 1.4);
                    height = MAX_H;
                }
            } else {
                height = Math.max(MIN_H, baseChrome);
            }
        }

        const cardH = height - cardMargin * 2;
        const off = document.createElement("canvas");
        off.width = width;
        off.height = height;
        const ctx = off.getContext("2d");

        // Palet Editorial Poster (Dark Obsidian vs Warm Paper)
        const bgTop = light ? "#f3f2ee" : "#0b0b0f";
        const bgBot = light ? "#e3e2dc" : "#040406";
        const cardFillA = light ? "#ffffff" : "#121216";
        const cardFillB = light ? "#f9f8f4" : "#09090c";
        const fgPrimary = light ? "#111114" : "#f7f7f9";
        const fgSecondary = light ? "#25252d" : "#e6e6ee";
        const fgMuted = light ? "#585864" : "#9c9ca8";
        const borderInner = light ? "rgba(17,17,20,0.09)" : "rgba(255,255,255,0.09)";
        const waveRgb = light ? "17, 17, 20" : "255, 255, 255";

        const bgGrad = ctx.createLinearGradient(0, 0, width, height);
        bgGrad.addColorStop(0, bgTop);
        bgGrad.addColorStop(1, bgBot);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);

        // Kartu utama tanpa outline kasar
        ctx.save();
        ctx.shadowColor = light ? "rgba(17,17,20,0.1)" : "rgba(0,0,0,0.68)";
        ctx.shadowBlur = 54;
        ctx.shadowOffsetY = 20;
        drawRoundRect(ctx, cardX, cardY, cardW, cardH, 38);
        const cardGrad = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH);
        cardGrad.addColorStop(0, cardFillA);
        cardGrad.addColorStop(1, cardFillB);
        ctx.fillStyle = cardGrad;
        ctx.fill();
        ctx.restore();

        // Cahaya atmosfer & gelombang dalam kartu
        ctx.save();
        drawRoundRect(ctx, cardX, cardY, cardW, cardH, 38);
        ctx.clip();

        if (fxMode !== "off") {
            const glowCenterY = height * 0.44;
            const glowRadius = fxMode === "studio" ? width * 0.74 : width * 0.56;
            const g1 = ctx.createRadialGradient(width * 0.5, glowCenterY, 10, width * 0.5, glowCenterY, glowRadius);
            g1.addColorStop(0, "rgba(" + waveRgb + ", " + (fxMode === "studio" ? 0.13 : 0.08) + ")");
            g1.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = g1;
            ctx.fillRect(cardX, cardY, cardW, cardH);
        }

        if (exportElements.wave) {
            const waveY = isTall ? height * 0.22 : isSquare ? 190 : 235;
            const waveAmpScale = isTall ? 1.35 : isSquare ? 0.78 : 1.02;
            if (waveStyle === "pulse") {
                for (let r = 0; r < (isTall ? 6 : 5); r++) {
                    ctx.beginPath();
                    ctx.arc(width * 0.5, waveY, (56 + r * 42) * waveAmpScale, 0, Math.PI * 2);
                    ctx.strokeStyle = "rgba(" + waveRgb + ", " + (0.14 - r * 0.02).toFixed(3) + ")";
                    ctx.lineWidth = r === 0 ? 2.2 : 1.2;
                    ctx.stroke();
                }
            } else if (waveStyle === "line") {
                ctx.beginPath();
                for (let x = cardX; x <= cardX + cardW; x += 12) {
                    const t = (x - cardX) / cardW;
                    const env = Math.pow(Math.sin(t * Math.PI), 1.1);
                    const wy = waveY + Math.sin(t * Math.PI * 5.2) * 38 * waveAmpScale * env;
                    if (x === cardX) ctx.moveTo(x, wy);
                    else ctx.lineTo(x, wy);
                }
                ctx.strokeStyle = "rgba(" + waveRgb + ", 0.24)";
                ctx.lineWidth = 2.6;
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
                            norm * (isOcean ? 74 : 96) * waveAmpScale * env +
                            Math.sin(t * Math.PI * (isOcean ? 2.4 + s * 0.4 : 1.8 + s * 0.14) + s * 0.45) *
                                34 *
                                waveAmpScale *
                                env;
                        if (x === cardX) ctx.moveTo(x, wy);
                        else ctx.lineTo(x, wy);
                    }
                    const alpha = 0.05 + (1 - Math.abs(norm) * 1.7) * 0.13;
                    ctx.strokeStyle = "rgba(" + waveRgb + ", " + alpha.toFixed(3) + ")";
                    ctx.lineWidth = s === Math.floor(count / 2) ? 2.1 : 1.15;
                    ctx.stroke();
                }
            }
        }
        ctx.restore();

        // === HEADER ===
        const headY = cardY + (isSquare ? 72 : 94);
        ctx.beginPath();
        ctx.arc(pad + 8, headY - 7, 7, 0, Math.PI * 2);
        ctx.fillStyle = fgPrimary;
        ctx.fill();

        ctx.font = "700 24px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgPrimary;
        ctx.fillText("00.00 HZ", pad + 28, headY);

        const codeText = (msg.public_id || "").toUpperCase() + (msg.channel_code ? " · " + msg.channel_code : "");
        ctx.font = "600 19px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgMuted;
        const codeW = ctx.measureText(codeText).width;
        ctx.fillText(codeText, width - pad - codeW, headY);

        if (msg.category_label) {
            const catY = headY + (isSquare ? 44 : 56);
            const catText = msg.category_label.toUpperCase();
            ctx.font = "600 17px 'JetBrains Mono', monospace";
            const cw = ctx.measureText(catText).width + 34;
            drawRoundRect(ctx, pad, catY - 26, cw, 36, 18);
            ctx.fillStyle = light ? "rgba(17,17,20,0.07)" : "rgba(255,255,255,0.1)";
            ctx.fill();
            ctx.fillStyle = fgPrimary;
            ctx.fillText(catText, pad + 17, catY - 2);
        }

        // === GRUP FOKAL TENGAH (Penerima + Pesan + KARTU LAGU jadi satu kesatuan ter-highlight!) ===
        const footerTopY = cardY + cardH - footerAreaH;
        const centerStartY = cardY + headerAreaH;
        const centerEndY = footerTopY - 28;
        const recFontSize = isTall ? 72 : isSquare ? 52 : 62;
        const recBlockH = 34 + recFontSize + 36;
        const quoteBlockH = contentLines.length ? 54 + contentLines.length * lineHeight : 0;
        const totalGroupH = recBlockH + quoteBlockH + (hasSong ? songGap + songBoxH : 0);

        let midY = centerStartY + Math.max(0, (centerEndY - centerStartY - totalGroupH) * (isTall ? 0.45 : 0.4));

        // Teks dengan perataan Kiri atau Tengah
        ctx.save();
        ctx.textAlign = isCentered ? "center" : "left";
        const anchorX = isCentered ? width * 0.5 : pad;

        ctx.font = "700 " + (isTall ? 24 : 21) + "px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgSecondary;
        ctx.fillText("UNTUK", anchorX, midY);

        midY += recFontSize + 8;
        ctx.font = "700 " + recFontSize + "px 'Plus Jakarta Sans', sans-serif";
        ctx.fillStyle = fgPrimary;
        const recName = msg.recipient_name || "Tanpa Nama";
        const displayRec = recName.length > 26 ? recName.slice(0, 25) + "…" : recName;
        ctx.fillText(displayRec, anchorX, midY);

        midY += isSquare ? 28 : 38;
        if (isCentered) {
            ctx.strokeStyle = fgPrimary;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(width * 0.5 - 48, midY);
            ctx.lineTo(width * 0.5 + 48, midY);
            ctx.stroke();
        } else {
            ctx.strokeStyle = fgPrimary;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(pad, midY);
            ctx.lineTo(pad + 96, midY);
            ctx.stroke();
            ctx.strokeStyle = borderInner;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(pad + 106, midY);
            ctx.lineTo(width - pad, midY);
            ctx.stroke();
        }

        if (contentLines.length) {
            midY += isSquare ? 42 : 58;
            ctx.font = "italic 700 " + (isTall ? 100 : 80) + "px 'Lora', Georgia, serif";
            ctx.fillStyle = light ? "rgba(17,17,20,0.14)" : "rgba(255,255,255,0.16)";
            ctx.fillText("“", isCentered ? anchorX : pad - 6, midY + 14);

            midY += isSquare ? 26 : 36;
            ctx.font = "italic 400 " + msgFontSize + "px 'Lora', Georgia, serif";
            ctx.fillStyle = fgSecondary;
            contentLines.forEach(function (line) {
                ctx.fillText(line, anchorX, midY);
                midY += lineHeight;
            });
        }
        ctx.restore();

        // === KARTU LAGU (Tepat di bawah pesan, ikut ter-highlight di rasio 9:16!) ===
        if (hasSong) {
            const songTopY = Math.min(centerEndY - songBoxH, midY + songGap - 16);
            ctx.save();
            ctx.shadowColor = light ? "rgba(17,17,20,0.08)" : "rgba(0,0,0,0.55)";
            ctx.shadowBlur = 28;
            ctx.shadowOffsetY = 10;
            drawRoundRect(ctx, pad, songTopY, innerW, songBoxH, 26);
            ctx.fillStyle = light ? "#f1f0ea" : "#1a1a21";
            ctx.fill();
            ctx.restore();

            const artSize = songBoxH - 42;
            const artX = pad + 21;
            const artY = songTopY + 21;
            const artImg = await loadArtworkImage(msg.song_artwork);

            ctx.save();
            drawRoundRect(ctx, artX, artY, artSize, artSize, 16);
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

            const textX = artX + artSize + 26;
            ctx.font = "600 14px 'JetBrains Mono', monospace";
            ctx.fillStyle = fgMuted;
            ctx.fillText("SOUNDTRACK", textX, songTopY + Math.round(songBoxH * 0.28));

            ctx.font = "700 " + (isSquare ? 26 : 32) + "px 'Plus Jakarta Sans', sans-serif";
            ctx.fillStyle = fgPrimary;
            const songT = String(msg.song_title || "");
            ctx.fillText(songT.length > 26 ? songT.slice(0, 25) + "…" : songT, textX, songTopY + Math.round(songBoxH * 0.55));

            ctx.font = "400 " + (isSquare ? 20 : 24) + "px 'Plus Jakarta Sans', sans-serif";
            ctx.fillStyle = fgMuted;
            const songA = String(msg.song_artist || "");
            ctx.fillText(songA.length > 32 ? songA.slice(0, 31) + "…" : songA, textX, songTopY + Math.round(songBoxH * 0.77));

            const eqHeights = [14, 30, 20, 38, 16];
            eqHeights.forEach(function (eh, idx) {
                const ex = pad + innerW - 58 + idx * 9;
                drawRoundRect(ctx, ex, songTopY + songBoxH / 2 - eh / 2, 4, eh, 2);
                ctx.fillStyle = fgPrimary;
                ctx.fill();
            });
        }

        // === FOOTER MINIMALIS ===
        if (exportElements.link || exportElements.date) {
            ctx.strokeStyle = borderInner;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(pad, footerTopY);
            ctx.lineTo(width - pad, footerTopY);
            ctx.stroke();

            let fy = footerTopY + 46;
            if (exportElements.link) {
                const shortLink = shareUrl.replace(/^https?:\/\//, "");
                const drawLink = shortLink.length > 48 ? shortLink.slice(0, 47) + "…" : shortLink;

                ctx.font = "600 15px 'JetBrains Mono', monospace";
                ctx.fillStyle = fgMuted;
                ctx.fillText("TAUTAN PESAN", pad, fy);

                ctx.font = "700 " + (isTall ? 25 : 22) + "px 'JetBrains Mono', monospace";
                ctx.fillStyle = fgPrimary;
                ctx.fillText(drawLink, pad, fy + 34);
                fy += 74;
            }

            if (exportElements.date) {
                ctx.font = "500 17px 'JetBrains Mono', monospace";
                ctx.fillStyle = fgMuted;
                ctx.fillText(msg.created_at_display || "00.00 Hz", pad, fy + 6);

                const rightTag = "00.00 HZ · " + currentRatio.toUpperCase();
                const rtW = ctx.measureText(rightTag).width;
                ctx.fillText(rightTag, width - pad - rtW, fy + 6);
            }
        }

        const dataUrl = off.toDataURL("image/png");
        const blob = await new Promise(function (resolve) {
            off.toBlob(resolve, "image/png");
        });

        lastDataUrl = dataUrl;
        lastBlob = blob;

        if (lastObjectUrl) URL.revokeObjectURL(lastObjectUrl);
        lastObjectUrl = blob ? URL.createObjectURL(blob) : dataUrl;

        if (previewImg) previewImg.src = lastObjectUrl;
        if (downloadLink) {
            downloadLink.href = lastObjectUrl;
            downloadLink.download =
                "0000hz-" + (msg.public_id || "pesan") + "-" + currentRatio.replace(":", "x") + ".png";
        }
        return { blob: blob, dataUrl: dataUrl };
    }

    function setShareStatus(text) {
        if (shareStatus) shareStatus.textContent = text;
    }

    async function shareImageFile(platformHint) {
        if (!lastBlob) {
            await renderMessagePng();
        }
        const fileName = "0000hz-" + (msg.public_id || "pesan") + ".png";
        const baseText =
            (msg.recipient_name ? "Untuk " + msg.recipient_name + " — " : "") +
            "Pesan di 00.00 Hz";

        // Utamakan Web Share API dengan lampiran file PNG asli (sekali klik langsung kirim gambar + 1 link!)
        if (lastBlob && navigator.share && navigator.canShare) {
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
        }

        // Fallback khusus platform bila browser tidak mendukung berbagi file PNG langsung
        if (platformHint === "whatsapp") {
            const waUrl = "https://wa.me/?text=" + encodeURIComponent(baseText + "\n" + shareUrl);
            window.open(waUrl, "_blank", "noopener,noreferrer");
            setShareStatus("Dibuka di WhatsApp. Unduh PNG bila ingin melampirkan gambar.");
            return true;
        }
        if (platformHint === "x") {
            const xUrl =
                "https://twitter.com/intent/tweet?text=" +
                encodeURIComponent(baseText) +
                "&url=" +
                encodeURIComponent(shareUrl);
            window.open(xUrl, "_blank", "noopener,noreferrer");
            setShareStatus("Dibuka di X. Unduh PNG untuk melampirkan gambar.");
            return true;
        }
        if (platformHint === "instagram" || platformHint === "tiktok") {
            if (downloadLink) downloadLink.click();
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(shareUrl).catch(function () {});
            }
            setShareStatus(
                "Gambar PNG diunduh & tautan disalin. Unggah langsung ke " +
                    (platformHint === "instagram" ? "Instagram" : "TikTok") +
                    "."
            );
            return true;
        }

        if (downloadLink) downloadLink.click();
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(shareUrl).catch(function () {});
        }
        setShareStatus("Gambar PNG diunduh dan tautan pesan disalin.");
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

    document.querySelectorAll(".ratio-chip[data-ratio]").forEach(function (chip) {
        chip.addEventListener("click", function () {
            currentRatio = chip.getAttribute("data-ratio") || "auto";
            document.querySelectorAll(".ratio-chip").forEach(function (c) {
                c.classList.toggle("is-active", c === chip);
            });
            renderMessagePng().catch(function () {});
        });
    });

    document.querySelectorAll("[data-card-theme]").forEach(function (chip) {
        chip.addEventListener("click", function () {
            cardThemeMode = chip.getAttribute("data-card-theme") || "auto";
            document.querySelectorAll("[data-card-theme]").forEach(function (c) {
                c.classList.toggle("is-active", c === chip);
            });
            renderMessagePng().catch(function () {});
        });
    });

    document.querySelectorAll("[data-card-align]").forEach(function (chip) {
        chip.addEventListener("click", function () {
            cardAlign = chip.getAttribute("data-card-align") || "left";
            document.querySelectorAll("[data-card-align]").forEach(function (c) {
                c.classList.toggle("is-active", c === chip);
            });
            renderMessagePng().catch(function () {});
        });
    });

    document.querySelectorAll("[data-toggle-el]").forEach(function (chip) {
        chip.addEventListener("click", function () {
            const key = chip.getAttribute("data-toggle-el");
            if (!key || !(key in exportElements)) return;
            exportElements[key] = !exportElements[key];
            chip.classList.toggle("is-active", exportElements[key]);
            renderMessagePng().catch(function () {});
        });
    });

    // Render ulang gambar saat tema berubah jika panel export sedang terbuka
    document.addEventListener("zeroHzThemeChanged", function () {
        if (exportPanel && !exportPanel.classList.contains("is-hidden")) {
            renderMessagePng().catch(function () {});
        }
    });
})();
