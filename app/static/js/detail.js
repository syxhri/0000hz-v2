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
            const waveStyle = document.documentElement.getAttribute("data-wave-style") || "hair";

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

            // 7 helai gelombang lembut yang berjalin (tampilan khas halaman detail, responsif ke beat)
            const speed = playing ? 0.02 + energy * 0.042 + kick * 0.045 : 0.012;
            phase += speed;

            for (let s = 0; s < STRANDS; s++) {
                const norm = s / (STRANDS - 1) - 0.5; // -0.5 .. 0.5
                const hist = strandHistory[s];
                const pts = [];
                const strandFreq = 1.65 + s * 0.24;
                const strandPhase = s * 0.62;
                const dir = s % 2 === 0 ? 1 : -1;

                for (let i = 0; i < POINTS; i++) {
                    const t = i / (POINTS - 1);
                    const x = t * w;
                    // Amplop gaussian lembut di tengah (helai mengembang di tengah & meruncing halus ke tepi)
                    const env = Math.pow(Math.sin(t * Math.PI), 1.3);

                    const flow =
                        Math.sin(t * Math.PI * strandFreq + phase * dir + strandPhase) * 0.64 +
                        Math.sin(t * Math.PI * (strandFreq * 0.55) - phase * 0.65 + s * 0.9) * 0.36;

                    const baseSpread = norm * h * (playing ? 0.22 + kick * 0.32 + bass * 0.14 : 0.2) * env;
                    const waveAmp =
                        (playing ? 0.16 + bass * 0.38 + midFreq * 0.2 + kick * 0.34 : 0.18) *
                        h *
                        env;

                    let targetY = mid + baseSpread + flow * waveAmp;
                    if (waveStyle === "ripple") {
                        const dist = Math.abs(t - 0.5);
                        targetY =
                            mid +
                            baseSpread * 0.55 +
                            Math.sin(dist * 16 - phase * 2.4 + strandPhase) *
                                waveAmp *
                                (1 - dist * 0.65);
                    } else if (waveStyle === "ribbon") {
                        targetY =
                            mid +
                            norm * h * 0.14 * env +
                            Math.cos(t * Math.PI * 2.1 + phase * 1.1 + s * 0.35) * waveAmp;
                    } else if (waveStyle === "mist") {
                        targetY =
                            mid +
                            norm * h * 0.42 * env +
                            Math.sin(t * Math.PI * 1.2 + phase * 0.75 + strandPhase) *
                                waveAmp *
                                0.58;
                    }

                    const clamped = Math.max(h * 0.06, Math.min(h * 0.94, targetY));
                    const lerp = playing
                        ? Math.abs(clamped - mid) > Math.abs(hist[i] - mid)
                            ? 0.58 + kick * 0.28
                            : 0.2
                        : 0.09;
                    hist[i] += (clamped - hist[i]) * lerp;
                    pts.push({ x: x, y: hist[i] });
                }

                const centerWeight = 1 - Math.abs(norm) * 1.65;
                const alpha =
                    (0.11 + centerWeight * 0.42 + (playing ? beat * 0.22 : 0)) *
                    (light ? 0.85 : 1);
                const lw = s === 3 ? 1.55 + beat * 0.9 : 0.75 + centerWeight * 0.55;

                ctx.save();
                traceCurve(pts);
                ctx.lineCap = "round";
                ctx.lineJoin = "round";
                ctx.strokeStyle = "rgba(" + rgb + ", " + Math.min(0.92, alpha).toFixed(3) + ")";
                ctx.lineWidth = lw;
                if (s === 3 && !light && playing && beat > 0.18) {
                    ctx.shadowColor = "rgba(255, 255, 255, 0.35)";
                    ctx.shadowBlur = 10 + beat * 12;
                }
                ctx.stroke();
                ctx.restore();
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
        const width = 1080;
        const pad = 96;
        const innerW = width - pad * 2;

        // Pastikan font custom sudah dimuat bila browser mendukung
        if (document.fonts && document.fonts.ready) {
            try {
                await Promise.race([
                    document.fonts.ready,
                    new Promise(function (r) { window.setTimeout(r, 400); }),
                ]);
            } catch (_) {}
        }

        const probe = document.createElement("canvas").getContext("2d");
        probe.font = "italic 400 44px 'Lora', Georgia, serif";
        const contentLines = msg.is_locked
            ? ["Pesan ini masih terjadwal.", "Akan terbuka otomatis pada " + (msg.unlock_at_display || "")]
            : msg.content
            ? wrapText(probe, msg.content, innerW)
            : [];

        const lineHeight = 68;
        const msgBlockH = contentLines.length ? contentLines.length * lineHeight + 110 : 40;
        const songBlockH = !msg.is_locked && msg.has_song ? 210 : 0;
        const height = Math.max(1350, 560 + msgBlockH + songBlockH + 220);

        const off = document.createElement("canvas");
        off.width = width;
        off.height = height;
        const ctx = off.getContext("2d");

        // Palet Editorial Poster (Dark Obsidian vs Warm Paper)
        const bgTop = light ? "#f8f7f3" : "#0b0b0f";
        const bgBot = light ? "#ebeae4" : "#040406";
        const cardFillA = light ? "#ffffff" : "#121216";
        const cardFillB = light ? "#faf9f5" : "#09090c";
        const fgPrimary = light ? "#111114" : "#f7f7f9";
        const fgSecondary = light ? "#3d3d46" : "#d0d0d8";
        const fgMuted = light ? "#6c6c77" : "#8b8b96";
        const fgSubtle = light ? "#9494a0" : "#5c5c66";
        const borderOuter = light ? "rgba(17,17,20,0.14)" : "rgba(255,255,255,0.18)";
        const borderInner = light ? "rgba(17,17,20,0.06)" : "rgba(255,255,255,0.07)";
        const waveRgb = light ? "17, 17, 20" : "255, 255, 255";

        // Latar utama dengan gradien lembut + glow atmosfer
        const bgGrad = ctx.createLinearGradient(0, 0, width, height);
        bgGrad.addColorStop(0, bgTop);
        bgGrad.addColorStop(1, bgBot);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);

        const orb1 = ctx.createRadialGradient(width * 0.22, height * 0.14, 10, width * 0.22, height * 0.14, 480);
        orb1.addColorStop(0, light ? "rgba(17,17,20,0.06)" : "rgba(255,255,255,0.09)");
        orb1.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = orb1;
        ctx.fillRect(0, 0, width, height);

        const orb2 = ctx.createRadialGradient(width * 0.85, height * 0.78, 10, width * 0.85, height * 0.78, 520);
        orb2.addColorStop(0, light ? "rgba(17,17,20,0.05)" : "rgba(255,255,255,0.065)");
        orb2.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = orb2;
        ctx.fillRect(0, 0, width, height);

        // Kartu utama berbingkai ganda dengan shadow halus
        const cardX = 52;
        const cardY = 52;
        const cardW = width - 104;
        const cardH = height - 104;

        ctx.save();
        ctx.shadowColor = light ? "rgba(17,17,20,0.08)" : "rgba(0,0,0,0.65)";
        ctx.shadowBlur = 46;
        ctx.shadowOffsetY = 18;
        drawRoundRect(ctx, cardX, cardY, cardW, cardH, 36);
        const cardGrad = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH);
        cardGrad.addColorStop(0, cardFillA);
        cardGrad.addColorStop(1, cardFillB);
        ctx.fillStyle = cardGrad;
        ctx.fill();
        ctx.restore();

        drawRoundRect(ctx, cardX, cardY, cardW, cardH, 36);
        ctx.strokeStyle = borderOuter;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Bingkai dalam tipis editorial
        drawRoundRect(ctx, cardX + 14, cardY + 14, cardW - 28, cardH - 28, 26);
        ctx.strokeStyle = borderInner;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Artwork Silk Hair Wave dekoratif di area atas kartu
        ctx.save();
        drawRoundRect(ctx, cardX + 2, cardY + 2, cardW - 4, cardH - 4, 34);
        ctx.clip();
        for (let s = 0; s < 12; s++) {
            const norm = s / 11 - 0.5;
            ctx.beginPath();
            for (let x = cardX; x <= cardX + cardW; x += 14) {
                const t = (x - cardX) / cardW;
                const env = Math.pow(Math.sin(t * Math.PI), 1.15);
                const wy =
                    290 +
                    norm * 90 * env +
                    (Math.sin(t * Math.PI * (1.8 + s * 0.14) + s * 0.42) * 34 +
                        Math.cos(t * Math.PI * 1.1 - s * 0.35) * 18) *
                        env;
                if (x === cardX) ctx.moveTo(x, wy);
                else ctx.lineTo(x, wy);
            }
            const alpha = (0.045 + (1 - Math.abs(norm) * 1.7) * 0.12) * (light ? 0.9 : 1);
            ctx.strokeStyle = "rgba(" + waveRgb + ", " + alpha.toFixed(3) + ")";
            ctx.lineWidth = s === 6 ? 2 : 1.1;
            ctx.stroke();
        }
        ctx.restore();

        // Tanda registrasi sudut minimalis (+)
        ctx.strokeStyle = borderOuter;
        ctx.lineWidth = 1.5;
        [[cardX + 36, cardY + 36], [cardX + cardW - 36, cardY + 36]].forEach(function (pt) {
            ctx.beginPath();
            ctx.moveTo(pt[0] - 8, pt[1]);
            ctx.lineTo(pt[0] + 8, pt[1]);
            ctx.moveTo(pt[0], pt[1] - 8);
            ctx.lineTo(pt[0], pt[1] + 8);
            ctx.stroke();
        });

        let y = 148;

        // Header: LED On Air + 00.00 Hz + Pill Kategori
        ctx.beginPath();
        ctx.arc(pad + 8, y - 7, 7, 0, Math.PI * 2);
        ctx.fillStyle = fgPrimary;
        ctx.fill();

        ctx.font = "700 25px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgPrimary;
        ctx.fillText("00.00 HZ", pad + 28, y);

        const codeText = (msg.public_id || "").toUpperCase() + (msg.channel_code ? " · " + msg.channel_code : "");
        ctx.font = "500 20px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgMuted;
        const codeW = ctx.measureText(codeText).width;
        ctx.fillText(codeText, width - pad - codeW, y);

        // Baris kategori pill (jika ada)
        y += 58;
        if (msg.category_label) {
            const catText = msg.category_label.toUpperCase();
            ctx.font = "600 18px 'JetBrains Mono', monospace";
            const cw = ctx.measureText(catText).width + 38;
            drawRoundRect(ctx, pad, y - 28, cw, 40, 20);
            ctx.fillStyle = light ? "rgba(17,17,20,0.06)" : "rgba(255,255,255,0.09)";
            ctx.fill();
            ctx.strokeStyle = borderOuter;
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.fillStyle = fgPrimary;
            ctx.fillText(catText, pad + 19, y - 1);
            y += 42;
        }

        // Nama Penerima besar & bold
        y += 74;
        ctx.font = "600 19px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgSubtle;
        ctx.fillText("UNTUK", pad, y);

        y += 72;
        ctx.font = "700 66px 'Plus Jakarta Sans', sans-serif";
        ctx.fillStyle = fgPrimary;
        const recName = msg.recipient_name || "Tanpa Nama";
        const displayRec = recName.length > 26 ? recName.slice(0, 25) + "…" : recName;
        ctx.fillText(displayRec, pad, y);

        // Garis tipis bertekstur
        y += 46;
        ctx.strokeStyle = borderOuter;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pad, y);
        ctx.lineTo(pad + 120, y);
        ctx.stroke();
        ctx.strokeStyle = borderInner;
        ctx.beginPath();
        ctx.moveTo(pad + 128, y);
        ctx.lineTo(width - pad, y);
        ctx.stroke();

        // Tanda kutip dekoratif & isi pesan serif miring yang elegan
        if (contentLines.length) {
            y += 88;
            ctx.font = "italic 700 110px 'Lora', Georgia, serif";
            ctx.fillStyle = light ? "rgba(17,17,20,0.12)" : "rgba(255,255,255,0.14)";
            ctx.fillText("“", pad - 8, y + 18);

            y += 38;
            ctx.font = "italic 400 44px 'Lora', Georgia, serif";
            ctx.fillStyle = fgSecondary;
            contentLines.forEach(function (line) {
                ctx.fillText(line, pad, y);
                y += lineHeight;
            });
            y += 36;
        } else {
            y += 70;
        }

        // Kartu Lagu ala Now-Playing Card (shadow + artwork + progress bar + mini EQ)
        if (!msg.is_locked && msg.has_song) {
            const boxY = Math.max(y, height - 420);
            const boxH = 180;

            ctx.save();
            ctx.shadowColor = light ? "rgba(17,17,20,0.06)" : "rgba(0,0,0,0.5)";
            ctx.shadowBlur = 24;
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
            const artX = pad + 26;
            const artY = boxY + 26;
            const artSize = 128;

            ctx.save();
            ctx.shadowColor = "rgba(0,0,0,0.28)";
            ctx.shadowBlur = 18;
            ctx.shadowOffsetY = 6;
            drawRoundRect(ctx, artX, artY, artSize, artSize, 16);
            ctx.fillStyle = light ? "#d8d8de" : "#24242b";
            ctx.fill();
            ctx.restore();

            ctx.save();
            drawRoundRect(ctx, artX, artY, artSize, artSize, 16);
            ctx.clip();
            if (artImg) {
                ctx.drawImage(artImg, artX, artY, artSize, artSize);
            } else {
                // Disk vinyl minimalis
                const cx = artX + artSize / 2;
                const cy = artY + artSize / 2;
                ctx.fillStyle = light ? "#1f1f24" : "#0e0e12";
                ctx.fillRect(artX, artY, artSize, artSize);
                ctx.beginPath();
                ctx.arc(cx, cy, 42, 0, Math.PI * 2);
                ctx.strokeStyle = "rgba(255,255,255,0.22)";
                ctx.lineWidth = 2;
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(cx, cy, 14, 0, Math.PI * 2);
                ctx.fillStyle = "#f5f5f7";
                ctx.fill();
            }
            ctx.restore();

            const textX = artX + artSize + 30;
            const maxSongW = innerW - artSize - 130;

            ctx.font = "600 16px 'JetBrains Mono', monospace";
            ctx.fillStyle = fgSubtle;
            ctx.fillText("SOUNDTRACK", textX, boxY + 52);

            ctx.font = "700 32px 'Plus Jakarta Sans', sans-serif";
            ctx.fillStyle = fgPrimary;
            const songT = String(msg.song_title || "");
            ctx.fillText(songT.length > 28 ? songT.slice(0, 27) + "…" : songT, textX, boxY + 94);

            ctx.font = "400 24px 'Plus Jakarta Sans', sans-serif";
            ctx.fillStyle = fgMuted;
            const songA = String(msg.song_artist || "");
            ctx.fillText(songA.length > 34 ? songA.slice(0, 33) + "…" : songA, textX, boxY + 130);

            // Progress bar mini
            const barY = boxY + 150;
            drawRoundRect(ctx, textX, barY, Math.min(maxSongW, 380), 4, 2);
            ctx.fillStyle = borderInner;
            ctx.fill();
            drawRoundRect(ctx, textX, barY, Math.min(maxSongW, 380) * 0.42, 4, 2);
            ctx.fillStyle = fgPrimary;
            ctx.fill();

            // Ikon mini EQ di kanan kartu lagu
            const eqHeights = [14, 28, 20, 34, 16];
            eqHeights.forEach(function (eh, idx) {
                const ex = pad + innerW - 62 + idx * 9;
                drawRoundRect(ctx, ex, boxY + 96 - eh / 2, 4, eh, 2);
                ctx.fillStyle = fgPrimary;
                ctx.fill();
            });
        }

        // Footer Editorial: Barcode frekuensi + tanggal + pill link langsung
        const footLineY = height - 186;
        ctx.strokeStyle = borderInner;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pad, footLineY);
        ctx.lineTo(width - pad, footLineY);
        ctx.stroke();

        // Barcode dekoratif unik berbasis public_id
        const pid = String(msg.public_id || "0000hz");
        let bx = pad;
        for (let i = 0; i < 22; i++) {
            const code = pid.charCodeAt(i % pid.length);
            const bw = (code % 3) + 2;
            const bh = 18 + (code % 18);
            ctx.fillStyle = i % 3 === 0 ? fgPrimary : fgMuted;
            ctx.fillRect(bx, footLineY + 34 + (36 - bh) / 2, bw, bh);
            bx += bw + 4;
        }

        ctx.font = "500 18px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgMuted;
        ctx.fillText(msg.created_at_display || "00.00 Hz", pad, footLineY + 102);

        // Pill URL langsung ke pesan
        const shortLink = shareUrl.replace(/^https?:\/\//, "");
        ctx.font = "600 19px 'JetBrains Mono', monospace";
        const linkW = ctx.measureText(shortLink).width;
        const pillW = Math.min(innerW * 0.62, linkW + 40);
        const pillX = width - pad - pillW;
        const pillY = footLineY + 46;
        drawRoundRect(ctx, pillX, pillY, pillW, 52, 26);
        ctx.fillStyle = fgPrimary;
        ctx.fill();

        ctx.fillStyle = light ? "#ffffff" : "#0b0b0d";
        const drawLink = shortLink.length > 34 ? shortLink.slice(0, 33) + "…" : shortLink;
        const dlW = ctx.measureText(drawLink).width;
        ctx.fillText(drawLink, pillX + (pillW - dlW) / 2, pillY + 33);

        // Konversi ke blob PNG
        const dataUrl = off.toDataURL("image/png");
        const blob = await new Promise(function (resolve) {
            off.toBlob(resolve, "image/png");
        });

        lastDataUrl = dataUrl;
        lastBlob = blob;

        if (lastObjectUrl) {
            URL.revokeObjectURL(lastObjectUrl);
        }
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
        const caption =
            (msg.recipient_name ? "Untuk " + msg.recipient_name + " — " : "") +
            "Pesan di 00.00 Hz: " +
            shareUrl;

        // Coba Web Share API dengan lampiran file gambar PNG
        if (lastBlob && navigator.share && navigator.canShare) {
            try {
                const file = new File([lastBlob], fileName, { type: "image/png" });
                if (navigator.canShare({ files: [file] })) {
                    await navigator.share({
                        title: "00.00 Hz",
                        text: caption,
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

        // Fallback per platform
        const encodedText = encodeURIComponent(caption);
        const encodedUrl = encodeURIComponent(shareUrl);

        if (platformHint === "whatsapp") {
            window.open("https://wa.me/?text=" + encodedText, "_blank", "noopener,noreferrer");
            setShareStatus("Tautan dibuka di WhatsApp. Unduh PNG jika ingin melampirkan gambar.");
            return true;
        }
        if (platformHint === "x") {
            window.open(
                "https://twitter.com/intent/tweet?text=" +
                    encodeURIComponent(
                        (msg.recipient_name ? "Untuk " + msg.recipient_name + " — " : "") +
                            "Pesan di 00.00 Hz"
                    ) +
                    "&url=" +
                    encodedUrl,
                "_blank",
                "noopener,noreferrer"
            );
            setShareStatus("Tautan dibuka di X. Unduh PNG untuk melampirkan gambar.");
            return true;
        }
        if (platformHint === "instagram" || platformHint === "tiktok") {
            if (downloadLink) downloadLink.click();
            setShareStatus(
                "Gambar PNG diunduh. Unggah langsung ke " +
                    (platformHint === "instagram" ? "Instagram Story / Feed" : "TikTok") +
                    "."
            );
            return true;
        }

        // Fallback default: unduh gambar + salin tautan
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
