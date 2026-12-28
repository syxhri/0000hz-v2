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
        const light = isLightTheme();
        const fxMode = document.documentElement.getAttribute("data-fx-mode") || "aura";
        const waveStyle = document.documentElement.getAttribute("data-wave-style") || "silk";
        const width = 1080;
        const pad = 92;
        const innerW = width - pad * 2;
        const MAX_HEIGHT = 1520;
        const MIN_HEIGHT = 1040;

        if (document.fonts && document.fonts.ready) {
            try {
                await Promise.race([
                    document.fonts.ready,
                    new Promise(function (r) { window.setTimeout(r, 400); }),
                ]);
            } catch (_) {}
        }

        const rawContent = msg.is_locked
            ? "Pesan ini masih terjadwal.\nAkan terbuka otomatis pada " + (msg.unlock_at_display || "")
            : (msg.content || "");

        const songBlockH = !msg.is_locked && msg.has_song ? 196 : 0;
        const baseChromeH = 540 + songBlockH + 220;

        // Auto-sizing font & height: ukuran menyesuaikan panjang pesan, tapi mentok di MAX_HEIGHT lalu font mengecil!
        const probe = document.createElement("canvas").getContext("2d");
        let msgFontSize = rawContent.length > 260 ? 34 : rawContent.length > 150 ? 40 : 48;
        let lineHeight = Math.round(msgFontSize * 1.48);
        let contentLines = [];
        let height = MIN_HEIGHT;

        if (rawContent) {
            for (let attempt = 0; attempt < 10; attempt++) {
                probe.font = "italic 400 " + msgFontSize + "px 'Lora', Georgia, serif";
                contentLines = wrapText(probe, rawContent, innerW);
                const neededH = baseChromeH + contentLines.length * lineHeight + 90;
                if (neededH <= MAX_HEIGHT) {
                    height = Math.max(MIN_HEIGHT, neededH);
                    break;
                }
                if (msgFontSize <= 24) {
                    height = MAX_HEIGHT;
                    break;
                }
                msgFontSize -= 3;
                lineHeight = Math.round(msgFontSize * 1.42);
                height = MAX_HEIGHT;
            }
        } else {
            height = Math.max(MIN_HEIGHT, baseChromeH + 60);
        }

        const off = document.createElement("canvas");
        off.width = width;
        off.height = height;
        const ctx = off.getContext("2d");

        // Palet Editorial Poster (Dark Obsidian vs Crisp Light Paper)
        const bgTop = light ? "#f4f3ef" : "#0b0b0f";
        const bgBot = light ? "#e6e5df" : "#040406";
        const cardFillA = light ? "#ffffff" : "#121216";
        const cardFillB = light ? "#faf9f5" : "#09090c";
        const fgPrimary = light ? "#111114" : "#f7f7f9";
        const fgSecondary = light ? "#282830" : "#e2e2ea";
        const fgMuted = light ? "#585864" : "#9a9aa6";
        const borderOuter = light ? "rgba(17,17,20,0.18)" : "rgba(255,255,255,0.2)";
        const borderInner = light ? "rgba(17,17,20,0.08)" : "rgba(255,255,255,0.08)";
        const waveRgb = light ? "17, 17, 20" : "255, 255, 255";

        // Latar utama
        const bgGrad = ctx.createLinearGradient(0, 0, width, height);
        bgGrad.addColorStop(0, bgTop);
        bgGrad.addColorStop(1, bgBot);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);

        // Menyesuaikan efek website (Aura / Beat Border / Studio Glow / Off) ke dalam hasil render PNG
        if (fxMode === "aura" || fxMode === "studio") {
            const g1 = ctx.createRadialGradient(
                width * (fxMode === "studio" ? 0.5 : 0.2),
                height * (fxMode === "studio" ? 0.42 : 0.14),
                10,
                width * (fxMode === "studio" ? 0.5 : 0.2),
                height * (fxMode === "studio" ? 0.42 : 0.14),
                fxMode === "studio" ? 560 : 460
            );
            g1.addColorStop(0, "rgba(" + waveRgb + ", " + (fxMode === "studio" ? 0.14 : 0.09) + ")");
            g1.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = g1;
            ctx.fillRect(0, 0, width, height);
        }

        // Kartu utama minimalis tanpa outline kasar (hanya soft shadow elegan)
        const cardX = 56;
        const cardY = 56;
        const cardW = width - 112;
        const cardH = height - 112;

        ctx.save();
        ctx.shadowColor = light ? "rgba(17,17,20,0.09)" : "rgba(0,0,0,0.65)";
        ctx.shadowBlur = 54;
        ctx.shadowOffsetY = 20;
        drawRoundRect(ctx, cardX, cardY, cardW, cardH, 38);
        const cardGrad = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH);
        cardGrad.addColorStop(0, cardFillA);
        cardGrad.addColorStop(1, cardFillB);
        ctx.fillStyle = cardGrad;
        ctx.fill();
        ctx.restore();

        // Aksen halus khusus mode Beat (tanpa outline tegas mengganggu)
        if (fxMode === "beat") {
            drawRoundRect(ctx, cardX + 20, cardY + 20, cardW - 40, cardH - 40, 24);
            ctx.strokeStyle = light ? "rgba(17,17,20,0.08)" : "rgba(255,255,255,0.08)";
            ctx.lineWidth = 1.5;
            ctx.stroke();
        }

        // Artwork gelombang di dalam kartu mengikuti waveStyle pilihan pengguna (Silk / Ocean / Orb / Line)
        ctx.save();
        drawRoundRect(ctx, cardX + 2, cardY + 2, cardW - 4, cardH - 4, 34);
        ctx.clip();
        if (waveStyle === "pulse") {
            const cx = width * 0.5;
            const cy = 270;
            for (let r = 0; r < 5; r++) {
                ctx.beginPath();
                ctx.arc(cx, cy, 65 + r * 42, 0, Math.PI * 2);
                ctx.strokeStyle = "rgba(" + waveRgb + ", " + (0.14 - r * 0.022).toFixed(3) + ")";
                ctx.lineWidth = r === 0 ? 2.2 : 1.2;
                ctx.stroke();
            }
        } else if (waveStyle === "line") {
            ctx.beginPath();
            for (let x = cardX; x <= cardX + cardW; x += 12) {
                const t = (x - cardX) / cardW;
                const env = Math.pow(Math.sin(t * Math.PI), 1.15);
                const wy = 275 + Math.sin(t * Math.PI * 5.2) * 34 * env;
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
                        275 +
                        norm * (isOcean ? 70 : 92) * env +
                        Math.sin(t * Math.PI * (isOcean ? 2.4 + s * 0.4 : 1.8 + s * 0.14) + s * 0.45) *
                            34 *
                            env;
                    if (x === cardX) ctx.moveTo(x, wy);
                    else ctx.lineTo(x, wy);
                }
                const alpha = 0.05 + (1 - Math.abs(norm) * 1.7) * 0.13;
                ctx.strokeStyle = "rgba(" + waveRgb + ", " + alpha.toFixed(3) + ")";
                ctx.lineWidth = s === Math.floor(count / 2) ? 2.1 : 1.15;
                ctx.stroke();
                if (isOcean && s < 2) {
                    ctx.lineTo(cardX + cardW, 420);
                    ctx.lineTo(cardX, 420);
                    ctx.closePath();
                    ctx.fillStyle = "rgba(" + waveRgb + ", 0.035)";
                    ctx.fill();
                }
            }
        }
        ctx.restore();

        let y = 142;

        // Header LED + Brand + Kode
        ctx.beginPath();
        ctx.arc(pad + 8, y - 7, 7, 0, Math.PI * 2);
        ctx.fillStyle = fgPrimary;
        ctx.fill();

        ctx.font = "700 25px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgPrimary;
        ctx.fillText("00.00 HZ", pad + 28, y);

        const codeText = (msg.public_id || "").toUpperCase() + (msg.channel_code ? " · " + msg.channel_code : "");
        ctx.font = "600 20px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgMuted;
        const codeW = ctx.measureText(codeText).width;
        ctx.fillText(codeText, width - pad - codeW, y);

        y += 54;
        if (msg.category_label) {
            const catText = msg.category_label.toUpperCase();
            ctx.font = "600 18px 'JetBrains Mono', monospace";
            const cw = ctx.measureText(catText).width + 36;
            drawRoundRect(ctx, pad, y - 28, cw, 38, 19);
            ctx.fillStyle = light ? "rgba(17,17,20,0.07)" : "rgba(255,255,255,0.1)";
            ctx.fill();
            ctx.strokeStyle = borderOuter;
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.fillStyle = fgPrimary;
            ctx.fillText(catText, pad + 18, y - 2);
            y += 38;
        }

        // Nama Penerima dengan label UNTUK yang kontras tinggi!
        y += 64;
        ctx.font = "700 22px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgSecondary;
        ctx.fillText("UNTUK", pad, y);

        y += 68;
        ctx.font = "700 62px 'Plus Jakarta Sans', sans-serif";
        ctx.fillStyle = fgPrimary;
        const recName = msg.recipient_name || "Tanpa Nama";
        const displayRec = recName.length > 26 ? recName.slice(0, 25) + "…" : recName;
        ctx.fillText(displayRec, pad, y);

        // Garis tipis pemisah
        y += 40;
        ctx.strokeStyle = borderOuter;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pad, y);
        ctx.lineTo(pad + 130, y);
        ctx.stroke();
        ctx.strokeStyle = borderInner;
        ctx.beginPath();
        ctx.moveTo(pad + 138, y);
        ctx.lineTo(width - pad, y);
        ctx.stroke();

        // Isi pesan dengan auto-scaled font
        if (contentLines.length) {
            y += 72;
            ctx.font = "italic 700 92px 'Lora', Georgia, serif";
            ctx.fillStyle = light ? "rgba(17,17,20,0.14)" : "rgba(255,255,255,0.16)";
            ctx.fillText("“", pad - 6, y + 14);

            y += 34;
            ctx.font = "italic 400 " + msgFontSize + "px 'Lora', Georgia, serif";
            ctx.fillStyle = fgSecondary;
            contentLines.forEach(function (line) {
                ctx.fillText(line, pad, y);
                y += lineHeight;
            });
            y += 28;
        } else {
            y += 56;
        }

        // Kartu Lagu Now-Playing
        if (!msg.is_locked && msg.has_song) {
            const boxY = Math.max(y, height - 418);
            const boxH = 166;

            ctx.save();
            ctx.shadowColor = light ? "rgba(17,17,20,0.06)" : "rgba(0,0,0,0.5)";
            ctx.shadowBlur = 22;
            ctx.shadowOffsetY = 8;
            drawRoundRect(ctx, pad, boxY, innerW, boxH, 24);
            ctx.fillStyle = light ? "#f3f2ed" : "#18181d";
            ctx.fill();
            ctx.restore();

            drawRoundRect(ctx, pad, boxY, innerW, boxH, 24);
            ctx.strokeStyle = borderOuter;
            ctx.lineWidth = 1.5;
            ctx.stroke();

            const artImg = await loadArtworkImage(msg.song_artwork);
            const artX = pad + 24;
            const artY = boxY + 23;
            const artSize = 120;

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
                ctx.arc(cx, cy, 38, 0, Math.PI * 2);
                ctx.strokeStyle = "rgba(255,255,255,0.22)";
                ctx.lineWidth = 2;
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(cx, cy, 13, 0, Math.PI * 2);
                ctx.fillStyle = "#f5f5f7";
                ctx.fill();
            }
            ctx.restore();

            const textX = artX + artSize + 28;
            ctx.font = "600 15px 'JetBrains Mono', monospace";
            ctx.fillStyle = fgMuted;
            ctx.fillText("SOUNDTRACK", textX, boxY + 48);

            ctx.font = "700 30px 'Plus Jakarta Sans', sans-serif";
            ctx.fillStyle = fgPrimary;
            const songT = String(msg.song_title || "");
            ctx.fillText(songT.length > 28 ? songT.slice(0, 27) + "…" : songT, textX, boxY + 88);

            ctx.font = "400 23px 'Plus Jakarta Sans', sans-serif";
            ctx.fillStyle = fgMuted;
            const songA = String(msg.song_artist || "");
            ctx.fillText(songA.length > 34 ? songA.slice(0, 33) + "…" : songA, textX, boxY + 122);

            const eqHeights = [14, 28, 20, 34, 16];
            eqHeights.forEach(function (eh, idx) {
                const ex = pad + innerW - 58 + idx * 9;
                drawRoundRect(ctx, ex, boxY + 86 - eh / 2, 4, eh, 2);
                ctx.fillStyle = fgPrimary;
                ctx.fill();
            });
        }

        // Footer minimalis & estetik: link jelas terbaca tanpa kotak hitam/putih mencolok
        const footTop = height - 196;
        ctx.strokeStyle = borderInner;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pad, footTop);
        ctx.lineTo(width - pad, footTop);
        ctx.stroke();

        const shortLink = shareUrl.replace(/^https?:\/\//, "");
        const drawLink = shortLink.length > 50 ? shortLink.slice(0, 49) + "…" : shortLink;

        ctx.font = "500 15px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgMuted;
        ctx.fillText("TAUTAN PESAN", pad, footTop + 44);

        ctx.font = "600 22px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgPrimary;
        ctx.fillText(drawLink, pad, footTop + 78);

        ctx.font = "500 17px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgMuted;
        ctx.fillText(msg.created_at_display || "00.00 Hz", pad, footTop + 122);

        const rightTag = "00.00 HZ · " + waveStyle.toUpperCase();
        const rtW = ctx.measureText(rightTag).width;
        ctx.fillText(rightTag, width - pad - rtW, footTop + 122);

        const dataUrl = off.toDataURL("image/png");
        const blob = await new Promise(function (resolve) {
            off.toBlob(resolve, "image/png");
        });

        lastDataUrl = dataUrl;
        lastBlob = blob;

        if (lastObjectUrl) URL.revokeObjectURL(lastObjectUrl);
        lastObjectUrl = blob ? URL.createObjectURL(blob) : dataUrl;

        if (previewImg) previewImg.src = lastObjectUrl;
        if (downloadLink) downloadLink.href = lastObjectUrl;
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

        // Tombol platform spesifik langsung mengarah ke tujuan masing-masing (tidak dibajak native share!)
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
        if (platformHint === "instagram") {
            if (downloadLink) downloadLink.click();
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(shareUrl).catch(function () {});
            }
            setShareStatus(
                "Gambar PNG diunduh & tautan disalin. Buka Instagram untuk unggah ke Story atau Feed."
            );
            return true;
        }
        if (platformHint === "tiktok") {
            if (downloadLink) downloadLink.click();
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(shareUrl).catch(function () {});
            }
            setShareStatus(
                "Gambar PNG diunduh & tautan disalin. Buka TikTok untuk unggah gambar."
            );
            return true;
        }

        // Hanya tombol "Bagikan Gambar" (native) yang memakai Web Share API dengan file PNG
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

    // Render ulang gambar saat tema berubah jika panel export sedang terbuka
    document.addEventListener("zeroHzThemeChanged", function () {
        if (exportPanel && !exportPanel.classList.contains("is-hidden")) {
            renderMessagePng().catch(function () {});
        }
    });
})();
