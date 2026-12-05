/*
 * lib/Harps-Manager_Enggine.js
 * Engine manajemen terpusat Harps.
 *
 * Satu pintu untuk mengatur:
 *  1. OWNER    : daftar, tambah, hapus (bot utama dan per jadibot), dengan pengaman
 *                owner utama dan owner terakhir.
 *  2. GRUP     : daftar, info, ban, unban, atur fitur aktif, keluar, peringkat
 *                aktivitas, dan grup basi yang botnya sudah tidak di dalamnya.
 *  3. JADIBOT  : daftar, info, start, stop, hapus, ganti paket, tambah token, dan
 *                pemeriksaan sesi bermasalah.
 *  4. AKTIVITAS: semua kejadian penting tercatat (log harian + memori), termasuk
 *                setiap error dari Harps-Error_Enggine.
 *  5. KESEHATAN KODE: memindai semua file proyek untuk syntax error, file kosong,
 *                JSON rusak, require yang putus, paket npm yang belum terpasang, plugin
 *                yang ada di disk tapi gagal dimuat, dan file yang hilang atau berubah
 *                dibanding baseline. Bisa berjalan otomatis dan mengabari owner.
 */

const fs = require('fs')
const path = require('path')
const vm = require('vm')
const crypto = require('crypto')
const Module = require('module')
const { getErrorEngine } = require('./Harps-Error_Enggine')

const ROOT = path.join(__dirname, '..')
const DATA_DIR = path.join(ROOT, 'action', 'manager')
const ACTIVITY_DIR = path.join(ROOT, 'action', 'activity-logs')
const DATABASE_DIR = path.join(ROOT, 'database')
const PLUGINS_DIR = path.join(ROOT, 'plugins')
const BASELINE_FILE = path.join(DATA_DIR, 'code-baseline.json')
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json')

const MAX_RECENT = 300
const MAX_LOG_AGE_DAYS = 14
const MAX_CODE_BYTES = 5 * 1024 * 1024
const MAX_DATA_BYTES = 20 * 1024 * 1024
const SKIP_DIRS = new Set(['node_modules', 'action', 'database', 'tmp', 'temp', 'session', 'sessions', 'auth', 'logs', 'media', 'image', 'images', 'assets'])
const WRAP_HEAD = '(function (exports, require, module, __filename, __dirname) { '
const WRAP_TAIL = '\n});'
const REQUIRE_RE = /\brequire\(\s*(['"`])([^'"`\n]+)\1\s*\)/g
const BUILTINS = new Set(Module.builtinModules)

const normalize = n => String(n || '').split(':')[0].replace(/[^0-9]/g, '')
const toJid = n => `${normalize(n)}@s.whatsapp.net`
const shortJid = j => String(j || '').split('@')[0]
const cut = (t, n = 110) => (String(t).length > n ? String(t).slice(0, n - 1) + '…' : String(t))

function lazy(file) {
    let mod = null
    return () => (mod = mod || require(file))
}

const JA = lazy('./jadibot/jadibotAccess')
const perBot = lazy('./jadibot/perBotConfig')
const ownerCfg = lazy('./ownerConfig')
const groupsLib = lazy('./groups')

function ensureDir(dir) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
}

function readJson(file, fallback = null) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch {
        return fallback
    }
}

function writeJsonAtomic(file, data) {
    ensureDir(path.dirname(file))
    const tmp = file + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2))
    fs.renameSync(tmp, file)
}

function waktu(ms) {
    return new Date(ms).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', hour12: false }) + ' WIB'
}

