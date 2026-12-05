/*
 * lib/Harps-Error_Enggine.js
 * Engine error terpusat Harps.
 *
 * Yang dilakukan engine ini:
 *  1. Membedakan throw 'string' (validasi sengaja dari plugin) dari error asli.
 *  2. Mengelompokkan error ke 4 jenis: apikey, internal, eksternal, sengaja.
 *  3. Melacak file, baris, kolom, dan fungsi tempat bug terjadi dari stack trace.
 *  4. Mencatat semua error asli ke log harian (antrean non-blocking), dengan
 *     apikey/token otomatis disensor.
 *  5. Memberi kode referensi pendek untuk tiap error.
 *  6. Mendeteksi JSON respons API yang gagal (status false, apikey salah/limit,
 *     HTML sebagai pengganti JSON, server down) lewat inspectResponse dan ensure.
 *  7. Memeriksa apikey yang kosong atau salah ketik lewat validateApiKey.
 *  8. Membuat pesan ramah untuk user dan laporan detail untuk owner.
 */

const fs = require('fs')
const path = require('path')
const { fileURLToPath } = require('url')

const LOG_DIR = path.join(__dirname, '..', 'action', 'error-logs')
const MAX_RECENT = 100
const MAX_LOG_AGE_DAYS = 14
const ROOT = process.cwd()

const CATEGORY = {
    APIKEY: 'apikey',
    INTERNAL: 'internal',
    EXTERNAL: 'external',
    INTENTIONAL: 'intentional'
}

const CATEGORY_LABEL = {
    apikey: 'Apikey (Invalid / Limit Habis)',
    internal: 'Internal (Error Kode Bot)',
    external: 'Eksternal (Server / API / Website)',
    intentional: 'Pesan Validasi Plugin'
}

const USER_TEXT = {
    apikey: '⚠️ Mohon maaf, fitur ini sedang tidak dapat digunakan untuk sementara waktu karena masalah pada sistem (Apikey Invalid/Limit Habis). Silakan laporkan pesan ini kepada Owner bot agar segera diperbaiki.',
    internal: '⚠️ Mohon maaf, sistem bot sedang mengalami gangguan internal (Internal Server Error). Terjadi kesalahan pada eksekusi kode. Silakan coba beberapa saat lagi atau hubungi Owner.',
    external: '📡 Gagal memproses permintaan. Server penyedia layanan (Eksternal/API) atau website tujuan sedang tidak dapat diakses (Down/Maintenance). Silakan coba lagi nanti.'
}

const APIKEY_RE = /api[\s_-]?key|x-api-key|access[\s_-]?key|invalid[\s_-]?(key|token)|(key|token).{0,20}(invalid|expired|salah|habis|revoked)|quota|rate[\s_-]?limit|limit.{0,20}(reached|exceeded|habis|tercapai)|(reached|exceeded|melebihi).{0,20}limit|too many requests|unauthorized|insufficient[\s_-]?(credit|balance|funds)|credit.{0,15}(habis|exhausted)|payment required/i
const APIKEY_STRICT_RE = /api[\s_-]?key|x-api-key|invalid[\s_-]?(key|token)|unauthorized/i
const EXTERNAL_RE = /ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|socket hang up|network error|fetch failed|getaddrinfo|timeout|timed out|bad gateway|service unavailable|gateway time-?out|maintenance|cloudflare|status code 5\d\d|is not valid JSON|Unexpected token\s+['"]?<|Unexpected end of JSON|certificate|\bssl\b/i
const EXTERNAL_STRICT_RE = /ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT|socket hang up|fetch failed|getaddrinfo|status code 5\d\d/i
const HTML_RE = /^\s*<(!doctype|html)/i

const EXTERNAL_CODES = new Set([
    'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNABORTED', 'EAI_AGAIN',
    'EHOSTUNREACH', 'ENETUNREACH', 'EPIPE', 'ERR_BAD_RESPONSE', 'ERR_NETWORK',
    'CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
    'ERR_TLS_CERT_ALTNAME_INVALID', 'ABORT_ERR'
])

const CODE_REASON = {
    ENOTFOUND: 'Domain tujuan tidak ditemukan (DNS gagal atau website sudah mati)',
    ECONNREFUSED: 'Koneksi ditolak server tujuan (server down)',
    ETIMEDOUT: 'Server tujuan tidak merespons (timeout)',
    ECONNABORTED: 'Koneksi ke server tujuan dibatalkan (timeout)',
    ECONNRESET: 'Koneksi diputus mendadak oleh server tujuan',
    EAI_AGAIN: 'Gagal mencari alamat server (masalah DNS atau jaringan)',
    EHOSTUNREACH: 'Server tujuan tidak dapat dijangkau',
    ENETUNREACH: 'Jaringan menuju server tujuan tidak dapat dijangkau',
    ERR_BAD_RESPONSE: 'Server tujuan membalas dengan error',
    ERR_NETWORK: 'Gagal terhubung ke jaringan server tujuan',
    CERT_HAS_EXPIRED: 'Sertifikat SSL server tujuan sudah kedaluwarsa',
    DEPTH_ZERO_SELF_SIGNED_CERT: 'Sertifikat SSL server tujuan tidak valid',
    UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'Sertifikat SSL server tujuan tidak valid',
    ERR_TLS_CERT_ALTNAME_INVALID: 'Sertifikat SSL server tujuan tidak cocok dengan domain'
}

const BUG_NAMES = ['TypeError', 'ReferenceError', 'RangeError', 'EvalError', 'URIError']

class HarpsApiError extends Error {
    constructor(category, message, extra = {}) {
        super(message)
        this.name = 'HarpsApiError'
        this.category = category
        this.status = extra.status || null
        this.apiCode = extra.code || (category === CATEGORY.APIKEY ? 'APIKEY_INVALID' : 'SERVER_UNREACHABLE')
        this.url = extra.url || null
    }
}

function ensureDir(dir) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
}

