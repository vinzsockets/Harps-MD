const { createCanvas, loadImage } = require('canvas')
const path = require('path')
const fs = require('fs')

/**
 * 10 template Welcome/Bye. Tiap nomor punya background DAN layout sendiri
 * (posisi foto profil, bentuk bingkai, motif, font, warna) — jadi tidak ada
 * dua gambar yang tampil sama.
 *
 *  typeimg | file template   | gaya
 *  --------+-----------------+-----------------------------------------------
 *     1    | welcome.png     | Neon Center    — foto bulat di atas, cincin neon cyan
 *     2    | welcome1.png    | Pixel Ticket   — kartu tiket stasiun, foto di-pixelate
 *     3    | welcome2.png    | Billboard      — judul raksasa, foto segi enam + papan nama
 *     4    | welcome3.png    | Polaroid       — foto polaroid miring + pita judul
 *     5    | welcome4.jpg    | HUD Sci-Fi     — foto dalam cincin orbit, teks monospace
 *     6    | welcome5.jpg    | Frosted Glass  — kartu kaca blur, foto menempel di tepi atas
 *     7    | welcome6.jpg    | Cinematic      — letterbox film, foto kecil di bar bawah
 *     8    | welcome7.jpg    | Diagonal Split — panel miring, foto belah ketupat
 *     9    | welcome8.jpg    | ID Card        — kartu pengenal + tali lanyard + barcode
 *    10    | welcome9.jpg    | Arch & Waves   — foto bentuk lengkung, huruf serif, ombak
 *
 * Versi BYE punya desain sendiri (bukan salinan Welcome): tiap nomor sama background-nya tapi
 * layout, bingkai foto, warna (nuansa senja) dan motifnya lain — lihat blok "10 gaya BYE" di bawah.
 *   Bye: 1 Red Alert, 2 Papan Keberangkatan, 3 Neon Sign, 4 Kartu Pos, 5 Signal Lost,
 *        6 Lower Third, 7 Bingkai Foto, 8 Panel Senja, 9 Boarding Pass, 10 Matahari Senja
 *
 * Template dicari di image/ lalu assets/image/ dengan ekstensi .png/.jpg/.jpeg/.webp
 * (jadi kalau mau ganti file jadi .jpg / .png, tinggal taruh — tidak perlu ubah kode).
 *
 * typeimg 0 = tanpa gambar (sudah difilter di Harps-Dispatcher.js sebelum sampai sini).
 */
const STYLE_COUNT = 10
const TEMPLATE_BASENAMES = {
    1: 'welcome', 2: 'welcome1', 3: 'welcome2', 4: 'welcome3', 5: 'welcome4',
    6: 'welcome5', 7: 'welcome6', 8: 'welcome7', 9: 'welcome8', 10: 'welcome9',
}
const TEMPLATE_EXTS = ['.png', '.jpg', '.jpeg', '.webp']
const TEMPLATE_DIRS = ['image', path.join('assets', 'image')]

const W = 1280
const H = 720
const TAU = Math.PI * 2
const SANS = 'Arial, "Helvetica Neue", "DejaVu Sans", sans-serif'
const SERIF = 'Georgia, "DejaVu Serif", "Times New Roman", serif'
const MONO = '"Courier New", "DejaVu Sans Mono", monospace'
const FALLBACK_AVATAR = 'https://telegra.ph/file/24fa902ead26340f3df2c.png'

// ───────────────────────────── helper gambar ─────────────────────────────

function rr(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2))
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.lineTo(x + w - r, y)
    ctx.quadraticCurveTo(x + w, y, x + w, y + r)
    ctx.lineTo(x + w, y + h - r)
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
    ctx.lineTo(x + r, y + h)
    ctx.quadraticCurveTo(x, y + h, x, y + h - r)
    ctx.lineTo(x, y + r)
    ctx.quadraticCurveTo(x, y, x + r, y)
    ctx.closePath()
}

function poly(ctx, pts) {
    ctx.beginPath()
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.closePath()
}

function hexPts(cx, cy, r, rot = -Math.PI / 2) {
    return Array.from({ length: 6 }, (_, i) => [cx + r * Math.cos(rot + (i * TAU) / 6), cy + r * Math.sin(rot + (i * TAU) / 6)])
}

function diamondPts(cx, cy, h) {
    return [[cx, cy - h], [cx + h, cy], [cx, cy + h], [cx - h, cy]]
}

function archPath(ctx, x, y, w, h) {
    ctx.beginPath()
    ctx.moveTo(x, y + h)
    ctx.lineTo(x, y + w / 2)
    ctx.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0)
    ctx.lineTo(x + w, y + h)
    ctx.closePath()
}

function cover(ctx, img, x, y, w, h) {
    const s = Math.max(w / img.width, h / img.height)
    const sw = w / s
    const sh = h / s
    ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h)
}

// Gambar `img` di dalam path yang sudah dibuat oleh pathFn(), area isi = kotak (x,y,w,h)
function clipped(ctx, img, pathFn, x, y, w, h) {
    ctx.save()
    pathFn()
    ctx.clip()
    cover(ctx, img, x, y, w, h)
    ctx.restore()
}

// Set font supaya muat di maxW (perkecil dulu, kalau masih panjang dipotong "…"). Return teks yang dipakai.
function fitText(ctx, text, maxW, size, style, family, min = 16) {
    text = String(text == null ? '' : text)
    let s = size
    while (s >= min) {
        ctx.font = `${style} ${s}px ${family}`
        if (ctx.measureText(text).width <= maxW) return text
        s -= 2
    }
    ctx.font = `${style} ${min}px ${family}`
    let t = text
    while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1)
    return t + '…'
}

function T(ctx, text, x, y, o = {}) {
    ctx.save()
    if (o.font) ctx.font = o.font
    ctx.textAlign = o.align || 'left'
    ctx.textBaseline = o.base || 'alphabetic'
    if (o.shadow !== false) {
        ctx.shadowColor = o.shadowColor || 'rgba(0,0,0,0.6)'
        ctx.shadowBlur = o.blur == null ? 8 : o.blur
        ctx.shadowOffsetX = o.sx || 0
        ctx.shadowOffsetY = o.sy == null ? 2 : o.sy
    }
    if (o.stroke) {
        ctx.lineJoin = 'round'
        ctx.lineWidth = o.strokeW || 8
        ctx.strokeStyle = o.stroke
        ctx.strokeText(text, x, y)
    }
    ctx.fillStyle = o.color || '#fff'
    ctx.fillText(text, x, y)
    ctx.restore()
}

// Kotak "pixel" dengan sudut terpotong
function notch(ctx, x, y, w, h, p) {
    ctx.fillRect(x + p, y, w - 2 * p, h)
    ctx.fillRect(x, y + p, w, h - 2 * p)
}
function pixelBox(ctx, x, y, w, h, p, fill, border) {
    ctx.fillStyle = border
    notch(ctx, x, y, w, h, p)
    ctx.fillStyle = fill
    notch(ctx, x + p, y + p, w - 2 * p, h - 2 * p, p)
}

function pill(ctx, text, cx, y, h, o = {}) {
    ctx.save()
    ctx.font = o.font || `bold 28px ${SANS}`
    const tw = ctx.measureText(text).width
    const w = tw + (o.pad || 70)
    rr(ctx, cx - w / 2, y, w, h, h / 2)
    if (o.fill) { ctx.fillStyle = o.fill; ctx.fill() }
    ctx.lineWidth = o.lw || 3
    ctx.strokeStyle = o.border || '#fff'
    ctx.stroke()
    ctx.fillStyle = o.color || '#fff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, cx, y + h / 2 + 1)
    ctx.restore()
    return w
}

function linearGradient(ctx, x0, y0, x1, y1, stops) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1)
    stops.forEach(([p, c]) => g.addColorStop(p, c))
    return g
}

// Blur murah: turunkan resolusi lalu bentangkan lagi (tidak butuh ctx.filter, jadi aman di node-canvas)
function frost(ctx, x, y, w, h, r) {
    const a = createCanvas(160, 90)
    const actx = a.getContext('2d')
    actx.drawImage(ctx.canvas || ctx._canvas || a, 0, 0, W, H, 0, 0, 160, 90)
    const b = createCanvas(40, 23)
    const bctx = b.getContext('2d')
    bctx.drawImage(a, 0, 0, 160, 90, 0, 0, 40, 23)
    ctx.save()
    rr(ctx, x, y, w, h, r)
    ctx.clip()
    ctx.drawImage(b, 0, 0, 40, 23, 0, 0, W, H)
    ctx.restore()
}