function ago(ms) {
    const s = Math.max(0, Math.floor((Date.now() - ms) / 1000))
    if (s < 60) return `${s} dtk lalu`
    if (s < 3600) return `${Math.floor(s / 60)} mnt lalu`
    if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`
    return `${Math.floor(s / 86400)} hari lalu`
}

function durasi(sec) {
    const d = Math.floor(sec / 86400)
    const h = Math.floor((sec % 86400) / 3600)
    const m = Math.floor((sec % 3600) / 60)
    return [d ? `${d}h` : '', h ? `${h}j` : '', `${m}m`].filter(Boolean).join(' ')
}

function dayFile(ms = Date.now()) {
    const d = new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
    return path.join(ACTIVITY_DIR, `activity-${d}.log`)
}

class ActivityLog {
    constructor() {
        this.recent = []
        this.listeners = []
        this.counter = 0
        this.queue = Promise.resolve()
        ensureDir(ACTIVITY_DIR)
        this.rotate()
        this.hydrate()
    }

    rotate() {
        try {
            const cutoff = Date.now() - MAX_LOG_AGE_DAYS * 86400000
            for (const f of fs.readdirSync(ACTIVITY_DIR)) {
                const full = path.join(ACTIVITY_DIR, f)
                if (fs.statSync(full).mtimeMs < cutoff) fs.unlinkSync(full)
            }
        } catch { }
    }

    hydrate() {
        try {
            const lines = fs.readFileSync(dayFile(), 'utf8').split('\n').filter(Boolean).slice(-MAX_RECENT)
            for (const l of lines) {
                try { this.recent.unshift(JSON.parse(l)) } catch { }
            }
            this.counter = this.recent.reduce((a, e) => Math.max(a, e.id || 0), 0)
        } catch { }
    }

    log(type, action, detail = {}, actor = null) {
        let safe = detail
        try { JSON.stringify(detail) } catch { safe = { note: String(detail) } }
        const entry = { id: ++this.counter, at: Date.now(), type, action, actor: actor ? shortJid(actor) : null, detail: safe }
        entry.time = waktu(entry.at)
        this.recent.unshift(entry)
        if (this.recent.length > MAX_RECENT) this.recent.length = MAX_RECENT
        const line = JSON.stringify(entry) + '\n'
        this.queue = this.queue
            .then(() => fs.promises.appendFile(dayFile(entry.at), line))
            .catch(e => console.error('[Manager] Gagal tulis log aktivitas:', e.message))
        for (const fn of this.listeners) {
            try { fn(entry) } catch { }
        }
        return entry
    }

    on(fn) {
        if (typeof fn === 'function') this.listeners.push(fn)
    }

    list(limit = 15, type = null, sinceMs = 0) {
        return this.recent.filter(e => (!type || e.type === type) && e.at >= sinceMs).slice(0, limit)
    }

    counts(sinceMs = 0) {
        const out = {}
        for (const e of this.recent) if (e.at >= sinceMs) out[e.type] = (out[e.type] || 0) + 1
        return out
    }

    hotspots(limit = 8, sinceMs = 0) {
        const map = new Map()
        for (const e of this.recent) {
            if (e.type !== 'error' || e.at < sinceMs) continue
            const d = e.detail || {}
            const key = d.file || d.plugin || '(lokasi tidak terdeteksi)'
            const row = map.get(key) || { file: key, count: 0, last: 0, lastRef: null, lastMessage: '', categories: {} }
            row.count++
            if (e.at > row.last) {
                row.last = e.at
                row.lastRef = d.ref || null
                row.lastMessage = d.message || ''
            }
            row.categories[e.action] = (row.categories[e.action] || 0) + 1
            map.set(key, row)
        }
        return [...map.values()].sort((a, b) => b.count - a.count || b.last - a.last).slice(0, limit)
    }
}

function walkFiles(dir, out = []) {
    let ents
    try { ents = fs.readdirSync(dir, { withFileTypes: true }) } catch { return out }
    ents.sort((a, b) => a.name.localeCompare(b.name))
    for (const e of ents) {
        if (e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue
        const abs = path.join(dir, e.name)
        if (e.isDirectory()) walkFiles(abs, out)
        else if (e.isFile() && /\.(js|cjs|json)$/i.test(e.name)) {
            out.push({ abs, rel: path.relative(ROOT, abs).split(path.sep).join('/'), ext: path.extname(e.name).toLowerCase() })
        }
    }
    return out
}

function walkData(dir, out = []) {
    let ents
    try { ents = fs.readdirSync(dir, { withFileTypes: true }) } catch { return out }
    for (const e of ents) {
        if (e.name.startsWith('.')) continue
        const abs = path.join(dir, e.name)
        if (e.isDirectory()) walkData(abs, out)
        else if (e.isFile() && /\.json$/i.test(e.name)) {
            out.push({ abs, rel: path.relative(ROOT, abs).split(path.sep).join('/') })
        }
    }
    return out
}

function checkSyntax(src, file) {
    const code = src.replace(/^#!.*/, '')
    try {
        new vm.Script(WRAP_HEAD + code + WRAP_TAIL, { filename: file })
        return null
    } catch (e) {
        if (!e || e.name !== 'SyntaxError') return null
        const m = String(e.stack || '').match(/^.*:(\d+)$/m)
        return { message: e.message, line: m ? Number(m[1]) : null }
    }
}

function maskComments(src) {
    const REGEX_AFTER = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'void', 'delete', 'throw', 'new', 'yield', 'await'])
    const n = src.length
    let out = ''
    let i = 0
    let prev = ''
    let word = ''
    let lastWord = ''
    const blank = t => t.replace(/[^\n\r]/g, ' ')
    while (i < n) {
        const c = src[i]
        const d = src[i + 1]
        if (/[A-Za-z0-9_$]/.test(c)) {
            word += c
            prev = c
            out += c
            i++
            continue
        }
        if (word) {
            lastWord = word
            word = ''
        }
        if (c === '/' && d === '/') {
            let j = src.indexOf('\n', i)
            if (j === -1) j = n
            out += blank(src.slice(i, j))
            i = j
        } else if (c === '/' && d === '*') {
            let j = src.indexOf('*/', i + 2)
            j = j === -1 ? n : j + 2
            out += blank(src.slice(i, j))
            i = j
        } else if (c === '"' || c === "'" || c === '`') {
            let j = i + 1
            while (j < n && src[j] !== c && !(c !== '`' && src[j] === '\n')) j += src[j] === '\\' ? 2 : 1
            j = Math.min(j + 1, n)
            out += src.slice(i, j)
            i = j
            prev = c
        } else if (c === '/' && (prev === '' || '(,=:[!&|?{};+-*%<>~^'.includes(prev) || REGEX_AFTER.has(lastWord) && /[A-Za-z0-9_$]/.test(prev))) {
            let j = i + 1
            let inClass = false
            while (j < n && src[j] !== '\n') {
                if (src[j] === '\\') { j += 2; continue }
                if (src[j] === '[') inClass = true
                else if (src[j] === ']') inClass = false
                else if (src[j] === '/' && !inClass) break
                j++
            }
            j = Math.min(j + 1, n)
            out += src.slice(i, j)
            i = j
            prev = ')'
        } else {
            out += c
            if (!/\s/.test(c)) prev = c
            i++
        }
    }
    return out
}

