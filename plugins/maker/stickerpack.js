/**
 * plugins/maker/img2sp.js  —  Gambar / Video / ALBUM  →  WhatsApp Sticker Pack
 * ============================================================================
 * CommonJS · 1 file · plug & play (format handler Harps-MD)
 *
 *  - albumCache SUDAH DI DALAM file ini (handler.before) — tidak butuh src/lib/albumCache lagi.
 *  - exif sticker (nama pack/author) juga di dalam file ini (pakai node-webpmux yang sudah ada).
 *  - ZIP pack dibuat sendiri (mode STORE) — tidak perlu install jszip.
 *  - Tidak pakai `hsnai`, `config`, atau `m.react` (itu dari framework lain) — semuanya diganti
 *    ke API Harps: handler(m, { conn, text }), conn.sendMessage({ react }), m.quoted.download().
 *
 * Paket yang dipakai (semua sudah ada di bot, kecuali kalau belum ke-install):
 *    sharp, fluent-ffmpeg, node-webpmux, @vinzsocket/baileys
 *    + ffmpeg (otomatis ambil dari @ffmpeg-installer/ffmpeg atau ffmpeg-static kalau ada)
 *
 * Cara pakai (3 cara, semua jalan):
 *    1. Kirim ALBUM (2+ foto/video) dengan CAPTION perintah:  .img2sp Nama Pack|Deskripsi
 *    2. Kirim album dulu, lalu REPLY album-nya:               .img2sp Nama Pack|Deskripsi
 *    3. Reply / caption 1 foto atau 1 video (maks 10 detik):  .img2sp -crop Nama Pack|Deskripsi
 *    -crop = dipotong kotak penuh, -fit (default) = utuh dengan latar transparan
 *
 * Deskripsi pack otomatis "Sticker pack by <author>" (author = nama pengirim perintah).
 * Kamu juga bisa tulis {author} di nama/deskripsi, contoh:  .img2sp Pack {author}|Dibuat oleh {author}
 *
 * Catatan: album hanya bisa dibaca kalau diterima bot SETELAH plugin ini aktif
 * (album lama sebelum bot restart / plugin di-load tidak ada di cache).
 */

const crypto = require('crypto')
const https = require('https')
const fs = require('fs')
const os = require('os')
const path = require('path')

const baileys = global.baileysObj || require('@vinzsocket/baileys')
const { proto } = baileys
const downloadContentFromMessage = baileys.downloadContentFromMessage

const DEBUG = false // true = log tiap anggota album yang tertangkap & detail upload

const MAX_STICKER_BYTES = 1024 * 1024
const BASE_WIDTH = 512
const MIN_WIDTH = 240
const RESOLUTION_STEP = 64
const MAX_PACK_ITEMS = 30 // batas sticker per pack di WhatsApp
const MAX_VIDEO_SECONDS = 10

// ───────────────────────────── utilitas kecil ─────────────────────────────

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest()
const toB64Url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function requireSharp() {
    try { return require('sharp') } catch { throw new Error('Paket sharp belum ada. Install dulu: npm i sharp') }
}

let _ffmpeg
function getFfmpeg() {
    if (_ffmpeg) return _ffmpeg
    let ff
    try { ff = require('fluent-ffmpeg') } catch { throw new Error('Paket fluent-ffmpeg belum ada. Install dulu: npm i fluent-ffmpeg') }
    for (const name of ['@ffmpeg-installer/ffmpeg', 'ffmpeg-static']) {
        try {
            const mod = require(name)
            const p = typeof mod === 'string' ? mod : mod && mod.path
            if (p) { ff.setFfmpegPath(p); break }
        } catch {}
    }
    _ffmpeg = ff
    return ff
}

// ───────────────────────────── ZIP (STORE) tanpa library ─────────────────────────────

const CRC_TABLE = (() => {
    const t = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
        let c = n
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
        t[n] = c >>> 0
    }
    return t
})()

function crc32(buf) {
    let c = 0xffffffff
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
}