// ───────────────────────────── 10 gaya ─────────────────────────────
// o = { isAdd, bg, avatar, name, group, countText, title, sub, count }

// 1 — Neon Center (klasik, foto bulat di atas tengah)
function style1(ctx, o) {
    cover(ctx, o.bg, 0, 0, W, H)
    ctx.fillStyle = 'rgba(0,0,0,0.42)'
    ctx.fillRect(0, 0, W, H)
    const cx = W / 2, cy = 185, r = 105

    ctx.save()
    ctx.shadowColor = '#00FFFF'
    ctx.shadowBlur = 34
    ctx.beginPath(); ctx.arc(cx, cy, r + 8, 0, TAU)
    ctx.lineWidth = 8; ctx.strokeStyle = '#00FFFF'; ctx.stroke()
    ctx.restore()
    clipped(ctx, o.avatar, () => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU) }, cx - r, cy - r, r * 2, r * 2)
    ctx.beginPath(); ctx.arc(cx, cy, r + 28, 0, TAU)
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(0,255,255,0.45)'; ctx.stroke()

    T(ctx, o.title, cx, 385, { font: `bold 68px ${SANS}`, color: '#00FFFF', align: 'center', blur: 14, shadowColor: 'rgba(0,255,255,0.45)' })
    ctx.beginPath(); ctx.moveTo(cx - 250, 410); ctx.lineTo(cx + 250, 410)
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.stroke()

    const nm = fitText(ctx, o.name, 900, 46, 'bold', SANS)
    T(ctx, nm, cx, 466, { color: '#FFFFFF', align: 'center' })
    T(ctx, o.sub, cx, 505, { font: `italic 28px ${SANS}`, color: '#B0BEC5', align: 'center' })
    const gp = fitText(ctx, o.group.toUpperCase(), 900, 26, 'normal', SANS)
    T(ctx, gp, cx, 546, { color: '#B0BEC5', align: 'center' })
    pill(ctx, o.countText, cx, 572, 54, { font: `bold 30px ${SANS}`, color: '#00FFFF', border: '#00FFFF' })
}

// 2 — Pixel Ticket (tiket stasiun, foto di-pixelate, font monospace)
function style2(ctx, o) {
    cover(ctx, o.bg, 0, 0, W, H)
    ctx.fillStyle = 'rgba(40,10,60,0.18)'
    ctx.fillRect(0, 0, W, H)
    const x = 48, y = 120, w = 650, h = 400, p = 8

    ctx.fillStyle = 'rgba(0,0,0,0.35)'; notch(ctx, x + 10, y + 10, w, h, p)
    pixelBox(ctx, x, y, w, h, p, 'rgba(35,15,70,0.86)', '#ff8ee0')
    // pita atas
    ctx.fillStyle = '#ff8ee0'; ctx.fillRect(x + p, y + p, w - 2 * p, 52)
    T(ctx, o.isAdd ? '>> PENUMPANG BARU' : '>> PENUMPANG TURUN', x + 28, y + 46, { font: `bold 28px ${MONO}`, color: '#2a0f4a', shadow: false })
    T(ctx, 'JALUR 01', x + w - 28, y + 46, { font: `bold 22px ${MONO}`, color: '#2a0f4a', align: 'right', shadow: false })

    // foto di-pixelate
    const ax = x + 36, ay = y + 100, as = 200
    pixelBox(ctx, ax - 10, ay - 10, as + 20, as + 20, 6, '#1b0b36', '#7df9ff')
    const small = createCanvas(40, 40)
    small.getContext('2d').drawImage(o.avatar, 0, 0, o.avatar.width, o.avatar.height, 0, 0, 40, 40)
    ctx.save()
    ctx.imageSmoothingEnabled = false
    if ('patternQuality' in ctx) ctx.patternQuality = 'nearest'
    ctx.drawImage(small, 0, 0, 40, 40, ax, ay, as, as)
    ctx.restore()

    const tx = ax + as + 40
    const mw = x + w - 30 - tx
    const tt = fitText(ctx, o.title, mw, 34, 'bold', MONO)
    T(ctx, tt, tx, y + 135, { color: '#ffffff', shadow: false })
    const nm = fitText(ctx, o.name, mw, 44, 'bold', MONO)
    T(ctx, nm, tx, y + 195, { color: '#ffe66d', shadow: false })
    T(ctx, o.sub, tx, y + 237, { font: `22px ${MONO}`, color: '#ffd1f4', shadow: false })
    const gp = fitText(ctx, o.group.toUpperCase(), mw, 22, 'bold', MONO)
    T(ctx, gp, tx, y + 285, { color: '#7df9ff', shadow: false })

    // sobekan tiket
    ctx.save(); ctx.setLineDash([10, 8]); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,142,224,0.8)'
    ctx.beginPath(); ctx.moveTo(x + 24, y + 335); ctx.lineTo(x + w - 24, y + 335); ctx.stroke(); ctx.restore()
    T(ctx, 'NO. TIKET', x + 36, y + 372, { font: `20px ${MONO}`, color: '#ffd1f4', shadow: false })
    T(ctx, o.countText.toUpperCase(), x + w - 36, y + 374, { font: `bold 30px ${MONO}`, color: '#7df9ff', align: 'right', shadow: false })
}

// 3 — Billboard (judul raksasa di langit kota, foto segi enam + papan nama)
function style3(ctx, o) {
    cover(ctx, o.bg, 0, 0, W, H)
    ctx.fillStyle = linearGradient(ctx, 0, 0, 0, 330, [[0, 'rgba(8,8,40,0.75)'], [1, 'rgba(8,8,40,0)']])
    ctx.fillRect(0, 0, W, 330)
    ctx.fillStyle = linearGradient(ctx, 0, 330, 0, 640, [[0, 'rgba(8,8,40,0)'], [1, 'rgba(8,8,40,0.35)']])
    ctx.fillRect(0, 330, W, 310)

    const ts = fitText(ctx, o.title, 1100, 92, 'bold', SANS)
    T(ctx, ts, W / 2 + 6, 156, { color: '#e4572e', align: 'center', shadow: false })
    T(ctx, ts, W / 2, 150, { color: '#ffd23f', align: 'center', stroke: '#14142b', strokeW: 12, shadow: false })
    T(ctx, ts, W / 2, 150, { color: '#ffd23f', align: 'center', shadow: false })

    const px = 345, py = 372, pw = 835, ph = 190
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; notch(ctx, px + 8, py + 8, pw, ph, 6)
    pixelBox(ctx, px, py, pw, ph, 6, '#14193a', '#ffd23f')
    // tab jumlah member
    ctx.fillStyle = '#ffd23f'; notch(ctx, px + pw - 270, py - 40, 240, 40, 6)
    T(ctx, o.countText, px + pw - 150, py - 10, { font: `bold 26px ${SANS}`, color: '#14193a', align: 'center', shadow: false })

    // foto segi enam
    const hx = 195, hy = 468, hr = 122
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 8
    poly(ctx, hexPts(hx, hy, hr + 12)); ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.restore()
    clipped(ctx, o.avatar, () => poly(ctx, hexPts(hx, hy, hr)), hx - hr, hy - hr, hr * 2, hr * 2)
    poly(ctx, hexPts(hx, hy, hr)); ctx.lineWidth = 5; ctx.strokeStyle = '#14193a'; ctx.stroke()

    const tx = px + 55
    const nm = fitText(ctx, o.name, pw - 110, 56, 'bold', SANS)
    T(ctx, nm, tx, py + 78, { color: '#ffffff', shadow: false })
    T(ctx, o.sub, tx, py + 122, { font: `italic bold 30px ${SANS}`, color: '#ffd23f', shadow: false })
    const gp = fitText(ctx, o.group.toUpperCase(), pw - 110, 24, 'bold', SANS)
    T(ctx, gp, tx, py + 164, { color: '#9ad1ff', shadow: false })
}