function existsAsModule(base) {
    const candidates = [base, base + '.js', base + '.json', base + '.cjs', base + '.node', path.join(base, 'index.js'), path.join(base, 'index.json'), path.join(base, 'package.json')]
    return candidates.some(c => {
        try { return fs.statSync(c).isFile() } catch { return false }
    })
}

function packageName(spec) {
    return spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]
}

function issueSig(i) {
    return `${i.file}|${i.kind}|${i.line || 0}|${i.message}`
}

class HarpsManager {
    constructor() {
        ensureDir(DATA_DIR)
        this.activity = new ActivityLog()
        this.settings = readJson(SETTINGS_FILE, {}) || {}
        this.bootAt = Date.now()
        this._lastScan = null
        this._lastGroupList = []
        this._monitor = null
        this._notified = new Set()
        this._prevSig = new Set()
        this._hookErrorEngine()
    }

    _hookErrorEngine() {
        const engine = getErrorEngine()
        if (engine.__managerHooked) return
        engine.__managerHooked = true
        engine.onReport(entry => {
            this.activity.log('error', entry.category, {
                ref: entry.ref,
                file: entry.file ? `${entry.file}:${entry.line}` : null,
                plugin: entry.plugin,
                command: entry.command,
                code: entry.status || entry.errorCode || entry.errorName,
                message: cut(entry.message, 160)
            }, entry.sender)
        })
    }

    saveSetting(key, value) {
        this.settings[key] = value
        writeJsonAtomic(SETTINGS_FILE, this.settings)
    }

    botNumberOf(conn) {
        return normalize(conn?.user?.jid || conn?.user?.id || '')
    }

    pickNumber(m, args = []) {
        const fromTag = (m?.mentionedJid || [])[0]
        if (fromTag) return normalize(fromTag)
        if (m?.quoted?.sender) return normalize(m.quoted.sender)
        return normalize(args.join(''))
    }

    reply(conn, m, text, mentions = []) {
        return conn.sendMessage(m.chat, { text, mentions }, { quoted: m })
    }

    ownerList(botNumber) {
        const pb = perBot()
        const main = pb.isMainBotNumber(botNumber)
        if (main) {
            // bot utama: daftar owner = global.owner (diisi dari config.js oleh Browser.js)
            const owners = (Array.isArray(global.owner) ? global.owner : []).map(normalize).filter(Boolean)
            return { scope: 'utama', primary: normalize(global.numberowner) || null, owners }
        }
        const conf = pb.readBotConfig(botNumber)
        const owners = (Array.isArray(conf.owner) ? conf.owner : []).map(normalize).filter(Boolean)
        return { scope: normalize(botNumber), primary: null, owners }
    }

    ownerAdd(num, botNumber, actor) {
        const n = ownerCfg().addOwner(num, botNumber)
        this.activity.log('owner', 'tambah-owner', { number: n, bot: this.ownerList(botNumber).scope }, actor)
        return n
    }

    ownerRemove(num, botNumber, actor) {
        const n = normalize(num)
        if (!n) throw 'Nomor tidak valid!'
        const info = this.ownerList(botNumber)
        if (info.primary && info.primary === n) throw 'Owner utama (numberowner) tidak boleh dihapus.'
        if (info.owners.includes(n) && info.owners.length <= 1) throw 'Tidak bisa menghapus owner terakhir, nanti bot tidak punya owner.'
        ownerCfg().delOwner(num, botNumber)
        this.activity.log('owner', 'hapus-owner', { number: n, bot: info.scope }, actor)
        return n
    }

    groupData(jid) {
        if (!global.db || !global.db.data) throw new Error('global.db belum siap')
        const chats = global.db.data.chats || (global.db.data.chats = {})
        if (typeof chats[jid] !== 'object' || chats[jid] === null) chats[jid] = {}
        return chats[jid]
    }

    resolveGroup(arg, currentChat) {
        const a = String(arg || '').trim()
        if (/^\d{1,3}$/.test(a) && this._lastGroupList[Number(a) - 1]) return this._lastGroupList[Number(a) - 1].jid
        if (/@g\.us$/.test(a)) return a
        if (String(currentChat || '').endsWith('@g.us') && !a) return currentChat
        throw 'Sebutkan nomor urut dari daftar grup, atau jid grup (xxx@g.us). Jalankan *list* dulu kalau belum.'
    }

    async groupList(conn) {
        const all = await conn.groupFetchAllParticipating()
        const chats = (global.db && global.db.data && global.db.data.chats) || {}
        const rows = Object.values(all).map(g => {
            const c = chats[g.id] || {}
            return {
                jid: g.id,
                subject: g.subject || '(tanpa nama)',
                size: (g.participants || []).length,
                banned: !!c.isBanned,
                requestToday: Number(c.requestToday) || 0,
                requestTotal: Number(c.requestTotal) || 0,
                features: Array.isArray(c.activeFitur) && c.activeFitur.length ? c.activeFitur : ['all']
            }
        }).sort((a, b) => b.requestToday - a.requestToday || b.size - a.size)
        this._lastGroupList = rows
        return rows
    }

    async groupInfo(conn, jid) {
        const c = this.groupData(jid)
        let meta = null
        try { meta = await conn.groupMetadata(jid) } catch { }
        const admins = meta ? (meta.participants || []).filter(p => p.admin).length : null
        return {
            jid,
            subject: meta ? meta.subject : '(tidak bisa dibaca, bot mungkin sudah keluar)',
            size: meta ? (meta.participants || []).length : null,
            admins,
            banned: !!c.isBanned,
            banInfo: c.banInfo || null,
            features: Array.isArray(c.activeFitur) && c.activeFitur.length ? c.activeFitur : ['all'],
            requestToday: Number(c.requestToday) || 0,
            requestTotal: Number(c.requestTotal) || 0
        }
    }