function buildZip(files) {
    const parts = []
    const central = []
    let offset = 0
    const dosTime = 0
    const dosDate = ((2024 - 1980) << 9) | (1 << 5) | 1

    for (const f of files) {
        const name = Buffer.from(f.name, 'utf8')
        const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data)
        const crc = crc32(data)

        const local = Buffer.alloc(30)
        local.writeUInt32LE(0x04034b50, 0)
        local.writeUInt16LE(20, 4)
        local.writeUInt16LE(0x0800, 6) // nama file UTF-8
        local.writeUInt16LE(0, 8) // STORE
        local.writeUInt16LE(dosTime, 10)
        local.writeUInt16LE(dosDate, 12)
        local.writeUInt32LE(crc, 14)
        local.writeUInt32LE(data.length, 18)
        local.writeUInt32LE(data.length, 22)
        local.writeUInt16LE(name.length, 26)
        local.writeUInt16LE(0, 28)
        parts.push(local, name, data)

        const c = Buffer.alloc(46)
        c.writeUInt32LE(0x02014b50, 0)
        c.writeUInt16LE(20, 4)
        c.writeUInt16LE(20, 6)
        c.writeUInt16LE(0x0800, 8)
        c.writeUInt16LE(0, 10)
        c.writeUInt16LE(dosTime, 12)
        c.writeUInt16LE(dosDate, 14)
        c.writeUInt32LE(crc, 16)
        c.writeUInt32LE(data.length, 20)
        c.writeUInt32LE(data.length, 24)
        c.writeUInt16LE(name.length, 28)
        c.writeUInt32LE(offset, 42)
        central.push(c, name)

        offset += local.length + name.length + data.length
    }

    const cd = Buffer.concat(central)
    const end = Buffer.alloc(22)
    end.writeUInt32LE(0x06054b50, 0)
    end.writeUInt16LE(files.length, 8)
    end.writeUInt16LE(files.length, 10)
    end.writeUInt32LE(cd.length, 12)
    end.writeUInt32LE(offset, 16)
    return Buffer.concat([...parts, cd, end])
}

// ───────────────────────────── ALBUM CACHE (di dalam plugin) ─────────────────────────────
// Album WhatsApp = 1 pesan induk `albumMessage` + N pesan anak (gambar/video) yang membawa
// `messageContextInfo.messageAssociation { associationType: MEDIA_ALBUM, parentMessageKey }`.
// handler.before di bawah mencatat semuanya; saat user reply album, anak-anaknya dicari lagi.
// Disimpan di global supaya tidak hilang kalau plugin di-reload oleh pluginLoader.

const ALBUM_TTL = 2 * 60 * 60 * 1000
const ALBUM_MAX = 300
const albums = (global.__img2spAlbums = global.__img2spAlbums || new Map()) // parentId -> album
const childToParent = (global.__img2spChild = global.__img2spChild || new Map()) // childId -> parentId

const WRAPPERS = ['associatedChildMessage', 'ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage', 'editedMessage']

// Kupas bungkus (associatedChildMessage / ephemeral / viewOnce / ...) sampai ketemu isi aslinya
function unwrapMessage(message) {
    let msg = message
    for (let i = 0; i < 6 && msg && typeof msg === 'object'; i++) {
        const w = WRAPPERS.find((k) => msg[k] && msg[k].message)
        if (!w) break
        msg = msg[w].message
    }
    return msg || {}
}

// Cari properti bersarang (mis. messageAssociation) tanpa menyusuri buffer/binary
function deepFind(obj, key, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 7) return null
    if (ArrayBuffer.isView(obj) || Buffer.isBuffer(obj)) return null
    if (obj[key] != null) return obj[key]
    for (const k of Object.keys(obj)) {
        const r = deepFind(obj[k], key, depth + 1)
        if (r) return r
    }
    return null
}

const isAlbumAssociation = (t) => t == null || t === 1 || t === 'MEDIA_ALBUM'

function ensureAlbum(parentId, chat) {
    let a = albums.get(parentId)
    if (!a) {
        a = { chat, createdAt: Date.now(), expected: 0, seq: 0, children: new Map() }
        albums.set(parentId, a)
    }
    return a
}

function pruneAlbums() {
    const now = Date.now()
    for (const [id, a] of albums) {
        if (now - a.createdAt > ALBUM_TTL) {
            for (const cid of a.children.keys()) childToParent.delete(cid)
            albums.delete(id)
        }
    }
    while (albums.size > ALBUM_MAX) {
        const oldest = albums.keys().next().value
        const a = albums.get(oldest)
        if (a) for (const cid of a.children.keys()) childToParent.delete(cid)
        albums.delete(oldest)
    }
}