// 4 — Polaroid (foto polaroid miring di kanan + pita judul + balon nama)
function style4(ctx, o) {
    cover(ctx, o.bg, 0, 0, W, H)
    ctx.fillStyle = 'rgba(30,10,60,0.22)'
    ctx.fillRect(0, 0, W, H)

    // pita judul
    const rx = 56, ry = 150, rw = 650, rh = 100
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6
    rr(ctx, rx, ry, rw, rh, 26); ctx.fillStyle = '#6b2fa3'; ctx.fill(); ctx.restore()
    rr(ctx, rx + 7, ry + 7, rw - 14, rh - 14, 20); ctx.lineWidth = 3; ctx.strokeStyle = '#fff6d6'; ctx.stroke()
    const tt = fitText(ctx, o.title, rw - 60, 56, 'bold', SANS)
    T(ctx, tt, rx + rw / 2, ry + 68, { color: '#fff6d6', align: 'center', shadow: false })

    // balon nama
    const bx = 76, by = 290, bw = 600, bh = 215
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6
    rr(ctx, bx, by, bw, bh, 38); ctx.fillStyle = '#fff6d6'; ctx.fill()
    poly(ctx, [[bx + 70, by + bh - 4], [bx + 40, by + bh + 38], [bx + 130, by + bh - 4]]); ctx.fill(); ctx.restore()
    const nm = fitText(ctx, o.name, bw - 80, 52, 'bold', SANS)
    T(ctx, nm, bx + 44, by + 82, { color: '#3b1a63', shadow: false })
    T(ctx, o.sub, bx + 44, by + 128, { font: `italic 30px ${SANS}`, color: '#8a4fbf', shadow: false })
    const gp = fitText(ctx, o.group.toUpperCase(), bw - 80, 24, 'bold', SANS)
    T(ctx, gp, bx + 44, by + 172, { color: '#6b2fa3', shadow: false })

    // polaroid
    ctx.save()
    ctx.translate(985, 340)
    ctx.rotate((-6 * Math.PI) / 180)
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 12
    ctx.fillStyle = '#fffdf7'; ctx.fillRect(-170, -215, 340, 430)
    ctx.shadowColor = 'transparent'
    clipped(ctx, o.avatar, () => { ctx.beginPath(); ctx.rect(-145, -190, 290, 290) }, -145, -190, 290, 290)
    ctx.lineWidth = 2; ctx.strokeStyle = '#d9d2c0'; ctx.strokeRect(-145, -190, 290, 290)
    ctx.fillStyle = 'rgba(255,214,102,0.85)'; ctx.fillRect(-65, -236, 130, 38)
    T(ctx, o.countText, 0, 168, { font: `italic bold 34px ${SANS}`, color: '#6b2fa3', align: 'center', shadow: false })
    ctx.restore()
}

// 5 — HUD Sci-Fi (foto dalam cincin orbit, teks monospace rata kiri, aksen merah)
function style5(ctx, o) {
    cover(ctx, o.bg, 0, 0, W, H)
    ctx.fillStyle = linearGradient(ctx, 0, 0, W, 0, [[0, 'rgba(0,0,0,0.85)'], [0.55, 'rgba(0,0,0,0.6)'], [1, 'rgba(0,0,0,0.15)']])
    ctx.fillRect(0, 0, W, H)

    const cx = 250, cy = 360
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.arc(cx, cy, 175, 0, TAU); ctx.fill()
    // tick ring
    for (let i = 0; i < 120; i++) {
        const a = (i * TAU) / 120, long = i % 5 === 0
        ctx.beginPath()
        ctx.moveTo(cx + Math.cos(a) * 150, cy + Math.sin(a) * 150)
        ctx.lineTo(cx + Math.cos(a) * (long ? 166 : 158), cy + Math.sin(a) * (long ? 166 : 158))
        ctx.lineWidth = long ? 3 : 1.5; ctx.strokeStyle = long ? '#ffffff' : 'rgba(255,255,255,0.5)'; ctx.stroke()
    }
    // arc terang
    ctx.lineCap = 'round'; ctx.lineWidth = 7; ctx.strokeStyle = '#ff3b3b'
    ;[[20, 95], [160, 210], [270, 330]].forEach(([a, b]) => {
        ctx.beginPath(); ctx.arc(cx, cy, 186, (a * Math.PI) / 180, (b * Math.PI) / 180); ctx.stroke()
    })
    ctx.lineCap = 'butt'
    ctx.save(); ctx.setLineDash([3, 9]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.7)'
    ctx.beginPath(); ctx.arc(cx, cy, 138, 0, TAU); ctx.stroke(); ctx.restore()
    clipped(ctx, o.avatar, () => { ctx.beginPath(); ctx.arc(cx, cy, 120, 0, TAU) }, cx - 120, cy - 120, 240, 240)
    ctx.beginPath(); ctx.arc(cx, cy, 120, 0, TAU); ctx.lineWidth = 3; ctx.strokeStyle = '#ffffff'; ctx.stroke()

    const tx = 520
    T(ctx, o.isAdd ? '// MEMBER JOIN' : '// MEMBER LEAVE', tx, 250, { font: `bold 22px ${MONO}`, color: '#ff3b3b', shadow: false })
    const tt = fitText(ctx, o.title, 700, 66, 'bold', SANS)
    T(ctx, tt, tx, 322, { color: '#ffffff', shadow: false })
    ctx.fillStyle = '#ff3b3b'; ctx.fillRect(tx, 342, 90, 6)
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(tx + 96, 344, 420, 2)
    const nm = fitText(ctx, o.name, 700, 44, 'bold', SANS)
    T(ctx, nm, tx, 408, { color: '#ffffff', shadow: false })
    const gp = fitText(ctx, 'GRUP :: ' + o.group.toUpperCase(), 700, 22, 'normal', MONO)
    T(ctx, gp, tx, 452, { color: '#cfd8dc', shadow: false })
    T(ctx, o.sub.toUpperCase(), tx, 488, { font: `20px ${MONO}`, color: '#8d99a0', shadow: false })

    // kotak nomor
    const bx = tx, by = 520, bh = 58
    ctx.font = `bold 30px ${MONO}`
    const label = o.isAdd ? 'NO. ' + o.count : 'KELUAR'
    const bw = ctx.measureText(label).width + 56
    ctx.fillStyle = '#ff3b3b'; ctx.fillRect(bx, by, 16, bh)
    ctx.lineWidth = 2; ctx.strokeStyle = '#ffffff'; ctx.strokeRect(bx, by, bw + 16, bh)
    T(ctx, label, bx + 16 + bw / 2, by + 39, { font: `bold 30px ${MONO}`, color: '#ffffff', align: 'center', shadow: false })

    // sudut bingkai
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 3
    const L = 46, m = 28
    ;[[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]].forEach(([px, py, dx, dy]) => {
        ctx.beginPath(); ctx.moveTo(px, py + dy * L); ctx.lineTo(px, py); ctx.lineTo(px + dx * L, py); ctx.stroke()
    })
}

// 6 — Frosted Glass (kartu kaca blur, foto menempel di tepi atas kartu)
function style6(ctx, o) {
    cover(ctx, o.bg, 0, 0, W, H)
    const x = 220, y = 300, w = 840, h = 340
    frost(ctx, x, y, w, h, 34)
    rr(ctx, x, y, w, h, 34)
    ctx.fillStyle = linearGradient(ctx, 0, y, 0, y + h, [[0, 'rgba(255,255,255,0.22)'], [1, 'rgba(10,20,10,0.34)']]); ctx.fill()
    ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.stroke()

    const cx = W / 2, cy = y, r = 102
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 10
    ctx.beginPath(); ctx.arc(cx, cy, r + 9, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.restore()
    clipped(ctx, o.avatar, () => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU) }, cx - r, cy - r, r * 2, r * 2)

    const tt = fitText(ctx, o.title, w - 80, 50, 'bold', SANS)
    T(ctx, tt, cx, y + 172, { color: '#ffffff', align: 'center', blur: 10 })
    const nm = fitText(ctx, o.name, w - 100, 40, 'bold', SANS)
    T(ctx, nm, cx, y + 222, { color: '#ffe9c4', align: 'center' })
    const gp = fitText(ctx, `${o.sub}  •  ${o.group.toUpperCase()}`, w - 100, 24, 'normal', SANS)
    T(ctx, gp, cx, y + 263, { color: '#f3f3f3', align: 'center' })
    pill(ctx, o.countText, cx, y + 282, 40, { font: `bold 22px ${SANS}`, pad: 56, border: 'rgba(255,255,255,0.85)', lw: 2 })
}