    groupBan(jid, reason, actor) {
        const c = this.groupData(jid)
        if (c.isBanned) throw 'Grup ini sudah dalam status ban.'
        c.isBanned = true
        c.banInfo = { by: shortJid(actor), at: Date.now(), reason: reason || 'Tanpa alasan' }
        this.activity.log('group', 'ban-grup', { jid, reason: c.banInfo.reason }, actor)
        return c.banInfo
    }

    groupUnban(jid, actor) {
        const c = this.groupData(jid)
        if (!c.isBanned) throw 'Grup ini tidak sedang di-ban.'
        c.isBanned = false
        delete c.banInfo
        this.activity.log('group', 'unban-grup', { jid }, actor)
    }

    groupSetFeatures(jid, tags, actor) {
        const clean = [...new Set((tags || []).map(t => String(t).toLowerCase().trim()).filter(Boolean))]
        const c = this.groupData(jid)
        c.activeFitur = clean.length && !clean.includes('all') ? clean : ['all']
        this.activity.log('group', 'atur-fitur', { jid, features: c.activeFitur }, actor)
        return c.activeFitur
    }

    async groupLeave(conn, jid, actor) {
        await conn.groupLeave(jid)
        this.activity.log('group', 'keluar-grup', { jid }, actor)
    }

    groupTop(jid, limit = 10) {
        try {
            const rows = groupsLib().getGroupLeaderboard(jid, limit)
            if (rows && rows.length) return rows.map(r => ({ jid: r.jid, today: r.todayCount }))
        } catch { }
        const memgc = this.groupData(jid).memgc || {}
        return Object.entries(memgc)
            .map(([j, v]) => ({ jid: j, today: Number(v && (v.requestToday ?? v.command)) || 0 }))
            .filter(r => r.today > 0)
            .sort((a, b) => b.today - a.today)
            .slice(0, limit)
    }

    async groupStale(conn) {
        const all = await conn.groupFetchAllParticipating()
        const chats = (global.db && global.db.data && global.db.data.chats) || {}
        return Object.keys(chats).filter(j => j.endsWith('@g.us') && !all[j])
    }

    // ---------------------------------------------------------------
    // MENU: aturan tampil/sembunyi command di menu diatur DI SINI (bukan di menu.js).
    // menu.js cukup memanggil getManager().menuPlugins(conn).
    // Aturan:
    //  - plugin disabled tidak tampil
    //  - sesi Jadibot: command bertanda handler.noJadibot (addsewa, exec, restart, setprefix, dst)
    //    disembunyikan di SEMUA menu, dan sisanya dicek lewat resolveAccess (paket trial/premium)
    //  - bot utama: semua plugin aktif tampil
    // ---------------------------------------------------------------
    menuPlugins(conn) {
        const jadibot = conn && conn.jadibot ? conn.jadibot : null
        const j = jadibot ? JA() : null
        return Object.values(global.plugins || {}).filter(plugin => {
            if (!plugin || plugin.disabled) return false
            if (!jadibot) return true
            if (j.isBlockedForJadibot(plugin)) return false
            return j.resolveAccess(jadibot.type, plugin).allowed
        })
    }

    /** Daftar plugin (nama file + command) yang diblokir untuk Jadibot, buat audit cepat. */
    jadibotBlocked() {
        return Object.entries(global.plugins || {})
            .filter(([, plugin]) => plugin && plugin.noJadibot === true)
            .map(([file, plugin]) => ({
                file,
                help: Array.isArray(plugin.help) ? plugin.help : [plugin.help].filter(Boolean)
            }))
    }

    jadibotList() {
        const j = JA()
        return j.listSessions().map(s => ({ ...s, problem: this.jadibotProblem(s) }))
    }

    jadibotProblem(s) {
        if (['logged_out', 'expired', 'error', 'failed'].includes(s.status)) return `status ${s.status}`
        if (s.error) return cut(s.error, 60)
        if (s.retry >= 3) return `gagal sambung ${s.retry}x`
        if (s.stats && s.stats.errors >= 5) return `${s.stats.errors} error pesan`
        return null
    }

    jadibotInfo(number) {
        const j = JA()
        const n = j.normalizeNumber(number)
        const view = j.listSessions().find(s => s.number === n)
        if (!view) throw 'Jadibot dengan nomor itu tidak ditemukan.'
        const owners = perBot().readBotConfig(n).owner || []
        return { ...view, problem: this.jadibotProblem(view), botOwners: owners.map(normalize) }
    }

    async jadibotStop(number, actor) {
        const j = JA()
        const n = j.normalizeNumber(number)
        const ok = await j.stopSession(n, { status: 'stopped', reason: 'Dihentikan owner' })
        if (!ok) throw 'Sesi jadibot itu sedang tidak berjalan.'
        this.activity.log('jadibot', 'stop', { number: n }, actor)
    }

    async jadibotStart(number, actor) {
        const j = JA()
        const n = j.normalizeNumber(number)
        const bot = j.getBot(j.readDb(j.DB_PATH), n)
        if (!bot) throw 'Jadibot dengan nomor itu tidak ditemukan di database.'
        await j.startSession({ number: n, method: 'resume', type: bot.type, owner: bot.owner })
        this.activity.log('jadibot', 'start', { number: n }, actor)
    }