function recordAlbumMessage(m) {
    const message = m && m.message
    if (!message || !m.key || !m.key.id) return

    const inner = unwrapMessage(message)

    // 1) pesan induk album
    if (inner.albumMessage) {
        const a = ensureAlbum(m.key.id, m.chat)
        a.expected = (inner.albumMessage.expectedImageCount || 0) + (inner.albumMessage.expectedVideoCount || 0)
        if (DEBUG) console.log('[img2sp] album induk', m.key.id, 'expected', a.expected)
        return
    }

    // 2) pesan anak album (gambar / video yang punya messageAssociation)
    const type = ['imageMessage', 'videoMessage'].find((t) => inner[t])
    if (!type) return
    const assoc = deepFind(message, 'messageAssociation')
    const parentId = assoc && assoc.parentMessageKey && assoc.parentMessageKey.id
    if (!parentId || !isAlbumAssociation(assoc.associationType)) return

    const album = ensureAlbum(parentId, m.chat)
    if (album.children.has(m.key.id)) return
    album.children.set(m.key.id, {
        id: m.key.id,
        type,
        media: inner[type],
        index: typeof assoc.messageIndex === 'number' ? assoc.messageIndex : null,
        seq: album.seq++,
    })
    childToParent.set(m.key.id, parentId)
    if (DEBUG) console.log('[img2sp] anak album', m.key.id, '->', parentId, type)
    pruneAlbums()
}

// id yang di-quote user bisa id induk ATAU id salah satu anak
function findAlbum(quotedId) {
    if (!quotedId) return null
    const pid = albums.has(quotedId) ? quotedId : childToParent.get(quotedId)
    if (!pid) return null
    const album = albums.get(pid)
    if (!album || !album.children.size) return null
    const children = [...album.children.values()].sort((a, b) => {
        if (a.index != null && b.index != null) return a.index - b.index
        return a.seq - b.seq
    })
    return { children, expected: album.expected }
}

// ───────────────────────────── konversi media → webp ─────────────────────────────

function hydrateMedia(media) {
    const clone = { ...media }
    for (const f of ['mediaKey', 'fileEncSha256', 'fileSha256']) {
        if (typeof clone[f] === 'string') clone[f] = Buffer.from(clone[f], 'base64')
    }
    return clone
}

async function downloadMedia(media, type) {
    if (!downloadContentFromMessage) throw new Error('downloadContentFromMessage tidak tersedia di baileys ini')
    const stream = await downloadContentFromMessage(hydrateMedia(media), type)
    const chunks = []
    for await (const c of stream) chunks.push(c)
    return Buffer.concat(chunks)
}

function ffprobeDuration(ff, inputPath) {
    return new Promise((resolve) => {
        try {
            ff.ffprobe(inputPath, (err, data) => resolve(err ? 0 : (data && data.format && data.format.duration) || 0))
        } catch {
            resolve(0) // ffprobe tidak ada -> abaikan, durasi dibatasi -t saja
        }
    })
}

function encodeAnimatedWebp(ff, inputPath, outputPath, { width, duration, mode }) {
    const filters = mode === 'crop'
        ? ['fps=15', 'crop=min(iw\\,ih):min(iw\\,ih)', `scale=${width}:${width}:flags=lanczos`]
        : ['fps=15', `scale=${width}:${width}:force_original_aspect_ratio=decrease:flags=lanczos`, `pad=${width}:${width}:(ow-iw)/2:(oh-ih)/2:color=black@0.0`]

    const out = ['-loop', '0', '-preset', 'default', '-an', '-vsync', '0', '-vcodec', 'libwebp']
    if (mode !== 'crop') out.push('-pix_fmt', 'yuva420p')

    return new Promise((resolve, reject) => {
        ff(inputPath)
            .inputOptions(['-t', String(duration)])
            .videoFilters(filters)
            .outputOptions(out)
            .on('end', resolve)
            .on('error', reject)
            .save(outputPath)
    })
}