// 7 — Cinematic (letterbox film: bar hitam atas & bawah, foto kecil di bar bawah)
function style7(ctx, o) {
    cover(ctx, o.bg, 0, 0, W, H)
    ctx.fillStyle = linearGradient(ctx, 0, 380, 0, 560, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.35)']])
    ctx.fillRect(0, 380, W, 180)
    const topH = 64, botY = 556
    ctx.fillStyle = '#050505'
    ctx.fillRect(0, 0, W, topH); ctx.fillRect(0, botY, W, H - botY)
    ctx.fillStyle = '#e9c46a'; ctx.fillRect(0, topH, W, 2); ctx.fillRect(0, botY - 2, W, 2)

    const gp = fitText(ctx, o.group.toUpperCase(), 760, 20, 'normal', MONO)
    T(ctx, gp, 40, 40, { color: '#e9c46a', shadow: false })
    T(ctx, o.countText.toUpperCase(), W - 40, 40, { font: `20px ${MONO}`, color: '#e9c46a', align: 'right', shadow: false })

    const cx = 132, cy = 638, r = 64
    ctx.beginPath(); ctx.arc(cx, cy, r + 7, 0, TAU); ctx.lineWidth = 4; ctx.strokeStyle = '#e9c46a'; ctx.stroke()
    clipped(ctx, o.avatar, () => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU) }, cx - r, cy - r, r * 2, r * 2)

    const tx = 232
    const tt = fitText(ctx, o.title, 620, 46, 'bold', SERIF)
    T(ctx, tt, tx, 628, { color: '#f4f1de', shadow: false })
    const nm = fitText(ctx, o.name, 620, 30, 'normal', SANS)
    T(ctx, nm, tx, 676, { color: '#cfcfcf', shadow: false })
    T(ctx, `“${o.sub}”`, W - 50, 650, { font: `italic 34px ${SERIF}`, color: '#e9c46a', align: 'right', shadow: false })
}

// 8 — Diagonal Split (panel miring di kiri, judul 2 baris, foto belah ketupat di kanan)
function style8(ctx, o) {
    cover(ctx, o.bg, 0, 0, W, H)
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = linearGradient(ctx, 0, 0, 760, 0, [[0, 'rgba(6,26,16,0.92)'], [1, 'rgba(6,26,16,0.72)']])
    poly(ctx, [[0, 0], [760, 0], [560, H], [0, H]]); ctx.fill()
    ctx.beginPath(); ctx.moveTo(760, 0); ctx.lineTo(560, H); ctx.lineWidth = 7; ctx.strokeStyle = '#8aff80'; ctx.stroke()

    const words = o.title.split(' ')
    const l1 = words[0] || o.title
    const l2 = words.slice(1).join(' ')
    const gp = fitText(ctx, o.group.toUpperCase(), 560, 24, 'bold', SANS)
    T(ctx, gp, 70, 150, { color: '#8aff80', shadow: false })
    T(ctx, l1, 70, 250, { font: `bold 88px ${SANS}`, color: '#ffffff', shadow: false })
    T(ctx, l2, 70, 336, { font: `bold 88px ${SANS}`, color: '#8aff80', shadow: false })
    ctx.fillStyle = '#ffffff'; ctx.fillRect(70, 366, 120, 5)
    const nm = fitText(ctx, o.name, 480, 44, 'bold', SANS)
    T(ctx, nm, 70, 436, { color: '#ffffff', shadow: false })
    T(ctx, o.sub, 70, 480, { font: `italic 26px ${SANS}`, color: '#c9e8c4', shadow: false })
    ctx.save(); rr(ctx, 70, 520, 230, 52, 10); ctx.fillStyle = '#8aff80'; ctx.fill(); ctx.restore()
    T(ctx, o.countText, 185, 556, { font: `bold 28px ${SANS}`, color: '#06200f', align: 'center', shadow: false })

    // foto belah ketupat
    const dx = 985, dy = 345, dh = 178
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 10
    poly(ctx, diamondPts(dx + 16, dy + 16, dh)); ctx.lineWidth = 6; ctx.strokeStyle = '#8aff80'; ctx.stroke(); ctx.restore()
    clipped(ctx, o.avatar, () => poly(ctx, diamondPts(dx, dy, dh)), dx - dh, dy - dh, dh * 2, dh * 2)
    ctx.lineJoin = 'miter'
    poly(ctx, diamondPts(dx, dy, dh)); ctx.lineWidth = 9; ctx.strokeStyle = '#ffffff'; ctx.stroke()
}

// 9 — ID Card (kartu pengenal vertikal di kanan + tali lanyard + barcode)
function style9(ctx, o) {
    cover(ctx, o.bg, 0, 0, W, H)
    ctx.fillStyle = linearGradient(ctx, 0, 0, 840, 0, [[0, 'rgba(0,0,0,0.62)'], [1, 'rgba(0,0,0,0)']]); ctx.fillRect(0, 0, 840, H)
    ctx.fillStyle = linearGradient(ctx, 0, 440, 0, H, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.6)']]); ctx.fillRect(0, 440, 860, 280)

    const gp = fitText(ctx, o.group, 720, 52, 'bold', SANS)
    T(ctx, gp, 70, 138, { color: '#ffffff' })
    ctx.fillStyle = '#ffd9b0'; ctx.fillRect(70, 160, 150, 5)
    T(ctx, o.title, 70, 596, { font: `bold 60px ${SANS}`, color: '#ffffff' })
    T(ctx, o.sub, 70, 642, { font: `italic 32px ${SANS}`, color: '#ffd9b0' })

    // lanyard
    const kx = 1035
    ctx.fillStyle = '#0f766e'
    poly(ctx, [[960, -10], [1006, -10], [1052, 112], [1018, 112]]); ctx.fill()
    poly(ctx, [[1110, -10], [1064, -10], [1018, 112], [1052, 112]]); ctx.fillStyle = '#0b5a54'; ctx.fill()
    // kartu
    const cx0 = 870, cy0 = 108, cw = 330, ch = 560
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 12
    rr(ctx, cx0, cy0, cw, ch, 26); ctx.fillStyle = '#fbfbf8'; ctx.fill(); ctx.restore()
    ctx.save(); rr(ctx, cx0, cy0, cw, ch, 26); ctx.clip()
    ctx.fillStyle = '#0f766e'; ctx.fillRect(cx0, cy0, cw, 74); ctx.restore()
    rr(ctx, kx - 38, cy0 + 12, 76, 13, 6.5); ctx.fillStyle = '#063d39'; ctx.fill()
    T(ctx, o.isAdd ? 'WELCOME PASS' : 'FAREWELL PASS', kx, cy0 + 60, { font: `bold 24px ${SANS}`, color: '#ffffff', align: 'center', shadow: false })

    const ax = kx, ay = cy0 + 188, ar = 92
    ctx.beginPath(); ctx.arc(ax, ay, ar + 8, 0, TAU); ctx.fillStyle = '#0f766e'; ctx.fill()
    clipped(ctx, o.avatar, () => { ctx.beginPath(); ctx.arc(ax, ay, ar, 0, TAU) }, ax - ar, ay - ar, ar * 2, ar * 2)
    const nm = fitText(ctx, o.name, cw - 50, 36, 'bold', SANS)
    T(ctx, nm, kx, cy0 + 335, { color: '#12343b', align: 'center', shadow: false })
    const g2 = fitText(ctx, o.group.toUpperCase(), cw - 50, 18, 'normal', SANS)
    T(ctx, g2, kx, cy0 + 366, { color: '#5b7a80', align: 'center', shadow: false })
    ctx.fillStyle = '#d8e4e2'; ctx.fillRect(cx0 + 30, cy0 + 388, cw - 60, 2)
    T(ctx, o.countText, kx, cy0 + 434, { font: `bold 30px ${SANS}`, color: '#0f766e', align: 'center', shadow: false })

    // barcode (pola tergantung nomor member, bukan acak murni)
    let seed = (Number(o.count) || 7) * 9301 + 49297
    let bx = cx0 + 38
    ctx.fillStyle = '#12343b'
    while (bx < cx0 + cw - 40) {
        seed = (seed * 9301 + 49297) % 233280
        const bw = 2 + Math.floor((seed / 233280) * 5)
        ctx.fillRect(bx, cy0 + 466, bw, 62)
        bx += bw + 2 + (seed % 3)
    }
}