    async jadibotRemove(number, { purgeConfig = false } = {}, actor) {
        const j = JA()
        const n = j.normalizeNumber(number)
        if (normalize(global.conn && global.conn.user && global.conn.user.jid) === n) throw 'Itu nomor bot utama, tidak bisa dihapus lewat sini.'
        await j.deleteSession(n)
        if (purgeConfig) perBot().deleteBotConfig(n)
        this.activity.log('jadibot', 'hapus', { number: n, purgeConfig }, actor)
    }

    jadibotPlan(number, type, tokens, actor) {
        const j = JA()
        const n = j.normalizeNumber(number)
        if (!['trial', 'prem'].includes(type)) throw 'Paket harus *trial* atau *prem*.'
        const ok = j.setSessionPlan(n, { type, tokens: tokens == null || tokens === '' ? undefined : Number(tokens) })
        if (!ok) throw 'Jadibot dengan nomor itu tidak ditemukan.'
        this.activity.log('jadibot', 'ganti-paket', { number: n, type, tokens: tokens ?? null }, actor)
    }

    jadibotAddTokens(number, amount, actor) {
        const j = JA()
        const n = j.normalizeNumber(number)
        const amt = Number(amount)
        if (!Number.isFinite(amt) || amt === 0) throw 'Jumlah token tidak valid (contoh: 100 atau -50).'
        j.createDatabase(j.DB_PATH)
        const db = j.readDb(j.DB_PATH)
        const bot = j.getBot(db, n)
        if (!bot) throw 'Jadibot dengan nomor itu tidak ditemukan.'
        const next = Math.max(0, Number(bot.tokenBalance || 0) + amt)
        j.upsertBot(db, n, { tokenBalance: next })
        j.writeDb(j.DB_PATH, db)
        const live = j.getSession(n)
        if (live && live.sock && live.sock.jadibot) live.sock.jadibot.tokenBalance = next
        this.activity.log('jadibot', 'ubah-token', { number: n, delta: amt, balance: next }, actor)
        return next
    }

    async scanCode() {
        const t0 = Date.now()
        const files = walkFiles(ROOT)
        const issues = []
        const manifest = {}
        const pluginKeys = global.plugins && typeof global.plugins === 'object' ? new Set(Object.keys(global.plugins)) : null
        const pluginBases = new Set(files.filter(f => f.rel.startsWith('plugins/')).map(f => path.basename(f.rel)))
        const hasModules = fs.existsSync(path.join(ROOT, 'node_modules'))
        const rootRequire = Module.createRequire(path.join(ROOT, 'package.json'))
        const pkgCache = new Map()
        const hasPackage = name => {
            if (pkgCache.has(name)) return pkgCache.get(name)
            let ok = false
            try { rootRequire.resolve(name + '/package.json'); ok = true } catch {
                try { rootRequire.resolve(name); ok = true } catch { ok = false }
            }
            pkgCache.set(name, ok)
            return ok
        }
        const totals = { files: 0, js: 0, json: 0, data: 0, healthy: 0, errors: 0, warnings: 0, depsChecked: hasModules }
        const push = (file, severity, kind, message, line = null, scope = 'code') => issues.push({ file, severity, kind, message, line, scope })

        let i = 0
        for (const f of files) {
            if (++i % 40 === 0) await new Promise(r => setImmediate(r))
            totals.files++
            const before = issues.length
            let buf
            let justChanged = false
            try {
                const st = fs.statSync(f.abs)
                if (st.size > MAX_CODE_BYTES) continue
                justChanged = Date.now() - st.mtimeMs < 60000
                buf = fs.readFileSync(f.abs)
            } catch (e) {
                push(f.rel, 'error', 'unreadable', `Tidak bisa dibaca (${e.code || e.message})`)
                continue
            }
            manifest[f.rel] = { hash: crypto.createHash('sha1').update(buf).digest('hex'), size: buf.length }

            if (f.ext === '.json') {
                totals.json++
                if (!buf.length) push(f.rel, 'error', 'empty', 'File JSON kosong (0 byte)')
                else {
                    try { JSON.parse(buf.toString('utf8').replace(/^\uFEFF/, '')) } catch (e) { push(f.rel, 'error', 'json-invalid', cut(e.message)) }
                }
            } else {
                totals.js++
                let src = buf.toString('utf8')
                if (src.charCodeAt(0) === 0xFEFF) src = src.slice(1)
                if (!buf.length) push(f.rel, 'error', 'empty', 'File kosong (0 byte)')
                else {
                    const syn = checkSyntax(src, f.abs)
                    if (syn) {
                        const esm = /Cannot use import statement|Unexpected token 'export'|import\.meta/.test(syn.message)
                        push(f.rel, esm ? 'warning' : 'error', esm ? 'esm' : 'syntax', cut(esm ? 'Memakai sintaks ESM (import/export), tidak cocok untuk require()' : syn.message), syn.line)
                    } else {
                        const masked = maskComments(src)
                        REQUIRE_RE.lastIndex = 0
                        let m
                        const seen = new Set()
                        while ((m = REQUIRE_RE.exec(masked))) {
                            const spec = m[2]
                            if (spec.startsWith('node:') || seen.has(spec)) continue
                            seen.add(spec)
                            const line = masked.slice(0, m.index).split('\n').length
                            const optional = /try\s*\{[^}]{0,300}$/.test(masked.slice(Math.max(0, m.index - 300), m.index))
                            const sev = optional ? 'warning' : 'error'
                            if (/^\.{1,2}([\\/]|$)/.test(spec)) {
                                const bases = [path.resolve(path.dirname(f.abs), spec)]
                                if (f.rel.startsWith('plugins/')) bases.push(path.resolve(PLUGINS_DIR, spec))
                                const found = bases.some(existsAsModule) || (f.rel.startsWith('plugins/') && (pluginBases.has(path.basename(spec)) || pluginBases.has(path.basename(spec) + '.js')))
                                if (!found) push(f.rel, sev, 'missing-require', `require('${spec}') tidak ketemu file-nya`, line)
                            } else if (hasModules) {
                                const name = packageName(spec)
                                if (!BUILTINS.has(spec) && !BUILTINS.has(name) && !hasPackage(name)) {
                                    push(f.rel, sev, 'missing-dependency', `Paket npm '${name}' belum terpasang`, line)
                                }
                            }
                        }
                        if (!justChanged && issues.length === before && pluginKeys && pluginKeys.size && f.rel.startsWith('plugins/')) {
                            const base = path.basename(f.rel)
                            if (!pluginKeys.has(base) && !pluginKeys.has(f.rel.slice('plugins/'.length))) {
                                push(f.rel, 'error', 'not-loaded', 'Ada di disk tapi tidak termuat di global.plugins (gagal dimuat)')
                            }
                        }
                    }
                }
            }
            if (issues.length === before) totals.healthy++
        }

        for (const f of walkData(DATABASE_DIR)) {
            try {
                const st = fs.statSync(f.abs)
                if (st.size > MAX_DATA_BYTES) continue
                totals.data++
                const raw = fs.readFileSync(f.abs, 'utf8')
                if (!raw.trim()) { push(f.rel, 'warning', 'data-empty', 'File data kosong', null, 'data'); continue }
                JSON.parse(raw)
            } catch (e) {
                if (e.code) push(f.rel, 'warning', 'unreadable', `Tidak bisa dibaca (${e.code})`, null, 'data')
                else push(f.rel, 'error', 'json-invalid', cut(e.message), null, 'data')
            }
        }

        const base = readJson(BASELINE_FILE)
        let changes = null
        if (base && base.files) {
            changes = { added: [], removed: [], modified: [], emptied: [] }
            for (const [rel, cur] of Object.entries(manifest)) {
                const old = base.files[rel]
                if (!old) changes.added.push(rel)
                else if (old.hash !== cur.hash) {
                    if (cur.size === 0 && old.size > 0) changes.emptied.push(rel)
                    else changes.modified.push(rel)
                }
            }
            for (const rel of Object.keys(base.files)) {
                if (!manifest[rel]) {
                    changes.removed.push(rel)
                    push(rel, 'error', 'deleted', 'File ada di baseline tapi sekarang hilang')
                }
            }
            changes.baselineAt = base.at
        }

        for (const it of issues) it.severity === 'error' ? totals.errors++ : totals.warnings++
        const scan = { at: Date.now(), ms: Date.now() - t0, totals, issues, changes, manifest }
        this._lastScan = scan

        if (!base && !issues.some(x => ['syntax', 'empty', 'json-invalid', 'unreadable'].includes(x.kind) && x.scope === 'code')) {
            this.saveBaseline(scan)
            this.activity.log('code', 'baseline-otomatis', { files: Object.keys(manifest).length })
        }
        this.activity.log('code', 'scan', { files: totals.files, errors: totals.errors, warnings: totals.warnings, ms: scan.ms })
        return scan
    }