async function videoToStickerWebp(buffer, mode) {
    const ff = getFfmpeg()
    const uid = crypto.randomBytes(6).toString('hex')
    const inputPath = path.join(os.tmpdir(), `img2sp-in-${uid}.mp4`)
    await fs.promises.writeFile(inputPath, buffer)

    try {
        const raw = await ffprobeDuration(ff, inputPath)
        let duration = Math.min(raw || MAX_VIDEO_SECONDS, MAX_VIDEO_SECONDS)
        let width = BASE_WIDTH
        let result

        for (let i = 0; i < 30; i++) {
            const outPath = path.join(os.tmpdir(), `img2sp-out-${uid}-${i}.webp`)
            await encodeAnimatedWebp(ff, inputPath, outPath, { width, duration, mode })
            const out = await fs.promises.readFile(outPath)
            await fs.promises.unlink(outPath).catch(() => {})
            result = out

            if (out.length <= MAX_STICKER_BYTES) break
            if (width <= MIN_WIDTH && duration <= 1) break
            if (width > MIN_WIDTH) width = Math.max(MIN_WIDTH, width - RESOLUTION_STEP)
            else { width = BASE_WIDTH; duration = Math.max(1, duration - 1) }
        }
        return result
    } finally {
        await fs.promises.unlink(inputPath).catch(() => {})
    }
}

async function imageToStickerWebp(buffer, mode) {
    const sharp = requireSharp()
    const resize = mode === 'crop'
        ? { fit: 'cover', position: 'centre' }
        : { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }

    let width = BASE_WIDTH
    let result
    for (let i = 0; i < 20; i++) {
        const out = await sharp(buffer).resize(width, width, resize).webp({ quality: 80 }).toBuffer()
        result = out
        if (out.length <= MAX_STICKER_BYTES) break
        if (width <= MIN_WIDTH) break
        width = Math.max(MIN_WIDTH, width - RESOLUTION_STEP)
    }
    return result
}

// Tulis metadata pack (nama + publisher) ke exif webp. Kalau node-webpmux tidak ada, webp dipakai apa adanya.
async function addExif(buffer, packname, author) {
    let webpmux
    try { webpmux = require('node-webpmux') } catch { return buffer }
    try {
        const img = new webpmux.Image()
        await img.load(buffer)
        const json = {
            'sticker-pack-id': 'harps-' + crypto.randomBytes(6).toString('hex'),
            'sticker-pack-name': packname || '',
            'sticker-pack-publisher': author || '',
            emojis: [''],
        }
        const exifAttr = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00])
        const jsonBuff = Buffer.from(JSON.stringify(json), 'utf8')
        const exif = Buffer.concat([exifAttr, jsonBuff])
        exif.writeUIntLE(jsonBuff.length, 14, 4)
        img.exif = exif
        return await img.save(null)
    } catch (e) {
        if (DEBUG) console.error('[img2sp] exif gagal, pakai webp polos:', e)
        return buffer
    }
}

async function buildPackItem(mediaType, rawBuffer, mode, packName, publisher) {
    let webp
    let isAnimated = false
    if (mediaType === 'imageMessage') webp = await imageToStickerWebp(rawBuffer, mode)
    else if (mediaType === 'videoMessage') { webp = await videoToStickerWebp(rawBuffer, mode); isAnimated = true }
    else return null

    const withExif = await addExif(webp, packName, publisher)
    return { buffer: withExif, ext: 'webp', mimetype: 'image/webp', isAnimated, isLottie: false }
}

// ───────────────────────────── upload & kirim pack ─────────────────────────────

async function getMediaConn(conn) {
    if (typeof conn.refreshMediaConn === 'function') {
        try {
            const mc = await conn.refreshMediaConn(false)
            const hosts = ((mc && mc.hosts) || []).map((h) => (typeof h === 'string' ? h : h.hostname)).filter(Boolean)
            if (mc && mc.auth && hosts.length) return { auth: mc.auth, hosts }
        } catch {}
    }
    const iq = await conn.query({
        tag: 'iq',
        attrs: { id: (conn.generateMessageTag && conn.generateMessageTag()) || String(Date.now()), to: '@s.whatsapp.net', type: 'set', xmlns: 'w:m' },
        content: [{ tag: 'media_conn', attrs: {} }],
    })
    const node = (iq.content || []).find((v) => v.tag === 'media_conn')
    if (!node) throw new Error('media_conn tidak ditemukan')
    const auth = node.attrs && node.attrs.auth
    if (!auth) throw new Error('auth media_conn tidak ditemukan')
    const hosts = (node.content || []).filter((v) => v.tag === 'host').map((v) => v.attrs && v.attrs.hostname).filter(Boolean)
    if (!hosts.length) throw new Error('host upload tidak ditemukan')
    return { auth, hosts }
}