// 10 — Arch & Waves (foto bentuk lengkung, huruf serif elegan, garis ombak di bawah)
function style10(ctx, o) {
    cover(ctx, o.bg, 0, 0, W, H)
    ctx.fillStyle = 'rgba(40,18,6,0.34)'; ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = linearGradient(ctx, 380, 0, W, 0, [[0, 'rgba(30,12,0,0)'], [1, 'rgba(30,12,0,0.3)']]); ctx.fillRect(380, 0, W - 380, H)

    const ax = 130, ay = 130, aw = 260, ah = 380
    ctx.save(); ctx.translate(14, 14); archPath(ctx, ax, ay, aw, ah)
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(246,215,167,0.7)'; ctx.stroke(); ctx.restore()
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 10
    archPath(ctx, ax - 8, ay - 8, aw + 16, ah + 16); ctx.fillStyle = '#f6d7a7'; ctx.fill(); ctx.restore()
    clipped(ctx, o.avatar, () => archPath(ctx, ax, ay, aw, ah), ax, ay, aw, ah)

    const tx = 480
    T(ctx, '— ' + (o.isAdd ? 'WELCOME' : 'FAREWELL') + ' —', tx, 190, { font: `22px ${SANS}`, color: '#f6d7a7' })
    const tt = fitText(ctx, o.isAdd ? 'Selamat Datang' : 'Selamat Tinggal', 720, 68, 'italic bold', SERIF)
    T(ctx, tt, tx, 262, { color: '#ffffff', blur: 12 })
    ctx.fillStyle = '#f6d7a7'; ctx.fillRect(tx, 292, 150, 2)
    poly(ctx, diamondPts(tx + 168, 293, 7)); ctx.fill()
    ctx.fillRect(tx + 184, 292, 150, 2)
    const nm = fitText(ctx, o.name, 720, 50, 'bold', SERIF)
    T(ctx, nm, tx, 366, { color: '#fff1d6' })
    T(ctx, o.sub, tx, 412, { font: `italic 30px ${SERIF}`, color: '#ffe7c2' })
    const gp = fitText(ctx, o.group.toUpperCase(), 720, 22, 'normal', SANS)
    T(ctx, gp, tx, 462, { color: '#ffffff' })
    leftPill(ctx, o.countText, tx, 490, 48, { font: `bold 24px ${SANS}`, color: '#fff1d6', border: '#f6d7a7', pad: 60 })
}

function waves(ctx) {
    for (let k = 0; k < 3; k++) {
        ctx.beginPath()
        for (let x = 0; x <= W; x += 8) {
            const y = 650 + k * 22 + Math.sin(x / 70 + k * 1.3) * 9
            x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)
        }
        ctx.lineWidth = 3; ctx.strokeStyle = `rgba(255,255,255,${0.6 - k * 0.15})`; ctx.stroke()
    }
}

// ───────────────────────────── 10 gaya BYE (desain sendiri, beda dari Welcome) ─────────────────────────────
// Bye = nuansa senja/hangat, layout & bingkai foto dibuat lain dari pasangan Welcome-nya.

function bgFlip(ctx, img, flip) {
    ctx.save()
    if (flip) { ctx.translate(W, 0); ctx.scale(-1, 1) }
    cover(ctx, img, 0, 0, W, H)
    ctx.restore()
}

function leftPill(ctx, text, x, y, h, o) {
    ctx.save()
    ctx.font = o.font
    const w = ctx.measureText(text).width + (o.pad || 70)
    ctx.restore()
    return pill(ctx, text, x + w / 2, y, h, o)
}

function pixelAvatar(ctx, img, x, y, s, n = 36) {
    const small = createCanvas(n, n)
    small.getContext('2d').drawImage(img, 0, 0, img.width, img.height, 0, 0, n, n)
    ctx.save()
    ctx.imageSmoothingEnabled = false
    if ('patternQuality' in ctx) ctx.patternQuality = 'nearest'
    ctx.drawImage(small, 0, 0, n, n, x, y, s, s)
    ctx.restore()
}

// B1 — Red Alert: foto kotak besar di kiri dengan bingkai kuning bergeser, teks oranye rata kiri
function bye1(ctx, o) {
    bgFlip(ctx, o.bg, true)
    ctx.fillStyle = 'rgba(25,0,0,0.55)'; ctx.fillRect(0, 0, W, H)
    const ax = 85, ay = 120, as = 310
    ctx.fillStyle = '#ffc400'; rr(ctx, ax + 18, ay + 18, as, as, 30); ctx.fill()
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 8
    rr(ctx, ax, ay, as, as, 30); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore()
    clipped(ctx, o.avatar, () => rr(ctx, ax, ay, as, as, 30), ax, ay, as, as)
    rr(ctx, ax, ay, as, as, 30); ctx.lineWidth = 7; ctx.strokeStyle = '#ffffff'; ctx.stroke()

    const tx = 500
    T(ctx, '[ MEMBER KELUAR ]', tx, 185, { font: `bold 24px ${MONO}`, color: '#ffc400', shadow: false })
    const tt = fitText(ctx, o.title, 720, 76, 'bold', SANS)
    T(ctx, tt, tx, 268, { color: '#ff7a45', blur: 18, shadowColor: 'rgba(255,90,20,0.55)' })
    ctx.fillStyle = linearGradient(ctx, tx, 0, tx + 520, 0, [[0, '#ffc400'], [1, 'rgba(255,196,0,0)']]); ctx.fillRect(tx, 296, 520, 6)
    const nm = fitText(ctx, o.name, 720, 48, 'bold', SANS)
    T(ctx, nm, tx, 372, { color: '#ffffff' })
    T(ctx, 'Sampai jumpa lagi', tx, 416, { font: `italic 28px ${SANS}`, color: '#ffd9c2' })
    const gp = fitText(ctx, o.group.toUpperCase(), 720, 24, 'normal', SANS)
    T(ctx, gp, tx, 462, { color: '#e0b8a8' })
    leftPill(ctx, o.countText, tx, 492, 54, { font: `bold 28px ${SANS}`, color: '#ffc400', border: '#ff7a45', pad: 70 })
}

// B2 — Papan Keberangkatan: papan LED amber di atas, foto pixel di kiri-bawah dengan label
function bye2(ctx, o) {
    cover(ctx, o.bg, 0, 0, W, H)
    ctx.fillStyle = 'rgba(70,25,60,0.28)'; ctx.fillRect(0, 0, W, H)
    const bx = 60, by = 36, bw = 1160, bh = 124
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; notch(ctx, bx + 10, by + 10, bw, bh, 8)
    pixelBox(ctx, bx, by, bw, bh, 8, '#0b0b12', '#ffb000')
    const tt = fitText(ctx, o.title, 700, 54, 'bold', MONO)
    T(ctx, tt, bx + 36, by + 62, { color: '#ffb000', shadow: false })
    T(ctx, '>> KERETA BERANGKAT', bx + 36, by + 102, { font: `bold 22px ${MONO}`, color: '#ff8e3c', shadow: false })
    T(ctx, 'STATUS: KELUAR', bx + bw - 36, by + 62, { font: `bold 30px ${MONO}`, color: '#ffffff', align: 'right', shadow: false })
    T(ctx, 'JALUR 01  •  PERON 02', bx + bw - 36, by + 102, { font: `22px ${MONO}`, color: '#ff8e3c', align: 'right', shadow: false })

    const ax = 70, ay = 330, as = 220
    pixelBox(ctx, ax - 10, ay - 10, as + 20, as + 20, 6, '#1b0b36', '#ffb000')
    pixelAvatar(ctx, o.avatar, ax, ay, as, 36)
    const px = 330, py = 380, pw = 540, ph = 170
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; notch(ctx, px + 8, py + 8, pw, ph, 8)
    pixelBox(ctx, px, py, pw, ph, 8, 'rgba(20,8,40,0.9)', '#ff8ee0')
    const nm = fitText(ctx, o.name, pw - 60, 38, 'bold', MONO)
    T(ctx, nm, px + 30, py + 58, { color: '#ffe66d', shadow: false })
    T(ctx, o.sub, px + 30, py + 100, { font: `24px ${MONO}`, color: '#ffd1f4', shadow: false })
    const gp = fitText(ctx, o.group.toUpperCase(), pw - 60, 20, 'bold', MONO)
    T(ctx, gp, px + 30, py + 142, { color: '#7df9ff', shadow: false })
}

