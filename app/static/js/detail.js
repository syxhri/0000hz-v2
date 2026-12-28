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

            // 7 helai gelombang lembut yang berjalin (tampilan khas halaman detail)
            const speed = playing ? 0.022 + energy * 0.035 + beat * 0.024 : 0.012;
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
                    const env = Math.pow(Math.sin(t * Math.PI), 1.35);

                    const flow =
                        Math.sin(t * Math.PI * strandFreq + phase * dir + strandPhase) * 0.64 +
                        Math.sin(t * Math.PI * (strandFreq * 0.55) - phase * 0.65 + s * 0.9) * 0.36;

                    const baseSpread = norm * h * (playing ? 0.28 + beat * 0.22 : 0.2) * env;
                    const waveAmp =
                        (playing ? 0.26 + bass * 0.34 + midFreq * 0.18 + beat * 0.28 : 0.18) *
                        h *
                        env;

                    let targetY = mid + baseSpread + flow * waveAmp;
                    if (waveStyle === "ripple") {
                        const dist = Math.abs(t - 0.5);
                        targetY =
                            mid +
                            baseSpread * 0.6 +
                            Math.sin(dist * 16 - phase * 2.4 + strandPhase) *
                                waveAmp *
                                (1 - dist * 0.7);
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

                    const clamped = Math.max(h * 0.08, Math.min(h * 0.92, targetY));
                    hist[i] += (clamped - hist[i]) * (playing ? 0.18 : 0.09);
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
        const pad = 84;
        const innerW = width - pad * 2;

        // Ukur tinggi pesan terlebih dahulu
        const probe = document.createElement("canvas").getContext("2d");
        probe.font = "400 40px 'Lora', Georgia, serif";
        const contentLines = msg.is_locked
            ? ["Pesan ini masih terjadwal dan akan terbuka otomatis pada:", msg.unlock_at_display || ""]
            : msg.content
            ? wrapText(probe, msg.content, innerW)
            : [];

        const lineHeight = 60;
        const msgBlockH = contentLines.length ? contentLines.length * lineHeight + 56 : 0;
        const songBlockH = !msg.is_locked && msg.has_song ? 176 : 0;
        const height = Math.max(1080, 520 + msgBlockH + songBlockH + 220);

        const off = document.createElement("canvas");
        off.width = width;
        off.height = height;
        const ctx = off.getContext("2d");

        // Warna tema mengikuti dark/light
        const bgMain = light ? "#f6f6f4" : "#070708";
        const bgCard = light ? "#ffffff" : "#0e0e10";
        const fgPrimary = light ? "#111113" : "#f5f5f5";
        const fgMuted = light ? "#5e5e66" : "#a2a2aa";
        const fgDim = light ? "#8d8d96" : "#6b6b73";
        const stroke = light ? "rgba(17,17,19,0.12)" : "rgba(255,255,255,0.14)";
        const strokeSoft = light ? "rgba(17,17,19,0.06)" : "rgba(255,255,255,0.07)";

        // Latar utama
        ctx.fillStyle = bgMain;
        ctx.fillRect(0, 0, width, height);

        // Gelombang dekoratif halus di latar belakang PNG
        ctx.save();
        for (let s = 0; s < 5; s++) {
            ctx.beginPath();
            for (let x = 0; x <= width; x += 18) {
                const t = x / width;
                const y =
                    height * 0.2 +
                    s * 14 +
                    Math.sin(t * Math.PI * 2.4 + s * 0.7) * (24 + s * 6) * Math.sin(t * Math.PI);
                if (x === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.strokeStyle = light
                ? "rgba(17, 17, 19, " + (0.04 + s * 0.012).toFixed(3) + ")"
                : "rgba(255, 255, 255, " + (0.04 + s * 0.014).toFixed(3) + ")";
            ctx.lineWidth = 1.5;
            ctx.stroke();
        }
        ctx.restore();

        // Kartu utama
        const cardX = 48;
        const cardY = 48;
        const cardW = width - 96;
        const cardH = height - 96;
        drawRoundRect(ctx, cardX, cardY, cardW, cardH, 32);
        ctx.fillStyle = bgCard;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2;
        ctx.stroke();

        let y = 132;

        // Brand & Kode Pesan
        ctx.font = "700 24px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgPrimary;
        ctx.fillText("00.00 HZ", pad, y);

        const metaRight =
            (msg.public_id || "").toUpperCase() +
            (msg.channel_code ? "  ·  " + msg.channel_code : "") +
            (msg.category_label ? "  ·  " + msg.category_label.toUpperCase() : "");
        ctx.font = "500 20px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgMuted;
        const mrWidth = ctx.measureText(metaRight).width;
        ctx.fillText(metaRight, width - pad - mrWidth, y);

        y += 38;
        ctx.strokeStyle = strokeSoft;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pad, y);
        ctx.lineTo(width - pad, y);
        ctx.stroke();

        // Penerima
        y += 74;
        ctx.font = "500 20px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgDim;
        ctx.fillText("UNTUK", pad, y);

        y += 66;
        ctx.font = "700 58px 'Plus Jakarta Sans', sans-serif";
        ctx.fillStyle = fgPrimary;
        const recName = msg.recipient_name || "Tanpa Nama";
        ctx.fillText(recName.slice(0, 32), pad, y);

        // Gelombang tipis pemisah di bawah nama
        y += 42;
        ctx.beginPath();
        for (let x = pad; x <= width - pad; x += 12) {
            const t = (x - pad) / innerW;
            const wy = y + Math.sin(t * Math.PI * 5) * 6 * Math.sin(t * Math.PI);
            if (x === pad) ctx.moveTo(x, wy);
            else ctx.lineTo(x, wy);
        }
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // Isi Pesan
        if (contentLines.length) {
            y += 78;
            ctx.font = "400 40px 'Lora', Georgia, serif";
            ctx.fillStyle = fgPrimary;
            contentLines.forEach(function (line) {
                ctx.fillText(line, pad, y);
                y += lineHeight;
            });
            y += 28;
        } else {
            y += 60;
        }

        // Blok Lagu (jika ada dan sudah terbuka)
        if (!msg.is_locked && msg.has_song) {
            const boxY = Math.max(y, height - 390);
            const boxH = 148;
            drawRoundRect(ctx, pad, boxY, innerW, boxH, 20);
            ctx.fillStyle = light ? "#f2f2f0" : "#141417";
            ctx.fill();
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 1.5;
            ctx.stroke();

            const artImg = await loadArtworkImage(msg.song_artwork);
            const artX = pad + 24;
            const artY = boxY + 24;
            const artSize = 100;
            ctx.save();
            drawRoundRect(ctx, artX, artY, artSize, artSize, 14);
            ctx.clip();
            if (artImg) {
                ctx.drawImage(artImg, artX, artY, artSize, artSize);
            } else {
                ctx.fillStyle = light ? "#d8d8de" : "#222228";
                ctx.fillRect(artX, artY, artSize, artSize);
                ctx.beginPath();
                ctx.arc(artX + artSize / 2, artY + artSize / 2, 18, 0, Math.PI * 2);
                ctx.fillStyle = fgPrimary;
                ctx.fill();
            }
            ctx.restore();

            ctx.font = "700 30px 'Plus Jakarta Sans', sans-serif";
            ctx.fillStyle = fgPrimary;
            ctx.fillText(String(msg.song_title || "").slice(0, 34), artX + artSize + 28, boxY + 68);

            ctx.font = "400 24px 'Plus Jakarta Sans', sans-serif";
            ctx.fillStyle = fgMuted;
            ctx.fillText(String(msg.song_artist || "").slice(0, 38), artX + artSize + 28, boxY + 108);
        }

        // Footer dengan tanggal & link langsung ke pesan
        const footY = height - 118;
        ctx.strokeStyle = strokeSoft;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pad, footY - 44);
        ctx.lineTo(width - pad, footY - 44);
        ctx.stroke();

        ctx.font = "400 20px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgDim;
        ctx.fillText(msg.created_at_display || "00.00 Hz", pad, footY);

        const shortLink = shareUrl.replace(/^https?:\/\//, "");
        ctx.font = "500 21px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgPrimary;
        const linkW = ctx.measureText(shortLink).width;
        ctx.fillText(shortLink, width - pad - linkW, footY);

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