    saveBaseline(scan, actor = null) {
        const s = scan || this._lastScan
        if (!s) throw new Error('Belum ada hasil scan untuk dijadikan baseline')
        writeJsonAtomic(BASELINE_FILE, { at: Date.now(), files: s.manifest })
        this.activity.log('code', 'simpan-baseline', { files: Object.keys(s.manifest).length }, actor)
        return Object.keys(s.manifest).length
    }

    _diffIssues(scan) {
        const current = scan.issues.filter(i => i.severity === 'error')
        const sigs = new Set(current.map(issueSig))
        const fresh = []
        for (const i of current) {
            const sig = issueSig(i)
            if (this._notified.has(sig)) continue
            if (i.scope === 'data' && !this._prevSig.has(sig)) continue
            this._notified.add(sig)
            fresh.push(i)
        }
        const resolved = [...this._notified].filter(s => !sigs.has(s))
        for (const s of resolved) this._notified.delete(s)
        this._prevSig = sigs
        return { fresh, resolved }
    }

    async notifyOwners(conn, text) {
        const c = conn || global.conn
        if (!c) return 0
        const owners = (Array.isArray(global.owner) ? global.owner : []).map(o => normalize(Array.isArray(o) ? o[0] : o)).filter(Boolean)
        let sent = 0
        for (const o of [...new Set(owners)]) {
            try {
                await c.sendMessage(toJid(o), { text })
                sent++
            } catch (e) {
                getErrorEngine().report(e, { plugin: 'Harps-Manager_Enggine.js', command: 'notifyOwners' })
            }
        }
        return sent
    }