// B3 — Neon Sign: judul bercahaya di kiri atas, panel gelap, foto bulat besar di kanan dengan manik-manik
function bye3(ctx, o) {
    bgFlip(ctx, o.bg, true)
    ctx.fillStyle = linearGradient(ctx, 0, 0, 0, H, [[0, 'rgba(25,5,45,0.55)'], [1, 'rgba(10,5,30,0.55)']]); ctx.fillRect(0, 0, W, H)
    const tt = fitText(ctx, o.title, 800, 78, 'bold', SANS)
    T(ctx, tt, 70, 150, { color: '#ffd1ef', blur: 34, shadowColor: '#ff2fb3', shadow: true })
    T(ctx, tt, 70, 150, { color: '#ffffff', blur: 8, shadowColor: '#ff2fb3' })

    const px = 60, py = 230, pw = 700, ph = 340
    ctx.save(); ctx.shadowColor = '#ff2fb3'; ctx.shadowBlur = 22
    rr(ctx, px, py, pw, ph, 28); ctx.fillStyle = 'rgba(12,10,40,0.82)'; ctx.fill()
    ctx.lineWidth = 3; ctx.strokeStyle = '#ff2fb3'; ctx.stroke(); ctx.restore()
    const nm = fitText(ctx, o.name, pw - 80, 54, 'bold', SANS)
    T(ctx, nm, px + 40, py + 95, { color: '#ffffff', shadow: false })
    T(ctx, o.sub, px + 40, py + 144, { font: `italic 30px ${SANS}`, color: '#ff9ad9', shadow: false })
    ctx.fillStyle = 'rgba(255,47,179,0.6)'; ctx.fillRect(px + 40, py + 170, 200, 3)
    const gp = fitText(ctx, o.group.toUpperCase(), pw - 80, 24, 'bold', SANS)
    T(ctx, gp, px + 40, py + 216, { color: '#9ad1ff', shadow: false })
    leftPill(ctx, o.countText, px + 40, py + 252, 52, { font: `bold 26px ${SANS}`, color: '#ffd23f', border: '#ffd23f', pad: 64 })

    const cx = 1030, cy = 390, r = 138
    ctx.save(); ctx.shadowColor = '#ff2fb3'; ctx.shadowBlur = 30
    ctx.beginPath(); ctx.arc(cx, cy, r + 10, 0, TAU); ctx.lineWidth = 8; ctx.strokeStyle = '#ff2fb3'; ctx.stroke(); ctx.restore()
    clipped(ctx, o.avatar, () => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU) }, cx - r, cy - r, r * 2, r * 2)
    for (let i = 0; i < 28; i++) {
        const a = (i * TAU) / 28
        ctx.beginPath(); ctx.arc(cx + Math.cos(a) * (r + 40), cy + Math.sin(a) * (r + 40), i % 2 ? 4 : 6, 0, TAU)
        ctx.fillStyle = i % 2 ? '#ffd23f' : '#ff9ad9'; ctx.fill()
    }
}

// B4 — Kartu Pos: kartu pos miring dengan prangko (foto bergerigi) dan stempel pos
function bye4(ctx, o) {
    cover(ctx, o.bg, 0, 0, W, H)
    ctx.fillStyle = 'rgba(45,15,70,0.35)'; ctx.fillRect(0, 0, W, H)
    ctx.save()
    ctx.translate(W / 2, 335); ctx.rotate((2 * Math.PI) / 180)
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 28; ctx.shadowOffsetY = 14
    rr(ctx, -390, -225, 780, 450, 16); ctx.fillStyle = '#fff3d6'; ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.save(); rr(ctx, -390, -225, 780, 450, 16); ctx.clip()
    ctx.lineWidth = 20
    ctx.setLineDash([34, 34]); ctx.strokeStyle = '#d94f4f'; rr(ctx, -390, -225, 780, 450, 16); ctx.stroke()
    ctx.lineDashOffset = 34; ctx.strokeStyle = '#3c6fd9'; rr(ctx, -390, -225, 780, 450, 16); ctx.stroke()
    ctx.restore(); ctx.setLineDash([])
    ctx.fillStyle = '#fff3d6'; rr(ctx, -372, -207, 744, 414, 10); ctx.fill()

    // prangko
    const sx = 150, sy = -190, sw = 200, sh = 240
    ctx.fillStyle = '#ffffff'; ctx.fillRect(sx - 10, sy - 10, sw + 20, sh + 20)
    ctx.fillStyle = '#fff3d6'
    for (let i = 0; i <= 10; i++) {
        const px = sx - 10 + (i * (sw + 20)) / 10, py = sy - 10 + (i * (sh + 20)) / 10
        ctx.beginPath(); ctx.arc(px, sy - 10, 6, 0, TAU); ctx.fill()
        ctx.beginPath(); ctx.arc(px, sy + sh + 10, 6, 0, TAU); ctx.fill()
        ctx.beginPath(); ctx.arc(sx - 10, py, 6, 0, TAU); ctx.fill()
        ctx.beginPath(); ctx.arc(sx + sw + 10, py, 6, 0, TAU); ctx.fill()
    }
    clipped(ctx, o.avatar, () => { ctx.beginPath(); ctx.rect(sx, sy, sw, sh) }, sx, sy, sw, sh)

    // stempel pos
    const mx = 120, my = 75
    ctx.save(); ctx.globalAlpha = 0.7
    ctx.beginPath(); ctx.arc(mx, my, 56, 0, TAU); ctx.lineWidth = 4; ctx.strokeStyle = '#6b2fa3'; ctx.stroke()
    ctx.beginPath(); ctx.arc(mx, my, 46, 0, TAU); ctx.lineWidth = 2; ctx.stroke()
    T(ctx, 'KELUAR', mx, my + 8, { font: `bold 22px ${SANS}`, color: '#6b2fa3', align: 'center', shadow: false })
    ctx.beginPath(); ctx.moveTo(mx - 150, my - 20); ctx.bezierCurveTo(mx - 110, my - 40, mx - 70, my, mx - 56, my - 6)
    ctx.moveTo(mx - 150, my + 6); ctx.bezierCurveTo(mx - 110, my - 14, mx - 70, my + 26, mx - 56, my + 20)
    ctx.lineWidth = 3; ctx.stroke(); ctx.restore()

    // tulisan
    T(ctx, 'Sampai jumpa,', -340, -135, { font: `italic 34px ${SERIF}`, color: '#7a5a38', shadow: false })
    const nm = fitText(ctx, o.name, 440, 54, 'bold', SERIF)
    T(ctx, nm, -340, -66, { color: '#3b1a63', shadow: false })
    ctx.fillStyle = '#d9c49a'; for (let i = 0; i < 3; i++) ctx.fillRect(-340, -20 + i * 44, 440, 2)
    const gp = fitText(ctx, 'dari ' + o.group, 440, 26, 'italic', SERIF)
    T(ctx, gp, -340, 22, { color: '#6b4a2b', shadow: false })
    T(ctx, o.sub + '.', -340, 66, { font: `italic 26px ${SERIF}`, color: '#8a4fbf', shadow: false })
    T(ctx, o.countText, -340, 168, { font: `bold 24px ${SANS}`, color: '#b45a5a', shadow: false })
    ctx.restore()
}

// B5 — Signal Lost: radar di kanan, judul dengan efek glitch merah/cyan, aksen amber
function bye5(ctx, o) {
    cover(ctx, o.bg, 0, 0, W, H)
    ctx.fillStyle = linearGradient(ctx, 0, 0, W, 0, [[0, 'rgba(0,0,0,0.88)'], [0.65, 'rgba(0,0,0,0.6)'], [1, 'rgba(0,0,0,0.3)']]); ctx.fillRect(0, 0, W, H)
    const cx = 1075, cy = 360, r = 128
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.beginPath(); ctx.arc(cx, cy, 200, 0, TAU); ctx.fill()
    ;[170, 190, 210].forEach((rad, i) => { ctx.beginPath(); ctx.arc(cx, cy, rad, 0, TAU); ctx.lineWidth = 2; ctx.strokeStyle = `rgba(255,179,71,${0.7 - i * 0.2})`; ctx.stroke() })
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, 200, (-70 * Math.PI) / 180, (-20 * Math.PI) / 180); ctx.closePath()
    ctx.fillStyle = 'rgba(255,179,71,0.22)'; ctx.fill()
    ctx.strokeStyle = 'rgba(255,179,71,0.5)'; ctx.lineWidth = 1.5
    ctx.beginPath(); ctx.moveTo(cx - 210, cy); ctx.lineTo(cx + 210, cy); ctx.moveTo(cx, cy - 210); ctx.lineTo(cx, cy + 210); ctx.stroke()
    clipped(ctx, o.avatar, () => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU) }, cx - r, cy - r, r * 2, r * 2)
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.lineWidth = 4; ctx.strokeStyle = '#ffb347'; ctx.stroke()

    const tx = 70
    T(ctx, '// SIGNAL LOST', tx, 240, { font: `bold 22px ${MONO}`, color: '#ffb347', shadow: false })
    const tt = fitText(ctx, o.title, 800, 72, 'bold', SANS)
    ctx.save(); ctx.globalAlpha = 0.85
    T(ctx, tt, tx - 4, 318, { color: '#00e5ff', shadow: false })
    T(ctx, tt, tx + 4, 322, { color: '#ff3b3b', shadow: false }); ctx.restore()
    T(ctx, tt, tx, 320, { color: '#ffffff', shadow: false })
    ctx.fillStyle = '#ffb347'; ctx.fillRect(tx, 346, 70, 6)
    const nm = fitText(ctx, o.name, 780, 44, 'bold', SANS)
    T(ctx, nm, tx, 414, { color: '#ffffff', shadow: false })
    T(ctx, o.sub.toUpperCase(), tx, 456, { font: `22px ${MONO}`, color: '#cfd8dc', shadow: false })
    const gp = fitText(ctx, 'ASAL :: ' + o.group.toUpperCase(), 780, 22, 'normal', MONO)
    T(ctx, gp, tx, 494, { color: '#8d99a0', shadow: false })
    ctx.lineWidth = 2; ctx.strokeStyle = '#ffb347'; ctx.strokeRect(tx, 524, 330, 56)
    T(ctx, 'STATUS: KELUAR', tx + 165, 561, { font: `bold 26px ${MONO}`, color: '#ffb347', align: 'center', shadow: false })
}

