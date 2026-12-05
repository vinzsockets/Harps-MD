// server.js — Express app panel web: login, config, gambar, file manager, update GitHub.
// Hanya listen di 127.0.0.1; akses dari luar lewat tunnel (lihat index.js).
const express = require('express')
const fs = require('fs')
const path = require('path')
const os = require('os')
const vm = require('vm')
const crypto = require('crypto')
const fetch = require('node-fetch')
const JSZip = require('jszip')
const store = require('./store')
const monitor = require('./monitor')

const ROOT = path.resolve(__dirname, '..', '..')
const PUBLIC = path.join(__dirname, 'public')
const CONFIG_PATH = path.join(ROOT, 'config.js')
const IMG_DIR = path.join(ROOT, 'assets', 'image')
const DL_DIR = path.join(ROOT, 'System', 'Script-Downloader') // sama dengan .update core di FiturUpdate.js
const BACKUP_DIR = path.join(ROOT, 'System', 'Backup')

const MB = 1024 * 1024
const MAX_UPLOAD = (Number(global.webMaxUploadMB) || 100) * MB
const MAX_IMAGE = 15 * MB
const MAX_TEXT_EDIT = 1 * MB
const SESSION_TTL = 12 * 3600 * 1000

// ------------------------------------------------------------------ util
const HttpError = (status, message) => Object.assign(new Error(message), { status })
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)
const rand = (n = 16) => crypto.randomBytes(n).toString('hex')

const DENY_SEGMENTS = new Set(['node_modules', '.git', 'sessions', 'session'])
const DENY_FILES = new Set(['.env', path.join('database', 'webpanel.json')])
const PROTECTED = new Set(['', 'Settings.js', 'Browser.js', 'config.js', 'package.json', 'run.js', 'lib', 'plugins', 'database', 'assets', 'System'])
const TEXT_EXT = new Set(['.js', '.mjs', '.cjs', '.json', '.txt', '.md', '.html', '.css', '.env', '.yml', '.yaml', '.log', '.py', '.sh', '.ts', '.csv', '.xml', '.ini'])
const IMG_RE = /^[\w .()\-]{1,80}\.(png|jpe?g|webp|gif)$/i

let realRoot = ROOT
try { realRoot = fs.realpathSync(ROOT) } catch {}

function insideRoot(abs) {
    return abs === realRoot || abs.startsWith(realRoot + path.sep)
}

// Ubah path relatif dari klien jadi path absolut AMAN di dalam folder bot.
function safePath(rel, { allowRoot = true } = {}) {
    rel = String(rel || '').replace(/\\/g, '/').replace(/\0/g, '')
    const abs = path.resolve(ROOT, '.' + path.sep + rel)
    if (!(abs === ROOT || abs.startsWith(ROOT + path.sep))) throw HttpError(400, 'Path di luar folder bot.')
    const relNorm = path.relative(ROOT, abs)
    if (!allowRoot && relNorm === '') throw HttpError(400, 'Path tidak valid.')
    const parts = relNorm.split(path.sep).filter(Boolean)
    if (parts.some(p => DENY_SEGMENTS.has(p.toLowerCase()))) throw HttpError(403, 'Folder ini dilindungi.')
    if (DENY_FILES.has(relNorm)) throw HttpError(403, 'File ini dilindungi.')
    // Cegah lolos lewat symlink
    let probe = abs
    while (!fs.existsSync(probe) && probe !== ROOT) probe = path.dirname(probe)
    try {
        if (!insideRoot(fs.realpathSync(probe))) throw HttpError(403, 'Symlink keluar folder bot.')
    } catch (e) { if (e.status) throw e }
    return abs
}
const relOf = abs => path.relative(ROOT, abs).split(path.sep).join('/')

function readBotPackage() {
    try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) } catch { return {} }
}