function todayFile() {
    const d = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
    return path.join(LOG_DIR, `error-${d}.log`)
}

function shortRef() {
    return Math.random().toString(16).slice(2, 6).toUpperCase() + Date.now().toString(16).slice(-4).toUpperCase()
}

function formatWaktu(ms) {
    return new Date(ms).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', hour12: false }) + ' WIB'
}

function safeStringify(obj) {
    try {
        return JSON.stringify(obj).slice(0, 300)
    } catch {
        return String(obj).slice(0, 300)
    }
}

function redact(text) {
    if (text === null || text === undefined) return text
    return String(text)
        .replace(/((?:api[_-]?key|apikey|key|token|secret|password|auth|signature|sign)=)[^&\s"')]+/gi, '$1***')
        .replace(/(authorization["']?\s*[:=]\s*["']?(?:bearer\s+)?)[A-Za-z0-9._~+\-\/=]{8,}/gi, '$1***')
}

function pickMessage(data, depth = 0) {
    if (data === null || data === undefined || depth > 3) return ''
    if (typeof data === 'string') return data.trim().slice(0, 300)
    if (typeof data !== 'object') return String(data)
    for (const key of ['message', 'msg', 'error', 'err', 'detail', 'details', 'description', 'reason', 'result']) {
        const v = data[key]
        if (typeof v === 'string' && v.trim()) return v.trim().slice(0, 300)
        if (v && typeof v === 'object') {
            const inner = pickMessage(v, depth + 1)
            if (inner) return inner
        }
    }
    return ''
}

function parseStack(stack) {
    if (!stack) return []
    const frames = []
    for (const raw of String(stack).split('\n')) {
        const line = raw.trim()
        if (!line.startsWith('at ')) continue
        const m = line.match(/^at\s+(?:async\s+)?(?:(.+?)\s+\()?(.+?):(\d+):(\d+)\)?$/)
        if (!m) continue
        let file = m[2]
        if (file.startsWith('file:')) {
            try { file = fileURLToPath(file) } catch { }
        }
        const isLib = /node_modules/.test(file)
        const isNode = file.startsWith('node:') || !/[\\/]/.test(file)
        frames.push({
            fn: m[1] || null,
            file,
            relative: path.isAbsolute(file) ? path.relative(ROOT, file) : file,
            line: Number(m[3]),
            column: Number(m[4]),
            isLib,
            isNode
        })
    }
    return frames
}

function findLocation(frames) {
    if (!frames.length) return { location: null, library: null }
    let library = null
    if (frames[0].isLib) {
        const pkg = frames[0].file.match(/node_modules[\\/](@[^\\/]+[\\/][^\\/]+|[^\\/]+)/)
        library = pkg ? pkg[1].replace(/\\/g, '/') : 'library'
    }
    const own = frames.find(f => !f.isLib && !f.isNode && f.file !== __filename)
    const pick = own || frames[0]
    return {
        library,
        location: { file: pick.relative, line: pick.line, column: pick.column, fn: pick.fn }
    }
}

function analyze(error) {
    const info = {
        category: CATEGORY.INTERNAL,
        reason: '',
        name: null,
        code: null,
        status: null,
        url: null,
        message: '',
        library: null,
        location: null
    }

    if (typeof error === 'string') {
        info.message = error
        if (APIKEY_STRICT_RE.test(error)) {
            info.category = CATEGORY.APIKEY
            info.reason = 'Pesan error menyebut masalah apikey'
        } else if (EXTERNAL_STRICT_RE.test(error)) {
            info.category = CATEGORY.EXTERNAL
            info.reason = 'Pesan error menyebut masalah koneksi ke server tujuan'
        } else {
            info.category = CATEGORY.INTENTIONAL
        }
        return info
    }

    const isObj = error !== null && typeof error === 'object'
    info.name = isObj ? (error.name || error.constructor?.name || 'Object') : typeof error
    info.message = isObj ? (error.message || pickMessage(error) || safeStringify(error)) : String(error)
    info.code = isObj ? (typeof error.code === 'string' ? error.code : (typeof error.cause?.code === 'string' ? error.cause.code : null)) : null
    info.status = isObj ? (Number(error.status ?? error.statusCode ?? error.response?.status) || null) : null
    info.url = isObj ? redact(error.config?.url || error.url || error.response?.config?.url || null) : null

    const stackInfo = findLocation(parseStack(isObj ? error.stack : null))
    info.location = stackInfo.location
    info.library = stackInfo.library

    if (error instanceof HarpsApiError) {
        info.category = error.category
        info.reason = error.message
        info.status = error.status || info.status
        info.code = error.apiCode || info.code
        info.url = redact(error.url) || info.url
        return info
    }

    const body = isObj ? error.response?.data : undefined
    const htmlBody = typeof body === 'string' && HTML_RE.test(body)
    const haystack = `${info.message} ${pickMessage(body)}`
    const s = info.status
    const c = info.code

    if (s === 401 || s === 402 || s === 429) {
        info.category = CATEGORY.APIKEY
        info.reason = s === 429 ? 'Limit atau kuota apikey habis (HTTP 429)' : `Apikey ditolak server API (HTTP ${s})`
    } else if (s === 403) {
        if (!htmlBody && APIKEY_RE.test(haystack)) {
            info.category = CATEGORY.APIKEY
            info.reason = 'Apikey ditolak server API (HTTP 403)'
        } else {
            info.category = CATEGORY.EXTERNAL
            info.reason = 'Akses ke server tujuan ditolak atau diblokir (HTTP 403)'
        }
    } else if (s && s >= 500) {
        info.category = CATEGORY.EXTERNAL
        info.reason = `Server tujuan membalas error (HTTP ${s}), kemungkinan down atau maintenance`
    } else if (s === 404 || s === 408 || s === 410) {
        info.category = CATEGORY.EXTERNAL
        info.reason = `Link atau endpoint tidak dapat diakses (HTTP ${s})`
    } else if (s && s >= 400) {
        info.category = APIKEY_RE.test(haystack) ? CATEGORY.APIKEY : CATEGORY.EXTERNAL
        info.reason = info.category === CATEGORY.APIKEY ? `Apikey bermasalah (HTTP ${s})` : `Server API menolak permintaan (HTTP ${s})`
    } else if (c && (EXTERNAL_CODES.has(c) || c.startsWith('UND_ERR'))) {
        info.category = CATEGORY.EXTERNAL
        info.reason = CODE_REASON[c] || 'Gagal terhubung ke server tujuan'
    } else if (BUG_NAMES.includes(info.name) && !/fetch failed/i.test(info.message)) {
        info.category = CATEGORY.INTERNAL
        info.reason = `${info.name} pada eksekusi kode`
    } else if (APIKEY_RE.test(haystack)) {
        info.category = CATEGORY.APIKEY
        info.reason = 'Pesan error menyebut masalah apikey, kuota, atau limit'
    } else if (EXTERNAL_RE.test(haystack)) {
        info.category = CATEGORY.EXTERNAL
        info.reason = htmlBody || /Unexpected token\s+['"]?<|is not valid JSON/i.test(haystack)
            ? 'Server membalas halaman HTML atau data rusak, bukan JSON (website down atau diblokir)'
            : 'Gagal terhubung ke server tujuan'
    } else {
        info.category = CATEGORY.INTERNAL
        info.reason = `${info.name || 'Error'} pada eksekusi kode`
    }

    return info
}

class HarpsErrorEngine {
    constructor() {
        this._recent = []
        this._listeners = []
        this._writeQueue = Promise.resolve()
        ensureDir(LOG_DIR)
        this._rotateOldLogs()
    }

    _rotateOldLogs() {
        try {
            const cutoff = Date.now() - MAX_LOG_AGE_DAYS * 86400000
            for (const file of fs.readdirSync(LOG_DIR)) {
                const full = path.join(LOG_DIR, file)
                if (fs.statSync(full).mtimeMs < cutoff) fs.unlinkSync(full)
            }
        } catch { }
    }

    _isIntentional(error) {
        return analyze(error).category === CATEGORY.INTENTIONAL
    }

    report(error, context = {}) {
        const info = analyze(error)
        const intentional = info.category === CATEGORY.INTENTIONAL
        const ref = shortRef()
        const at = Date.now()
        const isObj = error !== null && typeof error === 'object'

        const entry = {
            ref,
            at,
            time: formatWaktu(at),
            intentional,
            category: info.category,
            reason: info.reason || null,
            errorName: info.name,
            errorCode: info.code,
            status: info.status,
            url: info.url,
            plugin: context.plugin || null,
            command: context.command || null,
            sender: context.sender || null,
            chat: context.chat || null,
            isGroup: !!context.isGroup,
            file: info.location ? info.location.file : null,
            line: info.location ? info.location.line : null,
            column: info.location ? info.location.column : null,
            fn: info.location ? info.location.fn : null,
            library: info.library,
            message: redact(info.message),
            stack: intentional ? null : redact(isObj ? (error.stack || null) : null)
        }

        this._recent.unshift(entry)
        if (this._recent.length > MAX_RECENT) this._recent.length = MAX_RECENT

        if (!intentional) {
            const lokasi = entry.file ? `${entry.file}:${entry.line}:${entry.column}${entry.fn ? ` (${entry.fn})` : ''}` : 'tidak terdeteksi'
            console.error(
                `[ERROR #${ref}] kategori=${entry.category} jenis=${entry.errorName || '-'} kode=${entry.status || entry.errorCode || '-'}` +
                ` plugin=${entry.plugin || '-'} command=${entry.command || '-'} sender=${entry.sender || '-'}\n` +
                `  lokasi : ${lokasi}${entry.library ? ` | terjadi di dalam library ${entry.library}` : ''}\n` +
                `  sebab  : ${entry.reason || '-'}\n` +
                `  pesan  : ${entry.message}\n` +
                `${entry.stack || ''}`
            )
            this._writeToFile(entry)
            for (const fn of this._listeners) {
                try { fn(entry) } catch { }
            }
        }

        return { ref, intentional, category: entry.category, entry }
    }

    onReport(fn) {
        if (typeof fn !== 'function') return () => { }
        this._listeners.push(fn)
        return () => {
            const i = this._listeners.indexOf(fn)
            if (i > -1) this._listeners.splice(i, 1)
        }
    }

    _writeToFile(entry) {
        const line = JSON.stringify(entry) + '\n'
        this._writeQueue = this._writeQueue
            .then(() => fs.promises.appendFile(todayFile(), line))
            .catch(e => console.error('[HarpsErrorEngine] Gagal tulis log:', e.message))
    }

    formatUserMessage(error, ref, entry) {
        const e = entry || (ref ? this.findByRef(ref) : null)
        const category = e ? e.category : analyze(error).category
        if (category === CATEGORY.INTENTIONAL) return typeof error === 'string' ? error : String(error?.message || error)
        const kode = e ? (e.status ? `HTTP ${e.status}` : (e.errorCode || e.errorName || 'UNKNOWN')) : 'UNKNOWN'
        return `${USER_TEXT[category]}\n\n🔖 Kode Referensi : *#${ref}*\n📌 Kode Error : ${kode}`
    }

    formatOwnerReport(entry) {
        if (!entry) return ''
        const kode = entry.status ? `HTTP ${entry.status}` : (entry.errorCode || '-')
        const lokasi = entry.file
            ? `${entry.file} (baris ${entry.line}, kolom ${entry.column})`
            : 'tidak terdeteksi (error tanpa stack)'
        const rows = [
            `🛠️ *LAPORAN ERROR #${entry.ref}*`,
            '',
            `• Jenis Masalah : ${CATEGORY_LABEL[entry.category] || entry.category}`,
            `• Nama Error : ${entry.errorName || '-'}`,
            `• Kode Error : ${kode}`,
            `• File Bug : ${lokasi}`
        ]
        if (entry.fn) rows.push(`• Fungsi : ${entry.fn}`)
        if (entry.library) rows.push(`• Dalam Library : ${entry.library}`)
        if (entry.plugin) rows.push(`• Plugin : ${entry.plugin}`)
        if (entry.command) rows.push(`• Command : ${entry.command}`)
        if (entry.url) rows.push(`• URL : ${entry.url}`)
        rows.push(`• Penyebab : ${entry.reason || '-'}`)
        rows.push(`• Pesan : ${String(entry.message).slice(0, 300)}`)
        rows.push(`• Waktu : ${entry.time}`)
        rows.push('', '📁 Detail lengkap tersimpan di action/error-logs')
        return rows.join('\n')
    }

    handle(error, context = {}) {
        const { ref, intentional, category, entry } = this.report(error, context)
        const userMessage = this.formatUserMessage(error, ref, entry)
        const ownerMessage = intentional ? '' : this.formatOwnerReport(entry)
        return {
            ref,
            intentional,
            category,
            entry,
            ownerMessage,
            userMessage: context.isOwner && ownerMessage ? `${userMessage}\n\n${ownerMessage}` : userMessage
        }
    }

    inspectResponse(data, meta = {}) {
        const ok = { ok: true }
        const fail = (category, reason, status) => ({
            ok: false,
            category,
            reason,
            status: status || meta.status || null,
            url: meta.url || null
        })

        if (data === undefined || data === null || data === '') {
            return fail(CATEGORY.EXTERNAL, 'Server membalas kosong tanpa data (kemungkinan down)')
        }

        let body = data
        if (typeof body === 'string') {
            const t = body.trim()
            if (HTML_RE.test(t)) {
                return fail(CATEGORY.EXTERNAL, 'Server membalas halaman HTML, bukan JSON (website down, maintenance, atau diblokir)')
            }
            if (!/^[{\[]/.test(t)) return ok
            try {
                body = JSON.parse(t)
            } catch {
                return fail(CATEGORY.EXTERNAL, 'Balasan server bukan JSON yang valid (kemungkinan server bermasalah)')
            }
        }

        if (typeof body !== 'object' || Array.isArray(body) || Buffer.isBuffer(body)) return ok

        const num = [body.status, body.code, body.statusCode].map(Number).find(n => n >= 400 && n < 600)
        const textStatus = String(body.status ?? '').toLowerCase()
        const flagged =
            body.status === false ||
            body.success === false ||
            body.ok === false ||
            body.error === true ||
            ['error', 'fail', 'failed', 'false'].includes(textStatus) ||
            num !== undefined

        if (!flagged) return ok

        const message = pickMessage(body)
        const status = num || meta.status

        if ([401, 402, 429].includes(status) || APIKEY_RE.test(message)) {
            return fail(CATEGORY.APIKEY, message ? `API menolak apikey: ${message}` : `API menolak apikey (HTTP ${status})`, status)
        }
        if ((status && status >= 500) || EXTERNAL_RE.test(message)) {
            return fail(CATEGORY.EXTERNAL, message ? `Server API bermasalah: ${message}` : `Server API membalas error (HTTP ${status})`, status)
        }
        return fail(
            CATEGORY.EXTERNAL,
            message ? `API mengembalikan status gagal: ${message}` : 'API mengembalikan status gagal (status: false)',
            status
        )
    }

    ensure(data, meta = {}) {
        const r = this.inspectResponse(data, meta)
        if (!r.ok) throw new HarpsApiError(r.category, r.reason, { status: r.status, url: r.url })
        return data
    }

    validateApiKey(value, label = 'APIKEY') {
        const v = typeof value === 'string' ? value : ''
        let problem = null
        if (!v.trim()) problem = `${label} kosong atau belum diisi`
        else if (v !== v.trim()) problem = `${label} mengandung spasi di awal atau akhir (salah ketik)`
        else if (/\s/.test(v)) problem = `${label} mengandung spasi di tengah (salah ketik)`
        else if (/^["'`]|["'`]$/.test(v)) problem = `${label} mengandung tanda kutip yang ikut terketik`
        else if (/^(your[_-]?api|your[_-]?key|isi[_-]?apikey|masukkan|apikey[_-]?here|xxxx|changeme|undefined|null)/i.test(v)) problem = `${label} masih berisi teks contoh, belum diganti apikey asli`
        else if (v.length < 6) problem = `${label} terlalu pendek, kemungkinan salah ketik`
        if (problem) throw new HarpsApiError(CATEGORY.APIKEY, problem, { code: 'APIKEY_FORMAT_INVALID' })
        return v
    }

    getRecent(limit = 10, category = null) {
        return this._recent
            .filter(e => !e.intentional && (!category || e.category === category))
            .slice(0, limit)
    }

    findByRef(ref) {
        const key = String(ref || '').replace('#', '').toUpperCase()
        return key ? (this._recent.find(e => e.ref === key) || null) : null
    }
}

let _instance = null
function getErrorEngine() {
    if (!_instance) _instance = new HarpsErrorEngine()
    return _instance
}

module.exports = { HarpsErrorEngine, HarpsApiError, getErrorEngine, CATEGORY }