// B6 — Lower Third: gaya berita, bar di bawah, foto bulat menonjol dari bar; langit dibuat senja
function bye6(ctx, o) {
    bgFlip(ctx, o.bg, true)
    ctx.fillStyle = linearGradient(ctx, 0, 0, 0, H, [[0, 'rgba(255,110,40,0.32)'], [0.6, 'rgba(120,40,60,0.2)'], [1, 'rgba(15,8,30,0.6)']]); ctx.fillRect(0, 0, W, H)
    const bx = 60, by = 520, bw = 1160, bh = 140
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 8
    rr(ctx, bx, by, bw, bh, 22); ctx.fillStyle = linearGradient(ctx, bx, 0, bx + bw, 0, [[0, 'rgba(15,10,30,0.92)'], [1, 'rgba(15,10,30,0.55)']]); ctx.fill(); ctx.restore()
    ctx.save(); rr(ctx, bx, by, bw, bh, 22); ctx.clip(); ctx.fillStyle = '#ff8a3d'; ctx.fillRect(bx, by, 12, bh); ctx.restore()

    const cx = 205, cy = 515, r = 92
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 8
    ctx.beginPath(); ctx.arc(cx, cy, r + 8, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.restore()
    clipped(ctx, o.avatar, () => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU) }, cx - r, cy - r, r * 2, r * 2)

    const tx = 330
    const tt = fitText(ctx, o.title, 480, 42, 'bold', SANS)
    T(ctx, tt, tx, by + 62, { color: '#ffb36b', shadow: false })
    const nm = fitText(ctx, o.name, 480, 36, 'bold', SANS)
    T(ctx, nm, tx, by + 108, { color: '#ffffff', shadow: false })
    T(ctx, o.countText, bx + bw - 36, by + 54, { font: `bold 26px ${SANS}`, color: '#ffb36b', align: 'right', shadow: false })
    T(ctx, o.sub, bx + bw - 36, by + 92, { font: `italic 28px ${SERIF}`, color: '#ffe0b0', align: 'right', shadow: false })
    const gp = fitText(ctx, o.group.toUpperCase(), 380, 20, 'normal', SANS)
    T(ctx, gp, bx + bw - 36, by + 124, { color: '#e8dfe0', align: 'right', shadow: false })
}

// B7 — Bingkai Foto: pigura putih (matte) di sekeliling foto, foto profil menembus bingkai, teks serif gelap
function bye7(ctx, o) {
    ctx.fillStyle = '#f4efe6'; ctx.fillRect(0, 0, W, H)
    const px = 40, py = 40, pw = 1200, ph = 500
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4
    ctx.fillStyle = '#000'; ctx.fillRect(px, py, pw, ph); ctx.restore()
    ctx.save(); ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.clip()
    cover(ctx, o.bg, px, py, pw, ph)
    ctx.fillStyle = linearGradient(ctx, 0, py, 0, py + ph, [[0, 'rgba(255,120,60,0.2)'], [1, 'rgba(60,20,40,0.3)']]); ctx.fillRect(px, py, pw, ph)
    ctx.restore()
    ctx.lineWidth = 2; ctx.strokeStyle = '#d8cfc0'; ctx.strokeRect(px - 12, py - 12, pw + 24, ph + 24)

    const cx = 160, cy = 540, r = 76
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6
    ctx.beginPath(); ctx.arc(cx, cy, r + 9, 0, TAU); ctx.fillStyle = '#f4efe6'; ctx.fill(); ctx.restore()
    clipped(ctx, o.avatar, () => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU) }, cx - r, cy - r, r * 2, r * 2)

    const tx = 280
    const tt = fitText(ctx, o.title, 560, 42, 'bold', SERIF)
    T(ctx, tt, tx, 598, { color: '#2b2118', shadow: false })
    const nm = fitText(ctx, o.name, 560, 28, 'normal', SANS)
    T(ctx, nm, tx, 640, { color: '#5a4a3a', shadow: false })
    T(ctx, o.countText.toUpperCase(), tx, 680, { font: `18px ${MONO}`, color: '#9a8a78', shadow: false })
    T(ctx, o.sub, W - 70, 610, { font: `italic 38px ${SERIF}`, color: '#9a6b3c', align: 'right', shadow: false })
    const gp = fitText(ctx, o.group.toUpperCase(), 380, 20, 'normal', SANS)
    T(ctx, gp, W - 70, 650, { color: '#7a6a5a', align: 'right', shadow: false })
}

// B8 — Panel Senja: panel miring di KANAN, foto bulat di kiri dengan cincin putus-putus, aksen amber
function bye8(ctx, o) {
    cover(ctx, o.bg, 0, 0, W, H)
    ctx.fillStyle = 'rgba(80,30,0,0.2)'; ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = linearGradient(ctx, 520, 0, W, 0, [[0, 'rgba(40,16,0,0.72)'], [1, 'rgba(40,16,0,0.94)']])
    poly(ctx, [[520, 0], [W, 0], [W, H], [720, H]]); ctx.fill()
    ctx.beginPath(); ctx.moveTo(520, 0); ctx.lineTo(720, H); ctx.lineWidth = 7; ctx.strokeStyle = '#ffb347'; ctx.stroke()

    const cx = 290, cy = 360, r = 150
    ctx.save(); ctx.setLineDash([4, 14]); ctx.lineCap = 'round'; ctx.lineWidth = 6; ctx.strokeStyle = '#ffb347'
    ctx.beginPath(); ctx.arc(cx, cy, r + 38, 0, TAU); ctx.stroke(); ctx.restore()
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 10
    ctx.beginPath(); ctx.arc(cx, cy, r + 9, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore()
    clipped(ctx, o.avatar, () => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU) }, cx - r, cy - r, r * 2, r * 2)

    const words = o.title.split(' ')
    const tx = 790
    T(ctx, words[0] || o.title, tx, 232, { font: `bold 74px ${SANS}`, color: '#ffffff', shadow: false })
    T(ctx, words.slice(1).join(' '), tx, 312, { font: `bold 74px ${SANS}`, color: '#ffb347', shadow: false })
    ctx.fillStyle = '#ffffff'; ctx.fillRect(tx, 340, 110, 5)
    const nm = fitText(ctx, o.name, 430, 40, 'bold', SANS)
    T(ctx, nm, tx, 400, { color: '#ffffff', shadow: false })
    T(ctx, o.sub, tx, 442, { font: `italic 26px ${SANS}`, color: '#ffe0b0', shadow: false })
    const gp = fitText(ctx, o.group.toUpperCase(), 430, 20, 'bold', SANS)
    T(ctx, gp, tx, 482, { color: '#ffb347', shadow: false })
    ctx.save(); rr(ctx, tx, 510, 250, 50, 10); ctx.fillStyle = '#ffb347'; ctx.fill(); ctx.restore()
    T(ctx, o.countText, tx + 125, 544, { font: `bold 26px ${SANS}`, color: '#3a1600', align: 'center', shadow: false })
}