// Simpan stream request ke file (batas ukuran, validasi opsional), atomic via file sementara.
function saveStream(req, dest, limit, validate) {
    return new Promise((resolve, reject) => {
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        const tmp = `${dest}.part-${rand(4)}`
        const ws = fs.createWriteStream(tmp)
        let size = 0, failed = false
        const fail = err => {
            if (failed) return
            failed = true
            req.unpipe(ws); ws.destroy(); req.resume()
            fs.unlink(tmp, () => {})
            reject(err)
        }
        req.on('data', c => { size += c.length; if (size > limit) fail(HttpError(413, `File terlalu besar (maks ${Math.round(limit / MB)} MB).`)) })
        req.on('aborted', () => fail(HttpError(400, 'Upload dibatalkan.')))
        req.on('error', fail)
        ws.on('error', fail)
        ws.on('finish', () => {
            if (failed) return
            try {
                if (validate) validate(tmp)
                fs.renameSync(tmp, dest)
                resolve(size)
            } catch (e) { fail(e.status ? e : HttpError(400, e.message)) }
        })
        req.pipe(ws)
    })
}

function checkImageMagic(file, name) {
    const fd = fs.openSync(file, 'r')
    const b = Buffer.alloc(12)
    fs.readSync(fd, b, 0, 12, 0)
    fs.closeSync(fd)
    const ext = path.extname(name).toLowerCase()
    const ok =
        (ext === '.png' && b.slice(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) ||
        ((ext === '.jpg' || ext === '.jpeg') && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) ||
        (ext === '.gif' && b.slice(0, 4).toString() === 'GIF8') ||
        (ext === '.webp' && b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP')
    if (!ok) throw HttpError(400, 'Isi file tidak cocok dengan ekstensi gambar.')
}

// ------------------------------------------------------------------ config.js
const SECRET_RE = /(key|token|pass|secret|qris|^btc$|lolhuman)/i

function parseConfig(src) {
    const lines = src.split('\n')
    const fields = []
    let section = 'Umum'
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        if (/^\/\/\s*={5,}/.test(line)) {
            const next = lines[i + 1] || ''
            const m = next.match(/^\/\/\s*([A-Z0-9][^=]{2,60}?)\s*$/)
            if (m && !/^\/\/\s*={5,}/.test(next)) section = m[1].replace(/\s*\(.*$/, '').trim()
            continue
        }
        const head = line.match(/^global\.([A-Za-z_$][\w$]*)\s*=\s*/)
        if (!head) continue
        const key = head[1]
        const valStart = head[0].length
        const rest = line.slice(valStart)
        const tail = /^\s*;?\s*(\/\/.*)?$/
        let m
        if ((m = rest.match(/^(['"])((?:\\.|(?!\1)[^\\])*)\1/)) && tail.test(rest.slice(m[0].length))) {
            const q = m[1]
            const value = m[2].replace(/\\n/g, '\n').replace(/\\(['"\\])/g, '$1')
            fields.push({ key, type: 'string', value, section, line: i, start: valStart, end: valStart + m[0].length, quote: q })
        } else if ((m = rest.match(/^(true|false)\b/)) && tail.test(rest.slice(m[0].length))) {
            fields.push({ key, type: 'boolean', value: m[1] === 'true', section, line: i, start: valStart, end: valStart + m[0].length })
        } else if ((m = rest.match(/^-?\d+(\.\d+)?/)) && tail.test(rest.slice(m[0].length))) {
            fields.push({ key, type: 'number', value: Number(m[0]), section, line: i, start: valStart, end: valStart + m[0].length })
        } else if (/^\[/.test(rest)) {
            // daftar string (bisa multi baris) — hanya jika isinya string semua
            let j = i, buf = rest
            while (!/\]/.test(buf) && j < lines.length - 1) { j++; buf += '\n' + lines[j] }
            const inner = buf.slice(buf.indexOf('[') + 1, buf.indexOf(']'))
            const items = [...inner.matchAll(/(['"])((?:\\.|(?!\1)[^\\])*)\1/g)].map(x => x[2])
            const leftover = inner.replace(/(['"])((?:\\.|(?!\1)[^\\])*)\1/g, '').replace(/[,\s]/g, '').replace(/\/\/.*$/gm, '')
            if (!leftover) {
                fields.push({ key, type: 'list', value: items, section, line: i, lineEnd: j })
                i = j
            }
        }
    }
    return fields
}

const jsStr = (s, q = "'") => q + String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(new RegExp(q, 'g'), '\\' + q) + q

function applyConfigChanges(src, changes) {
    const lines = src.split('\n')
    const fields = parseConfig(src)
    const byKey = Object.fromEntries(fields.map(f => [f.key, f]))
    // dari bawah ke atas supaya nomor baris tidak bergeser
    const keys = Object.keys(changes).sort((a, b) => (byKey[b]?.line ?? 0) - (byKey[a]?.line ?? 0))
    for (const key of keys) {
        const f = byKey[key]
        if (!f) throw HttpError(400, `Key "${key}" tidak ditemukan / tidak bisa diedit lewat form (pakai mode mentah).`)
        let v = changes[key]
        if (f.type === 'boolean') {
            if (typeof v !== 'boolean') throw HttpError(400, `${key}: harus true/false.`)
            lines[f.line] = lines[f.line].slice(0, f.start) + String(v) + lines[f.line].slice(f.end)
        } else if (f.type === 'number') {
            v = Number(v)
            if (!Number.isFinite(v)) throw HttpError(400, `${key}: harus angka.`)
            lines[f.line] = lines[f.line].slice(0, f.start) + String(v) + lines[f.line].slice(f.end)
        } else if (f.type === 'string') {
            if (typeof v !== 'string' || v.length > 4000) throw HttpError(400, `${key}: teks tidak valid / terlalu panjang.`)
            lines[f.line] = lines[f.line].slice(0, f.start) + jsStr(v, f.quote) + lines[f.line].slice(f.end)
        } else if (f.type === 'list') {
            if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) throw HttpError(400, `${key}: harus daftar teks.`)
            const clean = v.map(x => x.trim()).filter(Boolean)
            const block = `global.${key} = [\n` + clean.map(x => `    ${jsStr(x)},`).join('\n') + '\n]'
            lines.splice(f.line, f.lineEnd - f.line + 1, ...block.split('\n'))
        }
    }
    return lines.join('\n')
}

function writeConfig(src) {
    try { new vm.Script(src, { filename: 'config.js' }) } catch (e) { throw HttpError(400, 'Syntax error: ' + e.message) }
    try { fs.copyFileSync(CONFIG_PATH, CONFIG_PATH + '.bak') } catch {}
    const tmp = CONFIG_PATH + '.tmp'
    fs.writeFileSync(tmp, src)
    fs.renameSync(tmp, CONFIG_PATH) // Browser.js memantau config.js -> otomatis reload
}

// ------------------------------------------------------------------ job (update GitHub)
let job = null
function startJob(type, fn) {
    if (job && job.status === 'running') throw HttpError(409, 'Masih ada proses yang berjalan.')
    const j = job = { id: rand(4), type, status: 'running', lines: [], startedAt: Date.now(), result: null }
    const log = msg => { j.lines.push(`[${new Date().toLocaleTimeString('id-ID', { hour12: false })}] ${msg}`); if (j.lines.length > 400) j.lines.shift() }
    ;(async () => { try { j.result = await fn(log); j.status = 'done' } catch (e) { log('ERROR: ' + e.message); j.status = 'error' } })()
    return j
}

function repoInfo() {
    let raw = String(global.webUpdateRepo || 'vinzsockets/Harps-MD').trim()
    raw = raw.replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '')
    if (!raw.includes('/')) raw = 'vinzsockets/Harps-MD'
    const branch = String(global.webUpdateBranch || 'main').trim() || 'main'
    return { repo: raw, branch, gitUrl: `https://github.com/${raw}.git`, webUrl: `https://github.com/${raw}` }
}
async function ghFetch(url, useToken = true) {
    const headers = { 'User-Agent': 'harps-md-webpanel', Accept: 'application/vnd.github+json' }
    if (useToken && global.githubKey) headers.Authorization = `token ${global.githubKey}`
    const res = await fetch(url, { headers, redirect: 'follow', timeout: 60000 })
    // token kadaluarsa/salah tapi repo publik -> coba lagi tanpa token
    if (useToken && global.githubKey && [401, 403, 404].includes(res.status)) return ghFetch(url, false)
    return res
}

async function checkUpdate() {
    const { repo, branch, gitUrl, webUrl } = repoInfo()
    const local = readBotPackage().version || 'unknown'
    const out = { repo, branch, gitUrl, webUrl, local, remote: null, commit: null, downloaded: fs.existsSync(path.join(DL_DIR, 'package.json')) || (fs.existsSync(DL_DIR) && fs.readdirSync(DL_DIR).length > 0) }
    const r1 = await ghFetch(`https://api.github.com/repos/${repo}/contents/package.json?ref=${branch}`)
    if (!r1.ok) throw HttpError(502, `GitHub menolak permintaan (HTTP ${r1.status}). Cek repo/branch/token.`)
    const j1 = await r1.json()
    try { out.remote = JSON.parse(Buffer.from(j1.content, 'base64').toString('utf8')).version } catch { out.remote = null }
    const r2 = await ghFetch(`https://api.github.com/repos/${repo}/commits/${branch}`)
    if (r2.ok) {
        const c = await r2.json()
        out.commit = { sha: String(c.sha).slice(0, 7), message: String(c.commit?.message || '').split('\n')[0], date: c.commit?.committer?.date, author: c.commit?.author?.name }
    }
    out.hasUpdate = !!out.remote && out.remote !== local
    return out
}

async function downloadRepo(log) {
    const { repo, branch } = repoInfo()
    log(`Menghubungi GitHub: ${repo}@${branch}`)
    const res = await ghFetch(`https://api.github.com/repos/${repo}/zipball/${branch}`)
    if (!res.ok) throw new Error(`GitHub HTTP ${res.status} — repo/branch tidak ditemukan atau butuh token.`)
    log('Mengunduh arsip...')
    const buf = await res.buffer()
    if (buf.length > 400 * MB) throw new Error('Arsip terlalu besar.')
    log(`Terunduh ${(buf.length / MB).toFixed(1)} MB, mengekstrak...`)
    fs.rmSync(DL_DIR, { recursive: true, force: true })
    fs.mkdirSync(DL_DIR, { recursive: true })
    const zip = await JSZip.loadAsync(buf)
    let count = 0
    for (const entry of Object.values(zip.files)) {
        if (entry.dir) continue
        const parts = entry.name.split('/').slice(1) // buang folder pembungkus "owner-repo-sha/"
        if (!parts.length || parts.some(p => p === '..' || p === '')) continue
        const dest = path.resolve(DL_DIR, ...parts)
        if (!dest.startsWith(DL_DIR + path.sep)) continue
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        fs.writeFileSync(dest, await entry.async('nodebuffer'))
        count++
    }
    log(`Selesai: ${count} file tersimpan di System/Script-Downloader/`)
    return { files: count }
}

function walkFiles(dir, base = dir, out = []) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) walkFiles(p, base, out)
        else if (e.isFile()) out.push(path.relative(base, p))
    }
    return out
}

function applyDownloaded(opts, log) {
    if (!fs.existsSync(DL_DIR) || !fs.readdirSync(DL_DIR).length) throw new Error('Belum ada hasil download. Jalankan "Download dari GitHub" dulu.')
    const skipTop = new Set(['.git', 'node_modules', 'System', 'sessions', 'database', 'database.json', '.env', 'tmp', 'package-lock.json', '.github'])
    if (!opts.packageJson) skipTop.add('package.json')
    if (!opts.config) skipTop.add('config.js')
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const bdir = path.join(BACKUP_DIR, stamp)
    const stat = { updated: 0, added: 0, same: 0, skipped: 0, files: [] }
    for (const rel of walkFiles(DL_DIR)) {
        if (skipTop.has(rel.split(path.sep)[0])) { stat.skipped++; continue }
        const src = path.join(DL_DIR, rel)
        const dst = path.join(ROOT, rel)
        if (!dst.startsWith(ROOT + path.sep)) continue
        const exists = fs.existsSync(dst)
        if (exists) {
            const a = fs.readFileSync(src), b = fs.readFileSync(dst)
            if (a.equals(b)) { stat.same++; continue }
            const bk = path.join(bdir, rel)
            fs.mkdirSync(path.dirname(bk), { recursive: true })
            fs.copyFileSync(dst, bk)
            stat.updated++
        } else stat.added++
        fs.mkdirSync(path.dirname(dst), { recursive: true })
        fs.copyFileSync(src, dst)
        if (stat.files.length < 300) stat.files.push((exists ? '~ ' : '+ ') + rel.split(path.sep).join('/'))
    }
    log(`Diterapkan: ${stat.updated} diperbarui, ${stat.added} baru, ${stat.same} sama, ${stat.skipped} dilewati.`)
    if (stat.updated) log(`Backup file lama: System/Backup/${stamp}/`)
    log('Restart bot supaya perubahan aktif.')
    return stat
}

// ------------------------------------------------------------------ app
function createApp(ctx) {
    const app = express()
    app.disable('x-powered-by')

    // ---- sesi & rate limit login
    const sessions = new Map()
    const attempts = new Map()
    const getIp = req => (req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '?')
    const cookies = req => Object.fromEntries(String(req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(a => a[0]).map(([k, ...v]) => [k, v.join('=')]))
    const getSession = req => {
        const t = cookies(req).hp_sid
        const s = t && sessions.get(t)
        if (!s) return null
        if (s.exp < Date.now()) { sessions.delete(t); return null }
        return { token: t, ...s }
    }
    setInterval(() => {
        const n = Date.now()
        for (const [k, v] of sessions) if (v.exp < n) sessions.delete(k)
        while (sessions.size > 50) sessions.delete(sessions.keys().next().value)
        for (const [ip, a] of attempts) if (a.until < n && n - (a.lastAt || 0) > 900000) attempts.delete(ip)
        while (attempts.size > 500) attempts.delete(attempts.keys().next().value)
    }, 120000).unref()
    app.locals.destroySessions = () => { sessions.clear(); attempts.clear() }

    app.use((req, res, next) => {
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('X-Frame-Options', 'DENY')
        res.setHeader('Referrer-Policy', 'no-referrer')
        res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'")
        if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store')
        // CSRF: semua request yang mengubah data wajib bawa header kustom (tidak bisa dikirim lintas-situs)
        if (!['GET', 'HEAD'].includes(req.method) && req.headers['x-panel'] !== '1') return res.status(403).json({ error: 'Header keamanan hilang.' })
        next()
    })

    app.use(express.static(PUBLIC, { index: 'index.html', maxAge: 0 }))

    const json = express.json({ limit: '2mb' })

    app.get('/api/me', (req, res) => {
        const s = getSession(req)
        res.json({ auth: !!s, user: s ? s.user : null, hasCreds: store.hasCredentials() })
    })

    app.post('/api/login', json, (req, res) => {
        const ip = getIp(req)
        const a = attempts.get(ip) || { n: 0, until: 0 }
        if (a.until > Date.now()) return res.status(429).json({ error: `Terlalu banyak percobaan. Coba lagi ${Math.ceil((a.until - Date.now()) / 60000)} menit lagi.` })
        if (!store.hasCredentials()) return res.status(409).json({ error: 'Akun belum dibuat. Ketik .konfirm username, password di WhatsApp.' })
        const { username, password } = req.body || {}
        if (!store.verify(username, password)) {
            a.n++
            a.lastAt = Date.now()
            if (a.n >= 5) { a.until = Date.now() + 10 * 60000; a.n = 0 }
            attempts.set(ip, a)
            while (attempts.size > 500) attempts.delete(attempts.keys().next().value)
            return res.status(401).json({ error: 'Username atau password salah.' })
        }
        attempts.delete(ip)
        const token = crypto.randomBytes(32).toString('hex')
        sessions.set(token, { user: username, exp: Date.now() + SESSION_TTL })
        while (sessions.size > 50) sessions.delete(sessions.keys().next().value)
        const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''
        res.setHeader('Set-Cookie', `hp_sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL / 1000}${secure}`)
        res.json({ ok: true })
    })

    app.post('/api/logout', (req, res) => {
        const s = getSession(req)
        if (s) sessions.delete(s.token)
        res.setHeader('Set-Cookie', 'hp_sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0')
        res.json({ ok: true })
    })

    // ---- semua /api/* di bawah ini wajib login
    app.use('/api', (req, res, next) => getSession(req) ? next() : res.status(401).json({ error: 'Belum login.' }))

    app.post('/api/account', json, wrap(async (req, res) => {
        const { oldPassword, username, password } = req.body || {}
        if (!store.verify(store.getUser(), oldPassword)) throw HttpError(403, 'Password lama salah.')
        const err = store.validateCredentials(username, password)
        if (err) throw HttpError(400, err)
        store.setCredentials(username, password)
        app.locals.destroySessions() // paksa login ulang di semua perangkat
        res.json({ ok: true })
    }))

    function buildStatusPayload() {
        monitor.ensureAttached()
        const pkg = readBotPackage()
        const c = global.conn
        return {
            bot: { name: global.wm ? String(global.wm).trim() : 'Harps-MD', version: pkg.version, number: c?.user?.id ? String(c.user.id).split(':')[0].split('@')[0] : null, name2: c?.user?.name || null, online: !!c?.user },
            panel: ctx.status(),
            system: { node: process.version, platform: `${os.type()} ${os.release()} (${os.arch()})`, uptimeBot: Math.round(process.uptime()), uptimeOs: Math.round(os.uptime()), ramProc: process.memoryUsage().rss, ramFree: os.freemem(), ramTotal: os.totalmem(), cpu: os.loadavg()[0] },
            plugins: global.plugins ? Object.keys(global.plugins).length : null
        }
    }

    app.get('/api/status', (req, res) => res.json(buildStatusPayload()))

    app.get('/api/dashboard', (req, res) => {
        const since = Number(req.query.since) || 0
        res.json({
            status: buildStatusPayload(),
            traffic: monitor.getTraffic(),
            resources: monitor.getResources(),
            activity: monitor.getActivity(since, 80)
        })
    })

    app.get('/api/traffic', (req, res) => {
        monitor.ensureAttached()
        res.json(monitor.getTraffic())
    })

    app.get('/api/activity', (req, res) => {
        monitor.ensureAttached()
        res.json(monitor.getActivity(req.query.since, 100))
    })

    app.post('/api/activity/clear', (req, res) => {
        monitor.clearActivity()
        res.json({ ok: true })
    })

    app.post('/api/cmd', json, wrap(async (req, res) => {
        const { mode, command, alsoSendWa } = req.body || {}
        const result = await monitor.execCommand({ mode, command, alsoSendWa })
        res.json(result)
    }))

    app.post('/api/restart', (req, res) => { res.json({ ok: true }); setTimeout(() => ctx.restart(), 800) })

    // ---------------- config
    app.get('/api/config', wrap(async (req, res) => {
        const src = fs.readFileSync(CONFIG_PATH, 'utf8')
        const fields = parseConfig(src).map(f => {
            const secret = f.type === 'string' && SECRET_RE.test(f.key) && !!f.value
            return { key: f.key, type: f.type, section: f.section, secret, value: secret ? '' : f.value, hasValue: f.type === 'string' ? !!f.value : undefined }
        })
        res.json({ fields })
    }))
    app.post('/api/config/reveal', json, wrap(async (req, res) => {
        const f = parseConfig(fs.readFileSync(CONFIG_PATH, 'utf8')).find(x => x.key === (req.body || {}).key)
        if (!f || f.type !== 'string') throw HttpError(404, 'Key tidak ada.')
        res.json({ value: f.value })
    }))
    app.put('/api/config', json, wrap(async (req, res) => {
        const changes = (req.body || {}).changes
        if (!changes || typeof changes !== 'object' || !Object.keys(changes).length) throw HttpError(400, 'Tidak ada perubahan.')
        const src = applyConfigChanges(fs.readFileSync(CONFIG_PATH, 'utf8'), changes)
        writeConfig(src)
        res.json({ ok: true, changed: Object.keys(changes).length })
    }))
    app.get('/api/config/raw', (req, res) => res.json({ text: fs.readFileSync(CONFIG_PATH, 'utf8') }))
    app.put('/api/config/raw', express.json({ limit: '1mb' }), wrap(async (req, res) => {
        const text = (req.body || {}).text
        if (typeof text !== 'string' || text.length < 10) throw HttpError(400, 'Isi config tidak valid.')
        writeConfig(text)
        res.json({ ok: true })
    }))

    // ---------------- gambar
    const imgPath = name => {
        if (!IMG_RE.test(String(name || ''))) throw HttpError(400, 'Nama gambar tidak valid (png/jpg/jpeg/webp/gif, tanpa folder).')
        return path.join(IMG_DIR, name)
    }
    app.get('/api/images', wrap(async (req, res) => {
        fs.mkdirSync(IMG_DIR, { recursive: true })
        const items = fs.readdirSync(IMG_DIR).filter(n => IMG_RE.test(n)).map(n => {
            const st = fs.statSync(path.join(IMG_DIR, n))
            return { name: n, size: st.size, mtime: st.mtimeMs }
        }).sort((a, b) => a.name.localeCompare(b.name))
        res.json({ items })
    }))
    app.get('/api/images/file', wrap(async (req, res) => {
        const p = imgPath(req.query.name)
        if (!fs.existsSync(p)) throw HttpError(404, 'Tidak ditemukan.')
        if (req.query.dl) res.setHeader('Content-Disposition', `attachment; filename="${path.basename(p)}"`)
        res.sendFile(p)
    }))
    app.post('/api/images/upload', wrap(async (req, res) => {
        const name = String(req.query.name || '')
        const dest = imgPath(name)
        const overwrite = req.query.overwrite === '1'
        if (fs.existsSync(dest) && !overwrite) throw HttpError(409, `"${name}" sudah ada.`)
        const size = await saveStream(req, dest, MAX_IMAGE, tmp => checkImageMagic(tmp, name))
        res.json({ ok: true, size })
    }))
    app.post('/api/images/rename', json, wrap(async (req, res) => {
        const from = imgPath(req.body?.from), to = imgPath(req.body?.to)
        if (!fs.existsSync(from)) throw HttpError(404, 'Tidak ditemukan.')
        if (fs.existsSync(to)) throw HttpError(409, 'Nama tujuan sudah dipakai.')
        fs.renameSync(from, to)
        res.json({ ok: true })
    }))
    app.post('/api/images/delete', json, wrap(async (req, res) => {
        const p = imgPath(req.body?.name)
        if (!fs.existsSync(p)) throw HttpError(404, 'Tidak ditemukan.')
        fs.unlinkSync(p)
        res.json({ ok: true })
    }))

    // ---------------- file manager
    app.get('/api/fs/list', wrap(async (req, res) => {
        const abs = safePath(req.query.path)
        if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) throw HttpError(404, 'Folder tidak ditemukan.')
        const items = []
        for (const e of fs.readdirSync(abs, { withFileTypes: true }).slice(0, 3000)) {
            if (DENY_SEGMENTS.has(e.name.toLowerCase())) continue
            const rel = path.relative(ROOT, path.join(abs, e.name))
            if (DENY_FILES.has(rel)) continue
            let st
            try { st = fs.statSync(path.join(abs, e.name)) } catch { continue }
            const ext = path.extname(e.name).toLowerCase()
            items.push({ name: e.name, dir: st.isDirectory(), size: st.size, mtime: st.mtimeMs, text: !st.isDirectory() && TEXT_EXT.has(ext) && st.size <= MAX_TEXT_EDIT, zip: ext === '.zip', protected: PROTECTED.has(rel) })
        }
        items.sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name))
        res.json({ path: relOf(abs), items })
    }))
    app.get('/api/fs/download', wrap(async (req, res) => {
        const abs = safePath(req.query.path, { allowRoot: false })
        if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw HttpError(404, 'File tidak ditemukan.')
        res.download(abs)
    }))
    app.get('/api/fs/read', wrap(async (req, res) => {
        const abs = safePath(req.query.path, { allowRoot: false })
        if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw HttpError(404, 'File tidak ditemukan.')
        if (fs.statSync(abs).size > MAX_TEXT_EDIT) throw HttpError(413, 'File terlalu besar untuk diedit di browser.')
        res.json({ text: fs.readFileSync(abs, 'utf8') })
    }))
    app.put('/api/fs/write', express.json({ limit: '2mb' }), wrap(async (req, res) => {
        const abs = safePath(req.body?.path, { allowRoot: false })
        const text = req.body?.text
        if (typeof text !== 'string') throw HttpError(400, 'Isi tidak valid.')
        if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw HttpError(404, 'File tidak ditemukan.')
        if (abs.endsWith('.js') || abs.endsWith('.cjs')) {
            try { new vm.Script(text, { filename: path.basename(abs) }) } catch (e) { throw HttpError(400, 'Syntax error: ' + e.message) }
        }
        if (abs.endsWith('.json')) { try { JSON.parse(text) } catch (e) { throw HttpError(400, 'JSON tidak valid: ' + e.message) } }
        fs.writeFileSync(abs, text)
        res.json({ ok: true })
    }))
    app.post('/api/fs/upload', wrap(async (req, res) => {
        const dir = safePath(req.query.dir)
        const name = path.basename(String(req.query.name || ''))
        if (!name || name === '.' || name === '..' || /[\\/\0]/.test(name)) throw HttpError(400, 'Nama file tidak valid.')
        const dest = safePath(path.join(relOf(dir), name), { allowRoot: false })
        if (fs.existsSync(dest) && req.query.overwrite !== '1') throw HttpError(409, `"${name}" sudah ada.`)
        if (fs.existsSync(dest) && fs.statSync(dest).isDirectory()) throw HttpError(409, 'Nama itu dipakai folder.')
        const size = await saveStream(req, dest, MAX_UPLOAD)
        res.json({ ok: true, size, path: relOf(dest) })
    }))
    app.post('/api/fs/mkdir', json, wrap(async (req, res) => {
        const abs = safePath(req.body?.path, { allowRoot: false })
        if (fs.existsSync(abs)) throw HttpError(409, 'Sudah ada.')
        fs.mkdirSync(abs, { recursive: true })
        res.json({ ok: true })
    }))
    app.post('/api/fs/rename', json, wrap(async (req, res) => {
        const from = safePath(req.body?.from, { allowRoot: false }), to = safePath(req.body?.to, { allowRoot: false })
        if (PROTECTED.has(relOf(from))) throw HttpError(403, 'Item inti bot tidak boleh diganti namanya.')
        if (!fs.existsSync(from)) throw HttpError(404, 'Tidak ditemukan.')
        if (fs.existsSync(to)) throw HttpError(409, 'Nama tujuan sudah ada.')
        fs.renameSync(from, to)
        res.json({ ok: true })
    }))
    app.post('/api/fs/delete', json, wrap(async (req, res) => {
        const abs = safePath(req.body?.path, { allowRoot: false })
        if (PROTECTED.has(relOf(abs))) throw HttpError(403, 'Item inti bot tidak boleh dihapus.')
        if (!fs.existsSync(abs)) throw HttpError(404, 'Tidak ditemukan.')
        fs.rmSync(abs, { recursive: true, force: true })
        res.json({ ok: true })
    }))
    app.post('/api/fs/unzip', json, wrap(async (req, res) => {
        const abs = safePath(req.body?.path, { allowRoot: false })
        const target = req.body?.to ? safePath(req.body.to) : path.dirname(abs)
        const strip = !!req.body?.strip
        if (!fs.existsSync(abs) || !abs.toLowerCase().endsWith('.zip')) throw HttpError(400, 'Bukan file .zip.')
        const zip = await JSZip.loadAsync(fs.readFileSync(abs))
        let files = 0, bytes = 0
        for (const entry of Object.values(zip.files)) {
            if (entry.dir) continue
            let parts = entry.name.replace(/\\/g, '/').split('/').filter(Boolean)
            if (strip) parts = parts.slice(1)
            if (!parts.length) continue
            if (parts.some(p => p === '..')) throw HttpError(400, 'Zip berisi path berbahaya (..).')
            let dest
            try { dest = safePath(path.join(relOf(target), ...parts), { allowRoot: false }) } catch { continue } // lewati yang dilindungi
            const buf = await entry.async('nodebuffer')
            bytes += buf.length
            if (bytes > 600 * MB) throw HttpError(413, 'Isi zip terlalu besar.')
            fs.mkdirSync(path.dirname(dest), { recursive: true })
            fs.writeFileSync(dest, buf)
            files++
        }
        res.json({ ok: true, files })
    }))

    // ---------------- update GitHub
    app.get('/api/update/check', wrap(async (req, res) => res.json(await checkUpdate())))
    app.post('/api/update/download', wrap(async (req, res) => { const j = startJob('download', downloadRepo); res.json({ ok: true, id: j.id }) }))
    app.post('/api/update/apply', json, wrap(async (req, res) => {
        const o = req.body || {}
        const j = startJob('apply', async log => applyDownloaded({ config: !!o.config, packageJson: !!o.packageJson }, log))
        res.json({ ok: true, id: j.id })
    }))
    app.get('/api/job', (req, res) => res.json(job ? { id: job.id, type: job.type, status: job.status, lines: job.lines, result: job.result } : { status: 'idle', lines: [] }))

    // ---- SPA fallback & error
    app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint tidak ada.' }))
    app.use((err, req, res, next) => {
        if (res.headersSent) return
        const status = err.status || (err.type === 'entity.too.large' ? 413 : 500)
        if (status === 500) console.error('[WebPanel]', err)
        res.status(status).json({ error: status === 500 ? 'Kesalahan internal: ' + err.message : err.message })
    })
    return app
}

module.exports = { createApp, parseConfig, applyConfigChanges }