function postBuffer(host, urlPath, body) {
    return new Promise((resolve, reject) => {
        const req = https.request(
            {
                hostname: host,
                port: 443,
                path: urlPath,
                method: 'POST',
                headers: {
                    Origin: 'https://web.whatsapp.com',
                    Referer: 'https://web.whatsapp.com/',
                    'Content-Type': 'application/octet-stream',
                    'Content-Length': body.length,
                },
            },
            (res) => {
                let data = ''
                res.on('data', (c) => (data += c))
                res.on('end', () => {
                    if (res.statusCode < 200 || res.statusCode >= 300) return reject(new Error(`Upload gagal ${res.statusCode}: ${data.slice(0, 200)}`))
                    try { resolve(JSON.parse(data)) } catch { reject(new Error('Response upload bukan JSON: ' + data.slice(0, 200))) }
                })
            }
        )
        req.setTimeout(120000, () => req.destroy(new Error('Upload timeout')))
        req.on('error', reject)
        req.write(body)
        req.end()
    })
}

async function uploadToServer(conn, buffer, { hkdf, mediaPath, mediaKey = crypto.randomBytes(32) }) {
    const expanded = Buffer.from(crypto.hkdfSync('sha256', mediaKey, Buffer.alloc(32), Buffer.from(hkdf), 112))
    const iv = expanded.subarray(0, 16)
    const cipherKey = expanded.subarray(16, 48)
    const macKey = expanded.subarray(48, 80)

    const cipher = crypto.createCipheriv('aes-256-cbc', cipherKey, iv)
    const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()])
    const mac = crypto.createHmac('sha256', macKey).update(iv).update(encrypted).digest().subarray(0, 10)
    const encBuffer = Buffer.concat([encrypted, mac])

    const fileSha256 = sha256(buffer)
    const fileEncSha256 = sha256(encBuffer)
    const token = encodeURIComponent(toB64Url(fileEncSha256))

    const { auth, hosts } = await getMediaConn(conn)
    let lastError
    for (const host of hosts) {
        try {
            const json = await postBuffer(host, `${mediaPath}/${token}?auth=${encodeURIComponent(auth)}&token=${token}`, encBuffer)
            const directPath = json.direct_path || json.directPath || json.url || json.path
            if (!directPath) throw new Error('directPath tidak ditemukan di response upload')
            if (DEBUG) console.log('[img2sp] upload ok via', host, mediaPath)
            return { mediaKey, fileLength: buffer.length, fileSha256, fileEncSha256, directPath }
        } catch (e) {
            lastError = e
        }
    }
    throw lastError || new Error('Semua host upload gagal')
}

async function makeTrayWebp(buffer) {
    const sharp = requireSharp()
    return await sharp(buffer, { animated: false }).resize(252, 252, { fit: 'cover' }).webp().toBuffer()
}