    startMonitor(opts = {}) {
        this.stopMonitor()
        const cfg = this.settings.monitor || { enabled: true, intervalMin: 10 }
        if (cfg.enabled === false && !opts.force) return false
        const intervalMs = Math.max(60000, opts.intervalMs || (Number(cfg.intervalMin) || 10) * 60000)
        const run = async () => {
            try {
                const scan = await this.scanCode()
                const { fresh, resolved } = this._diffIssues(scan)
                if (!fresh.length && !resolved.length) return
                this.activity.log('code', 'kerusakan-terdeteksi', { baru: fresh.length, beres: resolved.length })
                const lines = []
                if (fresh.length) {
                    lines.push(`🚨 *KERUSAKAN KODE TERDETEKSI* (${fresh.length} baru)`)
                    for (const i of fresh.slice(0, 8)) lines.push(`🔴 ${i.file}${i.line ? ':' + i.line : ''}\n    ${i.kind}: ${cut(i.message, 90)}`)
                    if (fresh.length > 8) lines.push(`…dan ${fresh.length - 8} lainnya`)
                }
                if (resolved.length) lines.push(`${fresh.length ? '\n' : ''}✅ ${resolved.length} masalah sebelumnya sudah beres`)
                lines.push('\nDetail lengkap: ketik *.cekkode*')
                await this.notifyOwners(opts.conn, lines.join('\n'))
            } catch (e) {
                getErrorEngine().report(e, { plugin: 'Harps-Manager_Enggine.js', command: 'monitor' })
            }
        }
        const timer = setInterval(run, intervalMs)
        const first = setTimeout(run, opts.firstDelayMs ?? 30000)
        if (timer.unref) timer.unref()
        if (first.unref) first.unref()
        this._monitor = { timer, first, intervalMs, startedAt: Date.now() }
        return true
    }

    stopMonitor() {
        if (!this._monitor) return false
        clearInterval(this._monitor.timer)
        clearTimeout(this._monitor.first)
        this._monitor = null
        return true
    }

    monitorStatus() {
        return this._monitor ? { running: true, everyMin: Math.round(this._monitor.intervalMs / 60000), since: this._monitor.startedAt } : { running: false }
    }

    overview() {
        const chats = (global.db && global.db.data && global.db.data.chats) || {}
        const groups = Object.keys(chats).filter(j => j.endsWith('@g.us'))
        const banned = groups.filter(j => chats[j] && chats[j].isBanned).length
        let jb = []
        try { jb = this.jadibotList() } catch { }
        const online = jb.filter(s => s.status === 'connected').length
        const bad = jb.filter(s => s.problem).length
        const hour = Date.now() - 3600000
        const errs = this.activity.list(MAX_RECENT, 'error', hour).length
        const ownerInfo = (() => { try { return this.ownerList(this.botNumberOf(global.conn)) } catch { return null } })()
        const mon = this.monitorStatus()
        const scan = this._lastScan
        const mem = Math.round(process.memoryUsage().rss / 1048576)
        return [
            '🧭 *MANAJEMEN HARPS*',
            `⏱️ Aktif : ${durasi(process.uptime())} · RAM ${mem} MB`,
            '',
            `👑 Owner : ${ownerInfo ? ownerInfo.owners.length : '-'} nomor`,
            `👥 Grup  : ${groups.length} tercatat · ${banned} di-ban`,
            `🤖 Jadibot : ${jb.length} sesi · ${online} online · ${bad} bermasalah`,
            `🚨 Error 1 jam terakhir : ${errs}`,
            scan
                ? `🩺 Kode : ${scan.totals.errors} error · ${scan.totals.warnings} peringatan (${ago(scan.at)})`
                : '🩺 Kode : belum pernah dipindai',
            `📡 Monitor otomatis : ${mon.running ? `aktif tiap ${mon.everyMin} mnt` : 'mati'}`,
            '',
            'Perintah: *.mowner* *.mgrup* *.mjadibot*',
            '*.cekkode* *.aktivitas* *.cekerror* *.monitorkode*'
        ].join('\n')
    }

    formatOwnerList(info) {
        const rows = info.owners.map((o, i) => `${i + 1}. ${o}${info.primary === o ? ' (utama)' : ''}`)
        return `👑 *OWNER BOT ${String(info.scope).toUpperCase()}* (${info.owners.length})\n\n${rows.join('\n') || 'Belum ada owner.'}`
    }

    formatGroupList(rows, page = 1, perPage = 15) {
        const pages = Math.max(1, Math.ceil(rows.length / perPage))
        const p = Math.min(Math.max(1, page), pages)
        const slice = rows.slice((p - 1) * perPage, p * perPage)
        const body = slice.map((g, i) => `${(p - 1) * perPage + i + 1}. ${g.banned ? '🚫 ' : ''}${cut(g.subject, 28)}\n    👥 ${g.size} · 📈 ${g.requestToday} hari ini`).join('\n')
        return `👥 *DAFTAR GRUP* (${rows.length}) · hal ${p}/${pages}\n\n${body || 'Bot belum ada di grup mana pun.'}\n\nPakai nomor urut untuk aksi lain, contoh: *.mgrup info 1*`
    }

    formatGroupInfo(g) {
        return [
            `👥 *${g.subject}*`,
            `🆔 ${g.jid}`,
            `👤 Anggota : ${g.size ?? '-'}${g.admins != null ? ` (${g.admins} admin)` : ''}`,
            `🚦 Status : ${g.banned ? '🚫 DI-BAN' : '✅ normal'}`,
            g.banInfo ? `📝 Ban oleh ${g.banInfo.by} · ${ago(g.banInfo.at)}\n    Alasan: ${g.banInfo.reason}` : null,
            `🧩 Fitur aktif : ${g.features.join(', ')}`,
            `📈 Request : ${g.requestToday} hari ini · ${g.requestTotal} total`
        ].filter(Boolean).join('\n')
    }