// B9 — Boarding Pass: tiket horizontal di bawah (potongan setengah lingkaran + sobekan + barcode)
function bye9(ctx, o) {
    bgFlip(ctx, o.bg, true)
    ctx.fillStyle = linearGradient(ctx, 0, 0, 0, H, [[0, 'rgba(255,120,60,0.18)'], [0.4, 'rgba(0,0,0,0.12)'], [1, 'rgba(0,0,0,0.6)']]); ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = linearGradient(ctx, 0, 0, 0, 280, [[0, 'rgba(0,0,0,0.55)'], [1, 'rgba(0,0,0,0)']]); ctx.fillRect(0, 0, W, 280)
    T(ctx, o.title, 70, 130, { font: `bold 64px ${SANS}`, color: '#ffffff' })
    T(ctx, o.sub, 70, 180, { font: `italic 32px ${SANS}`, color: '#ffd9b0' })

    const x = 90, y = 330, w = 1100, h = 290, sx = 880, n = 20, c = 26
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 12
    ctx.beginPath()
    ctx.moveTo(x + c, y)
    ctx.lineTo(sx - n, y); ctx.arc(sx, y, n, Math.PI, 0, true)
    ctx.lineTo(x + w - c, y); ctx.quadraticCurveTo(x + w, y, x + w, y + c)
    ctx.lineTo(x + w, y + h - c); ctx.quadraticCurveTo(x + w, y + h, x + w - c, y + h)
    ctx.lineTo(sx + n, y + h); ctx.arc(sx, y + h, n, 0, Math.PI, true)
    ctx.lineTo(x + c, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - c)
    ctx.lineTo(x, y + c); ctx.quadraticCurveTo(x, y, x + c, y)
    ctx.closePath(); ctx.fillStyle = '#fbfbf8'; ctx.fill(); ctx.restore()
    ctx.save(); ctx.fillStyle = '#c0392b'; ctx.fillRect(x, y + 20, 14, h - 40); ctx.restore()
    ctx.save(); ctx.setLineDash([8, 8]); ctx.lineWidth = 2.5; ctx.strokeStyle = '#c9c9c0'
    ctx.beginPath(); ctx.moveTo(sx, y + n + 8); ctx.lineTo(sx, y + h - n - 8); ctx.stroke(); ctx.restore()

    const ax = x + 48, ay = y + 50, as = 190
    rr(ctx, ax - 6, ay - 6, as + 12, as + 12, 22); ctx.fillStyle = '#c0392b'; ctx.fill()
    clipped(ctx, o.avatar, () => rr(ctx, ax, ay, as, as, 18), ax, ay, as, as)
    const tx = ax + as + 40, mw = sx - tx - 30
    T(ctx, 'BOARDING PASS  —  KEBERANGKATAN', tx, y + 62, { font: `bold 18px ${SANS}`, color: '#c0392b', shadow: false })
    const nm = fitText(ctx, o.name, mw, 46, 'bold', SANS)
    T(ctx, nm, tx, y + 126, { color: '#12343b', shadow: false })
    T(ctx, 'Sampai jumpa lagi', tx, y + 170, { font: `italic 26px ${SANS}`, color: '#5b7a80', shadow: false })
    const gp = fitText(ctx, 'DARI: ' + o.group.toUpperCase(), mw, 20, 'bold', SANS)
    T(ctx, gp, tx, y + 222, { color: '#12343b', shadow: false })

    const bx0 = sx + 40
    T(ctx, 'STATUS', bx0 + 110, y + 66, { font: `bold 18px ${SANS}`, color: '#5b7a80', align: 'center', shadow: false })
    T(ctx, 'KELUAR', bx0 + 110, y + 116, { font: `bold 44px ${SANS}`, color: '#c0392b', align: 'center', shadow: false })
    let seed = (Number(o.count) || 7) * 7919 + 1013
    let bx = bx0
    ctx.fillStyle = '#12343b'
    while (bx < bx0 + 220) {
        seed = (seed * 9301 + 49297) % 233280
        const bw = 2 + Math.floor((seed / 233280) * 5)
        if (bx + bw > bx0 + 220) break
        ctx.fillRect(bx, y + 150, bw, 90)
        bx += bw + 2 + (seed % 3)
    }
}

// B10 — Matahari Senja: foto bulat besar ala matahari di kanan dengan riak, serif italic + burung + ombak
function bye10(ctx, o) {
    bgFlip(ctx, o.bg, true)
    ctx.fillStyle = 'rgba(60,20,8,0.34)'; ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = linearGradient(ctx, 0, 0, 760, 0, [[0, 'rgba(25,8,0,0.5)'], [1, 'rgba(25,8,0,0)']]); ctx.fillRect(0, 0, 760, H)
    const cx = 1005, cy = 340, r = 150
    ;[(r + 36), (r + 70), (r + 104)].forEach((rad, i) => { ctx.beginPath(); ctx.arc(cx, cy, rad, 0, TAU); ctx.lineWidth = 3; ctx.strokeStyle = `rgba(255,236,200,${0.55 - i * 0.17})`; ctx.stroke() })
    ctx.save(); ctx.shadowColor = 'rgba(255,170,80,0.8)'; ctx.shadowBlur = 40
    ctx.beginPath(); ctx.arc(cx, cy, r + 10, 0, TAU); ctx.fillStyle = '#ffe7c2'; ctx.fill(); ctx.restore()
    clipped(ctx, o.avatar, () => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU) }, cx - r, cy - r, r * 2, r * 2)

    ctx.lineCap = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.85)'
    ;[[330, 110, 22], [395, 78, 15], [270, 70, 12]].forEach(([bx, by, s]) => {
        ctx.beginPath(); ctx.moveTo(bx - s, by); ctx.quadraticCurveTo(bx - s / 2, by - s / 2, bx, by); ctx.quadraticCurveTo(bx + s / 2, by - s / 2, bx + s, by); ctx.stroke()
    })
    ctx.lineCap = 'butt'

    const tx = 90
    T(ctx, '— FAREWELL —', tx, 195, { font: `22px ${SANS}`, color: '#f6d7a7' })
    const tt = fitText(ctx, 'Selamat Tinggal', 640, 66, 'italic bold', SERIF)
    T(ctx, tt, tx, 268, { color: '#ffffff', blur: 12 })
    T(ctx, 'Sampai jumpa lagi', tx, 322, { font: `italic 36px ${SERIF}`, color: '#ffe7c2' })
    ctx.fillStyle = '#f6d7a7'; ctx.fillRect(tx, 352, 120, 2)
    const nm = fitText(ctx, o.name, 640, 46, 'bold', SERIF)
    T(ctx, nm, tx, 416, { color: '#fff1d6' })
    const gp = fitText(ctx, o.group.toUpperCase(), 640, 22, 'normal', SANS)
    T(ctx, gp, tx, 462, { color: '#ffffff' })
    leftPill(ctx, o.countText, tx, 492, 48, { font: `bold 24px ${SANS}`, color: '#fff1d6', border: '#f6d7a7', pad: 60 })
}

const BYE_STYLES = { 1: bye1, 2: bye2, 3: bye3, 4: bye4, 5: bye5, 6: bye6, 7: bye7, 8: bye8, 9: bye9, 10: bye10 }

const STYLES = { 1: style1, 2: style2, 3: style3, 4: style4, 5: style5, 6: style6, 7: style7, 8: style8, 9: style9, 10: style10 }

// ───────────────────────────── API ─────────────────────────────

function findTemplate(base) {
    for (const d of TEMPLATE_DIRS) {
        for (const ext of TEMPLATE_EXTS) {
            const f = path.join(__dirname, '..', d, base + ext)
            if (fs.existsSync(f)) return f
        }
    }
    return null
}

async function createWelcome(isAdd, ppUrl, memberName, groupName, memCount, typeimg = 1) {
    try {
        typeimg = Number(typeimg)
        if (typeimg === 0) return null // "Tanpa Gambar" -> tidak ada yang digambar
        if (!STYLES[typeimg]) typeimg = 1

        let templateFile = findTemplate(TEMPLATE_BASENAMES[typeimg])
        if (!templateFile && typeimg !== 1) {
            // SENGAJA di-log jelas (bukan diam-diam fallback) -- ini alasan #1 background "balik ke default".
            console.warn(`[lib/welcome.js] Template "${TEMPLATE_BASENAMES[typeimg]}" (typeimg=${typeimg}) tidak ditemukan di ${TEMPLATE_DIRS.join(' / ')} -- fallback ke ${TEMPLATE_BASENAMES[1]}`)
            typeimg = 1
            templateFile = findTemplate(TEMPLATE_BASENAMES[1])
        }
        if (!templateFile) return null

        const bg = await loadImage(templateFile)
        let avatar
        try {
            avatar = await loadImage(ppUrl)
        } catch {
            avatar = await loadImage(FALLBACK_AVATAR)
        }

        const canvas = createCanvas(W, H)
        const ctx = canvas.getContext('2d')
        const count = Number(memCount) || 1
        const o = {
            isAdd: !!isAdd,
            bg,
            avatar,
            name: String(memberName || 'Member').replace(/\s+/g, ' ').trim() || 'Member',
            group: String(groupName || 'Grup').replace(/\s+/g, ' ').trim() || 'Grup',
            count,
            countText: isAdd ? `Member #${count}` : 'Member Keluar',
            title: isAdd ? 'SELAMAT DATANG' : 'SELAMAT TINGGAL',
            sub: isAdd ? 'Semoga Betah' : 'Selamat Jalan',
        }
        ;(isAdd ? STYLES : BYE_STYLES)[typeimg](ctx, o)
        if (typeimg === 10) waves(ctx)
        return canvas.toBuffer('image/png')
    } catch (err) {
        console.error('Error di lib/welcome.js:', err)
        return null
    }
}

module.exports = { createWelcome, STYLE_COUNT, TEMPLATE_BASENAMES }