async function makeBlankTrayWebp() {
    const sharp = requireSharp()
    return await sharp({ create: { width: 252, height: 252, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).webp().toBuffer()
}

async function makeThumbnailJpeg(buffer) {
    const sharp = requireSharp()
    return await sharp(buffer).resize(252, 252, { fit: 'cover' }).jpeg().toBuffer()
}

function supportsStickerPack() {
    try {
        const t = proto.Message.fromObject({ stickerPackMessage: { name: 'x' } })
        return !!t.stickerPackMessage
    } catch {
        return false
    }
}

async function sendStickerPack(conn, m, items, packName, packDescription, publisher) {
    const files = []
    const stickers = []

    for (const item of items) {
        const fileName = `${toB64Url(sha256(item.buffer))}.${item.ext}`
        if (files.some((f) => f.name === fileName)) continue // sticker kembar dalam 1 pack dilewati
        files.push({ name: fileName, data: item.buffer })
        stickers.push({
            fileName,
            isAnimated: item.isAnimated,
            emojis: [''],
            accessibilityLabel: '',
            isLottie: item.isLottie,
            mimetype: item.mimetype,
        })
    }

    const trayIconFileName = 'tray_icon.webp'
    const traySource = items.find((v) => !v.isLottie)
    const trayBuffer = traySource ? await makeTrayWebp(traySource.buffer) : await makeBlankTrayWebp()
    files.push({ name: trayIconFileName, data: trayBuffer })

    const archive = buildZip(files)

    const packUpload = await uploadToServer(conn, archive, { hkdf: 'WhatsApp Sticker Pack Keys', mediaPath: '/mms/sticker-pack' })
    const thumbBuffer = await makeThumbnailJpeg(trayBuffer)
    const thumbUpload = await uploadToServer(conn, thumbBuffer, {
        hkdf: 'WhatsApp Sticker Pack Thumbnail Keys',
        mediaPath: '/mms/thumbnail-sticker-pack',
        mediaKey: packUpload.mediaKey,
    })

    const stickerPackMessage = {
        stickerPackId: 'Pack_' + crypto.randomBytes(8).toString('hex'),
        name: packName,
        publisher: publisher || 'Harps',
        packDescription,
        stickers,
        fileLength: packUpload.fileLength,
        fileSha256: packUpload.fileSha256,
        fileEncSha256: packUpload.fileEncSha256,
        mediaKey: packUpload.mediaKey,
        directPath: packUpload.directPath,
        mediaKeyTimestamp: Math.floor(Date.now() / 1000),
        stickerPackSize: packUpload.fileLength,
        stickerPackOrigin: 2,
        trayIconFileName,
        thumbnailDirectPath: thumbUpload.directPath,
        thumbnailSha256: thumbUpload.fileSha256,
        thumbnailEncSha256: thumbUpload.fileEncSha256,
        thumbnailHeight: 252,
        thumbnailWidth: 252,
        imageDataHash: thumbUpload.fileSha256.toString('base64'),
    }

    // balasan (quote) ke pesan perintah — relayMessage tidak punya opsi `quoted`, jadi lewat contextInfo
    if (m.key && m.key.id && m.message) {
        stickerPackMessage.contextInfo = {
            stanzaId: m.key.id,
            participant: m.isGroup ? m.sender : undefined,
            quotedMessage: m.message,
        }
    }

    await conn.relayMessage(m.chat, {
        messageContextInfo: { messageSecret: crypto.randomBytes(32) },
        stickerPackMessage,
    }, {})

    return stickers.length
}

// ───────────────────────────── handler ─────────────────────────────

function parseArgs(text) {
    let mode = 'fit'
    let clean = String(text || '').trim()
    const flag = clean.match(/^-(crop|fit)\b\s*/i)
    if (flag) {
        mode = flag[1].toLowerCase()
        clean = clean.slice(flag[0].length)
    }
    const [rawName, ...rest] = clean.split('|')
    return {
        mode,
        packName: (rawName && rawName.trim()) || undefined,
        packDescription: rest.join('|').trim() || undefined,
    }
}

// Bersihkan teks dari config (mis. " *Harps-Bot* " -> "Harps-Bot") supaya tidak tampil bintang/spasi
const cleanText = (v) => String(v || '').replace(/[*_~`]/g, '').replace(/\s+/g, ' ').trim()

// Isi nama pack, deskripsi, dan publisher. {author} di nama/deskripsi diganti nama author.
//  - author   : nama pengirim perintah (pushName) -> fallback global.author -> 'Harps'
//  - nama     : kalau kosong -> "<global.packname> {author}"  (contoh: "Buatan Dari Vinz")
//  - deskripsi: kalau kosong -> "Sticker pack by {author}"
function resolveMeta(parsed, pushName) {
    const author = cleanText(pushName) || cleanText(global.author) || 'Harps'
    const fill = (v) => v && v.replace(/\{author\}/gi, author)
    const baseName = cleanText(global.packname)
    const packName = fill(parsed.packName) || `${baseName ? baseName + ' ' : 'Pack '}${author}`
    const packDescription = fill(parsed.packDescription) || `Sticker pack by ${author}`
    return { packName, packDescription, publisher: author }
}

// Tunggu anggota album lain masuk ke cache (dipakai kalau perintah ditaruh di CAPTION album:
// pesan perintah = anggota pertama, sisanya baru menyusul beberapa ratus ms kemudian).
async function waitForAlbum(parentId, { max = 8000, settle = 1800 } = {}) {
    const start = Date.now()
    let last = -1
    let lastChange = start
    while (Date.now() - start < max) {
        const a = albums.get(parentId)
        const n = a ? a.children.size : 0
        if (n !== last) { last = n; lastChange = Date.now() }
        if (a && a.expected && n >= a.expected) break // semua sudah lengkap
        if (n && Date.now() - lastChange >= settle) break // sudah tidak ada yang nambah
        await sleep(300)
    }
}

let handler = async (m, { conn, text, usedPrefix, command }) => {
    const react = (emoji) => conn.sendMessage(m.chat, { react: { text: emoji, key: m.key } }).catch(() => {})
    const pfx = usedPrefix || '.'
    const cmd = command || 'img2sp'
    const usage =
        `📦 *ɪᴍɢ2sᴘ* 🎤\n\n` +
        `> Kirim *album* / *gambar* / *video* dengan caption perintah, atau *reply* album/gambar/video-nya ya~ ✨\n\n` +
        `> ${pfx}${cmd} [-crop|-fit] <nama pack>|<deskripsi>\n\n` +
        `> Nama & deskripsi boleh dikosongkan. Default deskripsi: _Sticker pack by <nama kamu>_.\n` +
        `> Bisa pakai *{author}* di nama/deskripsi, otomatis diganti nama kamu.\n\n` +
        `*ᴄᴏɴᴛᴏʜ:*\n> ${pfx}${cmd} -crop Ai Pack|Sticker pack by {author}`

    // Sumber media: (a) reply ke sesuatu, atau (b) pesan perintah itu sendiri (caption gambar/video/album)
    const own = unwrapMessage(m.message)
    const ownType = ['imageMessage', 'videoMessage'].find((t) => own[t])
    if (!m.quoted && !ownType) return m.reply(usage)

    if (!supportsStickerPack()) {
        return m.reply('❌ *ᴀᴅᴜʜ*\n\n> Versi baileys di bot ini belum mendukung `stickerPackMessage`, jadi sticker pack belum bisa dikirim.')
    }

    const parsed = parseArgs(text)
    const mode = parsed.mode
    const { packName, packDescription, publisher } = resolveMeta(parsed, m.pushName)

    const fail = async (error) => {
        console.error('[img2sp] Error:', error)
        await react('❌')
        return m.reply(`❌ *ᴀᴅᴜʜ, ɢᴀɢᴀʟ*\n\n> ${error && error.message ? error.message : error}\n\n> Coba lagi ya, Ai janji next take bakal lebih bagus~`)
    }

    // ── cari album ──
    let album = null
    if (m.quoted) {
        album = findAlbum(m.quoted.id)
    } else {
        // perintah ada di caption: pesan ini sendiri mungkin anggota album
        recordAlbumMessage(m)
        const parentId = childToParent.get(m.key.id)
        if (parentId) {
            await react('🕕')
            await waitForAlbum(parentId)
            album = findAlbum(parentId)
        } else {
            console.log('[img2sp] pesan perintah bukan anggota album (tanpa messageAssociation). Struktur:', Object.keys(m.message || {}).join(','))
        }
    }

    // ── album ──
    if (album) {
        await react('🕕')
        try {
            let children = album.children
            let note = ''
            if (children.length > MAX_PACK_ITEMS) {
                children = children.slice(0, MAX_PACK_ITEMS)
                note = `\n> (dibatasi ${MAX_PACK_ITEMS} media, batas 1 pack WhatsApp)`
            }
            if (album.expected && children.length < album.expected && album.expected <= MAX_PACK_ITEMS) {
                note += `\n> Baru ${children.length} dari ${album.expected} media yang terbaca bot. Kalau kurang, reply albumnya lalu kirim ulang perintah.`
            }

            await m.reply(`🕕 *ᴅɪᴘʀᴏsᴇs~* 🎤\n\n> Ditemukan ${children.length} media, Ai lagi bikinin sticker pack-nya ya~ ✨${note}`)

            const items = []
            const errors = []
            for (const child of children) {
                try {
                    const raw = await downloadMedia(child.media, child.type === 'imageMessage' ? 'image' : 'video')
                    if (!raw || !raw.length) throw new Error('Media kosong / gagal diunduh')
                    const item = await buildPackItem(child.type, raw, mode, packName, publisher)
                    if (item) items.push(item)
                } catch (e) {
                    console.error('[img2sp] gagal proses 1 item:', e)
                    errors.push((e && e.message) || String(e))
                }
            }

            if (!items.length) throw new Error('Gagal proses semua media di album ini.' + (errors[0] ? ` (${errors[0]})` : ''))

            const count = await sendStickerPack(conn, m, items, packName, packDescription, publisher)
            await react('✅')
            return m.reply(`✅ *ʙᴇʀʜᴀsɪʟ~* 🎤✨\n\n> Sticker pack "${packName}" udah jadi, ${count}/${children.length} media berhasil diolah!`)
        } catch (error) {
            return fail(error)
        }
    }

    // ── 1 gambar / 1 video ──
    let mediaType, mediaObj, seconds, quotedSrc
    if (m.quoted) {
        if (m.quoted.mtype === 'albumMessage') {
            return m.reply('❌ *ᴀᴅᴜʜ*\n\n> Album ini belum tercatat di bot (bot cuma bisa baca album yang diterima setelah plugin ini aktif).\n> Kirim ulang albumnya (boleh langsung dengan caption perintah), ya~')
        }
        mediaType = m.quoted.mtype
        seconds = m.quoted.seconds
        quotedSrc = m.quoted
    } else {
        mediaType = ownType
        mediaObj = own[ownType]
        seconds = mediaObj.seconds
    }

    const isImage = mediaType === 'imageMessage'
    const isVideo = mediaType === 'videoMessage'
    if (!isImage && !isVideo) return m.reply('❌ *ᴀᴅᴜʜ*\n\n> Reply ke album, gambar, atau video buat dijadiin sticker pack ya~')
    if (isVideo && seconds > MAX_VIDEO_SECONDS) return m.reply(`❌ *ᴀᴅᴜʜ*\n\n> Video harus berdurasi maksimal ${MAX_VIDEO_SECONDS} detik.`)

    await react('🕕')
    try {
        let raw
        if (mediaObj) raw = await downloadMedia(mediaObj, isVideo ? 'video' : 'image')
        else if (typeof quotedSrc.download === 'function') raw = await quotedSrc.download()
        else if (typeof conn.downloadM === 'function') raw = await conn.downloadM(quotedSrc, isVideo ? 'video' : 'image')
        if (!raw || !raw.length) throw new Error('Gagal mengunduh media.')

        const item = await buildPackItem(mediaType, raw, mode, packName, publisher)
        if (!item) throw new Error('Gagal konversi media jadi sticker.')

        await sendStickerPack(conn, m, [item], packName, packDescription, publisher)
        await react('✅')
        return m.reply(`✅ *ʙᴇʀʜᴀsɪʟ~* 🎤✨\n\n> Sticker pack "${packName}" udah jadi!`)
    } catch (error) {
        return fail(error)
    }
}

// Mencatat album yang masuk (albumCache). Selalu return false supaya pesan tetap diproses plugin lain.
handler.before = async function (m) {
    try {
        recordAlbumMessage(m)
    } catch (e) {
        if (DEBUG) console.error('[img2sp] before error:', e)
    }
    return false
}

handler.help = ['img2sp [-crop|-fit] [nama pack]|[deskripsi]', 'i2sp']
handler.tags = ['sticker']
handler.command = /^(img2sp|i2sp)$/i
handler.limit = true

if (process.env.IMG2SP_TEST) handler._internal = { resolveMeta, waitForAlbum, buildPackItem, makeTrayWebp, makeThumbnailJpeg, buildZip, crc32, recordAlbumMessage, findAlbum, parseArgs, albums, childToParent }

module.exports = handler
