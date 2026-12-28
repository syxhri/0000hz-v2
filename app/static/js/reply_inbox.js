/**
 * 00.00 Hz — Skrip Inbox Balasan Rahasia (/p/<public_id>/balasan/<reply_token>):
 * 1. Salin tautan rahasia & tautan publik
 * 2. Export daftar balasan menjadi gambar PNG estetik bergaya 00.00 Hz
 */
(function () {
    "use strict";

    function bindCopy(btnId, inputId) {
        const btn = document.getElementById(btnId);
        const inp = document.getElementById(inputId);
        if (!btn || !inp) return;
        const orig = btn.textContent;
        btn.addEventListener("click", function () {
            const val = inp.value;
            const done = function () {
                btn.textContent = "Tersalin";
                window.setTimeout(function () { btn.textContent = orig; }, 1800);
            };
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(val).then(done).catch(done);
            } else {
                inp.select();
                done();
            }
        });
    }

    bindCopy("copy-secret-inbox-btn", "secret-inbox-url");
    bindCopy("copy-public-share-btn", "public-share-url");

    // Auto-simpan tautan inbox rahasia ke localStorage agar bisa dibuka lagi jika link hilang
    try {
        const msgPayload = document.getElementById("inbox-message-payload");
        const secretInp = document.getElementById("secret-inbox-url");
        if (msgPayload && secretInp && secretInp.value) {
            const m = JSON.parse(msgPayload.textContent);
            const KEY = "hz_saved_inboxes";
            const raw = localStorage.getItem(KEY);
            const existing = raw ? JSON.parse(raw) : [];
            const list = Array.isArray(existing) ? existing : [];
            const filtered = list.filter(function (x) { return x && x.publicId !== m.public_id; });
            filtered.unshift({
                publicId: m.public_id,
                recipientName: m.recipient_name || "Tanpa Nama",
                inboxUrl: secretInp.value,
                savedAt: m.created_at_display || "",
            });
            localStorage.setItem(KEY, JSON.stringify(filtered.slice(0, 30)));
        }
    } catch (_) {}

    const exportBtn = document.getElementById("export-replies-png-btn");
    const exportPanel = document.getElementById("replies-export-panel");
    const closeBtn = document.getElementById("close-replies-export-btn");
    const previewImg = document.getElementById("replies-export-img");
    const downloadLink = document.getElementById("replies-export-download");
    if (!exportBtn) return;

    let msg = null;
    let replies = [];
    let shareUrl = window.location.origin;
    try {
        msg = JSON.parse(document.getElementById("inbox-message-payload").textContent);
        replies = JSON.parse(document.getElementById("inbox-replies-payload").textContent);
        shareUrl = JSON.parse(document.getElementById("inbox-share-url-payload").textContent);
    } catch (_) {
        return;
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

    function wrapText(ctx, text, maxW) {
        const paras = String(text || "").split(/\r?\n/);
        const lines = [];
        paras.forEach(function (para) {
            const words = para.split(/\s+/).filter(Boolean);
            if (!words.length) {
                lines.push("");
                return;
            }
            let cur = words[0];
            for (let i = 1; i < words.length; i++) {
                const test = cur + " " + words[i];
                if (ctx.measureText(test).width > maxW) {
                    lines.push(cur);
                    cur = words[i];
                } else {
                    cur = test;
                }
            }
            lines.push(cur);
        });
        return lines;
    }

    async function renderRepliesPng() {
        const light = document.documentElement.getAttribute("data-theme") === "light";
        const width = 1080;
        const pad = 76;
        const cardX = 48;
        const cardW = width - 96;
        const innerW = cardW - 96;
        const boxPadX = 36;
        const maxShown = Math.min(replies.length, 10);

        const probe = document.createElement("canvas").getContext("2d");
        probe.font = "400 28px 'Lora', Georgia, serif";

        const measured = [];
        let totalRepliesH = 0;
        for (let i = 0; i < maxShown; i++) {
            const r = replies[i];
            const lines = wrapText(probe, r.content, innerW - boxPadX * 2).slice(0, 6);
            const bh = 66 + lines.length * 40 + 26;
            measured.push({ r: r, lines: lines, bh: bh });
            totalRepliesH += bh + 22;
        }

        const headerH = 270;
        const footerH = 150;
        const height = Math.max(1120, headerH + totalRepliesH + footerH + 100);

        const off = document.createElement("canvas");
        off.width = width;
        off.height = height;
        const ctx = off.getContext("2d");

        const bgTop = light ? "#f3f2ee" : "#0b0b0f";
        const bgBot = light ? "#e3e2dc" : "#040406";
        const cardA = light ? "#ffffff" : "#121216";
        const cardB = light ? "#f9f8f4" : "#09090c";
        const fg = light ? "#111114" : "#f7f7f9";
        const fgRgb = light ? "17, 17, 20" : "247, 247, 249";
        const fgMuted = "rgba(" + fgRgb + ", 0.6)";

        const bgGrad = ctx.createLinearGradient(0, 0, width, height);
        bgGrad.addColorStop(0, bgTop);
        bgGrad.addColorStop(1, bgBot);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);

        ctx.save();
        ctx.shadowColor = light ? "rgba(17,17,20,0.1)" : "rgba(0,0,0,0.7)";
        ctx.shadowBlur = 48;
        ctx.shadowOffsetY = 18;
        drawRoundRect(ctx, cardX, 48, cardW, height - 96, 36);
        const cg = ctx.createLinearGradient(cardX, 48, cardX, height - 48);
        cg.addColorStop(0, cardA);
        cg.addColorStop(1, cardB);
        ctx.fillStyle = cg;
        ctx.fill();
        ctx.restore();

        // Silk wave subtle accent at top
        ctx.save();
        drawRoundRect(ctx, cardX, 48, cardW, height - 96, 36);
        ctx.clip();
        for (let s = 0; s < 8; s++) {
            const norm = s / 7 - 0.5;
            ctx.beginPath();
            for (let x = cardX; x <= cardX + cardW; x += 14) {
                const t = (x - cardX) / cardW;
                const env = Math.pow(Math.sin(t * Math.PI), 1.2);
                const wy = 190 + norm * 56 * env + Math.sin(t * Math.PI * 2.1 + s * 0.4) * 20 * env;
                if (x === cardX) ctx.moveTo(x, wy);
                else ctx.lineTo(x, wy);
            }
            ctx.strokeStyle = "rgba(" + fgRgb + ", " + (0.04 + (1 - Math.abs(norm) * 1.5) * 0.08).toFixed(3) + ")";
            ctx.lineWidth = s === 4 ? 1.8 : 1;
            ctx.stroke();
        }
        ctx.restore();

        // Header
        ctx.font = "700 24px 'JetBrains Mono', monospace";
        ctx.fillStyle = fg;
        ctx.fillText("00.00 HZ · BALASAN", pad + 20, 126);

        const codeTxt = (msg.public_id || "").toUpperCase();
        ctx.font = "600 19px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgMuted;
        ctx.fillText(codeTxt, width - pad - 20 - ctx.measureText(codeTxt).width, 126);

        ctx.font = "700 50px 'Plus Jakarta Sans', sans-serif";
        ctx.fillStyle = fg;
        ctx.fillText("Untuk " + (msg.recipient_name || "Tanpa Nama").slice(0, 22), pad + 20, 204);

        ctx.font = "600 18px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgMuted;
        ctx.fillText(replies.length + " BALASAN ANONIM", pad + 20, 246);

        // Cards list of replies
        let y = headerH + 24;
        measured.forEach(function (entry, idx) {
            drawRoundRect(ctx, cardX + 48, y, innerW, entry.bh, 22);
            ctx.fillStyle = "rgba(" + fgRgb + ", 0.055)";
            ctx.fill();

            ctx.font = "600 16px 'JetBrains Mono', monospace";
            ctx.fillStyle = fgMuted;
            ctx.fillText("BALASAN #" + (replies.length - idx), cardX + 48 + boxPadX, y + 36);

            const dt = entry.r.created_at_display || "";
            ctx.fillText(dt, cardX + 48 + innerW - boxPadX - ctx.measureText(dt).width, y + 36);

            ctx.font = "400 28px 'Lora', Georgia, serif";
            ctx.fillStyle = fg;
            let ly = y + 82;
            entry.lines.forEach(function (line) {
                ctx.fillText(line, cardX + 48 + boxPadX, ly);
                ly += 40;
            });
            y += entry.bh + 22;
        });

        // Footer
        const footY = height - 110;
        const shortLink = shareUrl.replace(/^https?:\/\//, "");
        ctx.font = "600 15px 'JetBrains Mono', monospace";
        ctx.fillStyle = fgMuted;
        ctx.fillText("TAUTAN FREKUENSI", pad + 20, footY);
        ctx.font = "700 22px 'JetBrains Mono', monospace";
        ctx.fillStyle = fg;
        ctx.fillText(shortLink, pad + 20, footY + 34);

        const url = off.toDataURL("image/png");
        if (previewImg) previewImg.src = url;
        if (downloadLink) downloadLink.href = url;
    }

    exportBtn.addEventListener("click", async function () {
        await renderRepliesPng();
        if (exportPanel) {
            exportPanel.classList.remove("is-hidden");
            exportPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
    });

    if (closeBtn && exportPanel) {
        closeBtn.addEventListener("click", function () {
            exportPanel.classList.add("is-hidden");
        });
    }
})();