    formatJadibotList(rows) {
        const icon = { connected: '🟢', starting: '🟡', qr: '🟡', pairing: '🟡', stopped: '⚫', logged_out: '🔴', expired: '🔴' }
        const body = rows.map(s => `${icon[s.status] || '⚪'} ${s.number} · ${s.type || '-'} · ${s.status}\n    🎟️ ${s.tokens ?? '-'} token${s.problem ? ` · ⚠️ ${s.problem}` : ''}`).join('\n')
        return `🤖 *DAFTAR JADIBOT* (${rows.length})\n\n${body || 'Belum ada jadibot.'}`
    }

    formatJadibotInfo(s) {
        const st = s.stats || {}
        return [
            `🤖 *JADIBOT ${s.number}*`,
            `📶 Status : ${s.status}${s.waName ? ` · ${s.waName}` : ''}`,
            `🏷️ Paket : ${s.type || '-'} · 🎟️ ${s.tokens ?? '-'} token (terpakai ${s.tokenUsed || 0})`,
            `👤 Pemilik : ${s.owner || '-'}`,
            `👑 Owner bot : ${s.botOwners.join(', ') || '-'}`,
            `📊 Pesan masuk ${st.in || 0} · command ${st.cmd || 0} · ditahan ${st.blocked || 0} · error ${st.errors || 0}`,
            s.since ? `🕒 Online sejak ${ago(s.since)}` : null,
            s.problem ? `⚠️ Masalah : ${s.problem}` : '✅ Tidak ada masalah terdeteksi'
        ].filter(Boolean).join('\n')
    }

    formatScan(scan, limit = 12) {
        const t = scan.totals
        const out = [
            '🩺 *KESEHATAN KODE*',
            `🕒 ${waktu(scan.at)} · ${scan.ms} ms`,
            `📂 ${t.js} JS · ${t.json} JSON · ${t.data} data`,
            `✅ Sehat ${t.healthy}   🔴 Error ${t.errors}   🟡 Peringatan ${t.warnings}`
        ]
        if (!t.depsChecked) out.push('ℹ️ node_modules tidak ada, cek paket npm dilewati')
        for (const [sev, icon, label] of [['error', '🔴', 'ERROR'], ['warning', '🟡', 'PERINGATAN']]) {
            const list = scan.issues.filter(i => i.severity === sev)
            if (!list.length) continue
            out.push('', `${icon} *${label}*`)
            list.slice(0, limit).forEach((i, n) => out.push(`${n + 1}. ${i.file}${i.line ? ':' + i.line : ''}\n   ${i.kind}: ${cut(i.message, 100)}`))
            if (list.length > limit) out.push(`…dan ${list.length - limit} lainnya`)
        }
        if (!scan.issues.length) out.push('', '🎉 Semua file sehat.')
        if (scan.changes) {
            const c = scan.changes
            out.push('', `🔁 *Beda dari baseline* (${ago(c.baselineAt)})`, `   baru ${c.added.length} · berubah ${c.modified.length} · hilang ${c.removed.length} · dikosongkan ${c.emptied.length}`)
        } else {
            out.push('', 'ℹ️ Belum ada baseline. Ketik *.cekkode baseline* untuk menyimpannya.')
        }
        return out.join('\n')
    }

    formatChanges(scan, limit = 12) {
        if (!scan.changes) return 'Belum ada baseline. Ketik *.cekkode baseline* dulu (saat kode dalam kondisi sehat).'
        const c = scan.changes
        const out = [`🔁 *PERUBAHAN FILE* sejak ${waktu(c.baselineAt)}`]
        for (const [key, icon, label] of [['removed', '🗑️', 'Hilang'], ['emptied', '⚠️', 'Dikosongkan'], ['modified', '✏️', 'Berubah'], ['added', '🆕', 'Baru']]) {
            if (!c[key].length) continue
            out.push('', `${icon} *${label}* (${c[key].length})`)
            c[key].slice(0, limit).forEach(f => out.push(`• ${f}`))
            if (c[key].length > limit) out.push(`…dan ${c[key].length - limit} lainnya`)
        }
        if (out.length === 1) out.push('', 'Tidak ada perubahan.')
        return out.join('\n')
    }

    formatActivity(list, title = '📜 *AKTIVITAS TERBARU*') {
        if (!list.length) return `${title}\n\nBelum ada aktivitas tercatat.`
        const icon = { owner: '👑', group: '👥', jadibot: '🤖', code: '🩺', error: '🚨', system: '⚙️' }
        const body = list.map(e => {
            const d = e.detail || {}
            const info = d.file || d.jid || d.number || d.message || ''
            return `${icon[e.type] || '•'} ${e.action}${info ? ' · ' + cut(String(info), 40) : ''}\n    ${ago(e.at)}${e.actor ? ' · ' + e.actor : ''}`
        }).join('\n')
        return `${title}\n\n${body}`
    }

    formatHotspots(rows) {
        if (!rows.length) return '🔥 *TITIK RAWAN*\n\nTidak ada error dalam 24 jam terakhir.'
        const body = rows.map((r, i) => `${i + 1}. ${r.file}\n    ${r.count}x error · terakhir ${ago(r.last)}${r.lastRef ? ` · #${r.lastRef}` : ''}\n    ${cut(r.lastMessage, 70)}`).join('\n')
        return `🔥 *TITIK RAWAN (24 jam)*\n\n${body}\n\nDetail satu error: *.cekerror <kode>*`
    }
}

let _instance = null
function getManager() {
    if (!_instance) _instance = new HarpsManager()
    return _instance
}

module.exports = { HarpsManager, getManager, normalize, ROOT }
