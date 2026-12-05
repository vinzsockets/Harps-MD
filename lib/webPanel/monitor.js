// monitor.js — pemantau trafik pesan (Live 5M, Per Jam 24H, Harian 28D), aktivitas bot, dan eksekutor CMD.
const util = require('util')
const fs = require('fs')
const path = require('path')
const os = require('os')
const { exec } = require('child_process')

const ROOT = path.resolve(__dirname, '..', '..')
const TRAFFIC_FILE = path.join(ROOT, 'database', 'webpanel_traffic.json')
const ATTACHED = Symbol('webPanelMonitorAttached')
const CONSOLE_HOOKED = Symbol('webPanelConsoleHooked')

const LIVE_STEP_MS = 5000      // 5 detik per titik (60 titik = 5 menit)
const MAX_LIVE = 60
const MAX_HOURS = 24           // 24 jam terakhir
const MAX_DAYS = 28            // Batas 28 hari terakhir
const MAX_ACTIVITIES = 250

const seenMsgIds = new Set()
const activities = []
let activitySeq = 0
let saveTimer = null

// Sesi penangkap balasan CMD dari WebPanel
const cmdSessions = new Map()
let activeOwnerWindow = null

function pad2(n) {
    return String(n).padStart(2, '0')
}

function formatDayDMY(ts) {
    const d = new Date(ts)
    return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`
}

function formatHourHM(ts) {
    const d = new Date(ts)
    return `${pad2(d.getHours())}:00`
}

function alignLiveTs(ts) {
    return Math.floor(ts / LIVE_STEP_MS) * LIVE_STEP_MS
}

function alignHourTs(ts) {
    const d = new Date(ts)
    d.setMinutes(0, 0, 0)
    return d.getTime()
}

function alignDayTs(ts) {
    const d = new Date(ts)
    d.setHours(0, 0, 0, 0)
    return d.getTime()
}

function addDaysTs(dayTs, deltaDays) {
    const d = new Date(dayTs)
    d.setDate(d.getDate() + deltaDays)
    d.setHours(0, 0, 0, 0)
    return d.getTime()
}

function addHoursTs(hourTs, deltaHours) {
    const d = new Date(hourTs)
    d.setHours(d.getHours() + deltaHours, 0, 0, 0)
    return d.getTime()
}

const state = {
    startedAt: Date.now(),
    totalSent: 0,
    totalRecv: 0,
    peakTx: 0,
    peakRx: 0,
    live: [],
    hourly: [],
    daily: [],
    curLive: null,
    curHour: null,
    curDay: null
}

function loadPersistedTraffic() {
    try {
        if (!fs.existsSync(TRAFFIC_FILE)) return null
        const raw = JSON.parse(fs.readFileSync(TRAFFIC_FILE, 'utf8'))
        return raw && typeof raw === 'object' ? raw : null
    } catch {
        return null
    }
}

function saveTrafficNow() {
    try {
        fs.mkdirSync(path.dirname(TRAFFIC_FILE), { recursive: true })
        const payload = {
            totalSent: state.totalSent,
            totalRecv: state.totalRecv,
            hourly: state.hourly.map(b => ({ ts: b.ts, tx: b.tx, rx: b.rx })),
            daily: state.daily.map(b => ({ ts: b.ts, tx: b.tx, rx: b.rx }))
        }
        const tmp = TRAFFIC_FILE + '.tmp'
        fs.writeFileSync(tmp, JSON.stringify(payload))
        fs.renameSync(tmp, TRAFFIC_FILE)
    } catch {}
}

function scheduleSaveTraffic() {
    if (saveTimer) return
    saveTimer = setTimeout(() => {
        saveTimer = null
        saveTrafficNow()
    }, 10000)
    if (saveTimer.unref) saveTimer.unref()
}

function initBuckets() {
    const now = Date.now()
    const saved = loadPersistedTraffic()
    if (saved) {
        state.totalSent = Number(saved.totalSent) || 0
        state.totalRecv = Number(saved.totalRecv) || 0
    }

    const hourMap = new Map()
    if (saved && Array.isArray(saved.hourly)) {
        for (const h of saved.hourly) {
            if (h && typeof h.ts === 'number') {
                hourMap.set(alignHourTs(h.ts), { tx: Number(h.tx) || 0, rx: Number(h.rx) || 0 })
            }
        }
    }

    const dayMap = new Map()
    if (saved && Array.isArray(saved.daily)) {
        for (const d of saved.daily) {
            if (d && typeof d.ts === 'number') {
                dayMap.set(alignDayTs(d.ts), { tx: Number(d.tx) || 0, rx: Number(d.rx) || 0 })
            }
        }
    }

    const liveBase = alignLiveTs(now)
    state.live = []
    for (let i = MAX_LIVE - 1; i >= 0; i--) {
        const ts = liveBase - i * LIVE_STEP_MS
        state.live.push({ ts, label: '', tx: 0, rx: 0 })
    }

    const hourBase = alignHourTs(now)
    state.hourly = []
    for (let i = MAX_HOURS - 1; i >= 0; i--) {
        const ts = addHoursTs(hourBase, -i)
        const prev = hourMap.get(ts) || { tx: 0, rx: 0 }
        state.hourly.push({ ts, label: formatHourHM(ts), tx: prev.tx, rx: prev.rx })
    }

    const dayBase = alignDayTs(now)
    state.daily = []
    for (let i = MAX_DAYS - 1; i >= 0; i--) {
        const ts = addDaysTs(dayBase, -i)
        const prev = dayMap.get(ts) || { tx: 0, rx: 0 }
        state.daily.push({ ts, label: formatDayDMY(ts), tx: prev.tx, rx: prev.rx })
    }

    state.curLive = state.live[state.live.length - 1]
    state.curHour = state.hourly[state.hourly.length - 1]
    state.curDay = state.daily[state.daily.length - 1]
}
initBuckets()

function advanceBuckets(now = Date.now()) {
    const targetLive = alignLiveTs(now)
    while (state.curLive && state.curLive.ts < targetLive) {
        const nextTs = state.curLive.ts + LIVE_STEP_MS
        const next = { ts: nextTs, label: '', tx: 0, rx: 0 }
        state.live.push(next)
        if (state.live.length > MAX_LIVE) state.live.shift()
        state.curLive = next
    }

    const targetHour = alignHourTs(now)
    while (state.curHour && state.curHour.ts < targetHour) {
        const nextTs = addHoursTs(state.curHour.ts, 1)
        const next = { ts: nextTs, label: formatHourHM(nextTs), tx: 0, rx: 0 }
        state.hourly.push(next)
        if (state.hourly.length > MAX_HOURS) state.hourly.shift()
        state.curHour = next
    }

    const targetDay = alignDayTs(now)
    while (state.curDay && state.curDay.ts < targetDay) {
        const nextTs = addDaysTs(state.curDay.ts, 1)
        const next = { ts: nextTs, label: formatDayDMY(nextTs), tx: 0, rx: 0 }
        state.daily.push(next)
        if (state.daily.length > MAX_DAYS) state.daily.shift()
        state.curDay = next
    }
}

function recordTx(n = 1) {
    advanceBuckets()
    state.totalSent += n
    state.curLive.tx += n
    state.curHour.tx += n
    state.curDay.tx += n
    if (state.curLive.tx > state.peakTx) state.peakTx = state.curLive.tx
    scheduleSaveTraffic()
}

function recordRx(n = 1) {
    advanceBuckets()
    state.totalRecv += n
    state.curLive.rx += n
    state.curHour.rx += n
    state.curDay.rx += n
    if (state.curLive.rx > state.peakRx) state.peakRx = state.curLive.rx
    scheduleSaveTraffic()
}

function pushActivity(type, title, detail = '', meta = '') {
    const item = {
        id: ++activitySeq,
        ts: Date.now(),
        type, // 'rx' | 'tx' | 'cmd' | 'sys'
        title: String(title || '').slice(0, 120),
        detail: String(detail || '').slice(0, 400),
        meta: String(meta || '').slice(0, 120)
    }
    activities.push(item)
    if (activities.length > MAX_ACTIVITIES) activities.shift()
    return item
}

function markSeen(id) {
    if (!id) return false
    if (seenMsgIds.has(id)) return true
    seenMsgIds.add(id)
    if (seenMsgIds.size > 3000) {
        let drop = 1500
        for (const k of seenMsgIds) {
            seenMsgIds.delete(k)
            if (--drop <= 0) break
        }
    }
    return false
}

function unwrapMessage(msg) {
    if (!msg || typeof msg !== 'object') return null
    if (msg.ephemeralMessage?.message) return unwrapMessage(msg.ephemeralMessage.message)
    if (msg.viewOnceMessage?.message) return unwrapMessage(msg.viewOnceMessage.message)
    if (msg.viewOnceMessageV2?.message) return unwrapMessage(msg.viewOnceMessageV2.message)
    if (msg.viewOnceMessageV2Extension?.message) return unwrapMessage(msg.viewOnceMessageV2Extension.message)
    if (msg.documentWithCaptionMessage?.message) return unwrapMessage(msg.documentWithCaptionMessage.message)
    return msg
}

function extractMessageText(rawMsg) {
    const m = unwrapMessage(rawMsg)
    if (!m) return ''
    if (typeof m.conversation === 'string') return m.conversation
    if (m.extendedTextMessage?.text) return m.extendedTextMessage.text
    if (m.imageMessage) return (m.imageMessage.caption ? `[Gambar] ${m.imageMessage.caption}` : '[Gambar]')
    if (m.videoMessage) return (m.videoMessage.caption ? `[Video] ${m.videoMessage.caption}` : '[Video]')
    if (m.stickerMessage) return '[Stiker]'
    if (m.audioMessage) return m.audioMessage.ptt ? '[Voice Note]' : '[Audio]'
    if (m.documentMessage) return `[Dokumen: ${m.documentMessage.fileName || 'file'}]`
    if (m.buttonsResponseMessage?.selectedDisplayText) return m.buttonsResponseMessage.selectedDisplayText
    if (m.listResponseMessage?.title) return m.listResponseMessage.title
    if (m.templateButtonReplyMessage?.selectedDisplayText) return m.templateButtonReplyMessage.selectedDisplayText
    if (m.interactiveResponseMessage?.body?.text) return m.interactiveResponseMessage.body.text
    if (m.interactiveMessage) {
        const body = m.interactiveMessage.body?.text || ''
        const footer = m.interactiveMessage.footer?.text || ''
        const btns = (m.interactiveMessage.nativeFlowMessage?.buttons || [])
            .map(b => {
                try { return JSON.parse(b.buttonParamsJson || '{}').display_text } catch { return '' }
            })
            .filter(Boolean)
        return [body, btns.length ? `[Tombol: ${btns.join(' | ')}]` : '', footer].filter(Boolean).join('\n')
    }
    if (m.reactionMessage?.text) return `[Reaksi ${m.reactionMessage.text}]`
    const keys = Object.keys(m).filter(k => k !== 'messageContextInfo')
    return keys.length ? `[${keys[0]}]` : ''
}

function extractOutgoingContent(content) {
    if (!content || typeof content !== 'object') return String(content || '')
    if (typeof content.text === 'string') return content.text
    if (content.image) return content.caption ? `[Gambar] ${content.caption}` : '[Gambar]'
    if (content.video) return content.caption ? `[Video] ${content.caption}` : '[Video]'
    if (content.sticker) return '[Stiker]'
    if (content.audio) return '[Audio]'
    if (content.document) return `[Dokumen: ${content.fileName || 'file'}]`
    if (content.react) return `[Reaksi ${content.react.text || ''}]`
    if (content.delete) return '[Hapus Pesan]'
    return extractMessageText(content) || '[Pesan Media]'
}

function shortJid(jid) {
    if (!jid) return '-'
    const s = String(jid)
    if (s.endsWith('@g.us')) return 'Grup ' + s.split('@')[0].slice(-6)
    return '+' + s.split('@')[0].split(':')[0]
}

function isCommandText(txt) {
    const t = String(txt || '').trim()
    if (!t) return false
    if (global.prefix instanceof RegExp) return global.prefix.test(t)
    const pfx = typeof global.prefix === 'string' && global.prefix ? global.prefix : '.!/#$'
    return pfx.includes(t[0]) && t.length > 1 && !/\s/.test(t[1])
}

function captureCmdOutput(jid, text, options) {
    const quotedId = options?.quoted?.key?.id
    if (quotedId && cmdSessions.has(quotedId)) {
        const sess = cmdSessions.get(quotedId)
        sess.outputs.push(text)
        return sess
    }
    if (activeOwnerWindow && activeOwnerWindow.until > Date.now() && String(jid) === activeOwnerWindow.ownerJid) {
        const sess = cmdSessions.get(activeOwnerWindow.fakeId)
        if (sess) {
            sess.outputs.push(text)
            return sess
        }
    }
    return null
}

function attachConn(conn) {
    if (!conn || typeof conn !== 'object' || conn[ATTACHED]) return
    conn[ATTACHED] = true

    if (conn.ev && typeof conn.ev.on === 'function') {
        conn.ev.on('messages.upsert', upsert => {
            try {
                const list = upsert?.messages || []
                for (const m of list) {
                    if (!m || !m.key) continue
                    const jid = String(m.key.remoteJid || '')
                    if (!jid || jid === 'status@broadcast') continue
                    const id = String(m.key.id || '')
                    if (id.startsWith('WEBPANEL_') || id.startsWith('WP_OUT_')) continue
                    if (markSeen(id)) continue
                    if (!m.message || m.message.protocolMessage) continue

                    const txt = extractMessageText(m.message)
                    const isGroup = jid.endsWith('@g.us')
                    const sender = m.pushName || shortJid(m.key.participant || jid)
                    const loc = isGroup ? shortJid(jid) : 'Chat Pribadi'

                    if (m.key.fromMe) {
                        recordTx(1)
                        pushActivity('tx', 'Pesan Terkirim', txt || '[Media]', shortJid(jid))
                    } else {
                        recordRx(1)
                        if (isCommandText(txt)) {
                            const cmdWord = txt.trim().split(/\s+/)[0]
                            pushActivity('cmd', `CMD ${cmdWord}`, txt, `${sender} · ${loc}`)
                        }
                        pushActivity('rx', sender, txt || '[Pesan Masuk]', loc)
                    }
                }
            } catch {}
        })

        conn.ev.on('connection.update', u => {
            try {
                if (u && u.connection) {
                    const labels = { open: 'Bot Terhubung (Online)', connecting: 'Menghubungkan ke WhatsApp...', close: 'Koneksi Terputus' }
                    pushActivity('sys', labels[u.connection] || `Koneksi: ${u.connection}`, u.lastDisconnect?.error?.message || '', 'WhatsApp Socket')
                }
            } catch {}
        })
    }

    if (typeof conn.sendMessage === 'function') {
        const origSend = conn.sendMessage.bind(conn)
        conn.sendMessage = async function (jid, content, options = {}) {
            const preview = extractOutgoingContent(content)
            const sess = captureCmdOutput(jid, preview, options)
            if (sess && !sess.alsoSendWa && options?.quoted?.key?.id === sess.fakeId) {
                return { key: { remoteJid: jid, fromMe: true, id: 'WP_OUT_' + Date.now() }, message: { conversation: preview } }
            }
            const res = await origSend(jid, content, options)
            const outId = res?.key?.id
            if (!markSeen(outId)) {
                recordTx(1)
                pushActivity('tx', 'Pesan Terkirim', preview, shortJid(jid))
            }
            return res
        }
    }

    if (typeof conn.relayMessage === 'function') {
        const origRelay = conn.relayMessage.bind(conn)
        conn.relayMessage = async function (jid, message, options = {}) {
            const preview = extractMessageText(message) || '[Interactive Message]'
            const sess = captureCmdOutput(jid, preview, options)
            if (sess && !sess.alsoSendWa && options?.quoted?.key?.id === sess.fakeId) {
                return 'WP_OUT_' + Date.now()
            }
            const res = await origRelay(jid, message, options)
            const outId = options?.messageId || (typeof res === 'string' ? res : null)
            if (!markSeen(outId)) {
                recordTx(1)
                pushActivity('tx', 'Pesan Interaktif', preview, shortJid(jid))
            }
            return res
        }
    }

    pushActivity('sys', 'Monitor Trafik Terhubung', 'Pemantau trafik pesan & aktivitas bot aktif.', 'WebPanel')
}

function ensureAttached() {
    if (global.conn) attachConn(global.conn)
}

function hookConsole() {
    if (console[CONSOLE_HOOKED]) return
    console[CONSOLE_HOOKED] = true
    const origErr = console.error.bind(console)
    console.error = (...args) => {
        origErr(...args)
        try {
            const msg = args.map(a => (a instanceof Error ? a.message : typeof a === 'string' ? a : util.inspect(a, { depth: 1 }))).join(' ')
            if (msg && !msg.includes('DEP0')) pushActivity('sys', 'Console Error', msg, 'stderr')
        } catch {}
    }
}
hookConsole()

setInterval(() => {
    advanceBuckets()
    ensureAttached()
}, LIVE_STEP_MS).unref()

process.on('exit', () => {
    try { saveTrafficNow() } catch {}
})

function calcTrend(series, key) {
    if (series.length < 12) return 0
    const recent = series.slice(-6).reduce((s, b) => s + b[key], 0)
    const prev = series.slice(-12, -6).reduce((s, b) => s + b[key], 0)
    if (prev === 0) return recent > 0 ? 100 : 0
    return Number((((recent - prev) / prev) * 100).toFixed(1))
}

function getTraffic() {
    advanceBuckets()
    const last12 = state.live.slice(-12)
    const txPerMin = last12.reduce((s, b) => s + b.tx, 0)
    const rxPerMin = last12.reduce((s, b) => s + b.rx, 0)
    const todayBucket = state.curDay || { tx: 0, rx: 0, label: formatDayDMY(Date.now()) }
    return {
        startedAt: state.startedAt,
        totalSent: state.totalSent,
        totalRecv: state.totalRecv,
        todaySent: todayBucket.tx,
        todayRecv: todayBucket.rx,
        todayLabel: todayBucket.label,
        txPerMin,
        rxPerMin,
        peakTx: state.peakTx,
        peakRx: state.peakRx,
        txTrend: calcTrend(state.live, 'tx'),
        rxTrend: calcTrend(state.live, 'rx'),
        live: state.live,
        hourly: state.hourly,
        daily: state.daily
    }
}

function getActivity(sinceId = 0, limit = 80) {
    const sid = Number(sinceId) || 0
    const filtered = sid > 0 ? activities.filter(a => a.id > sid) : activities.slice(-limit)
    return {
        items: filtered.slice(-limit),
        latestId: activitySeq
    }
}

function clearActivity() {
    activities.length = 0
    pushActivity('sys', 'Log Aktivitas Dibersihkan', 'Riwayat tampilan aktivitas dihapus dari memori.', 'WebPanel')
}

function resolveOwnerJid(conn) {
    const rawList = []
    if (global.numberowner) rawList.push(global.numberowner)
    if (Array.isArray(global.owner)) {
        for (const item of global.owner) {
            rawList.push(Array.isArray(item) ? item[0] : item)
        }
    }
    for (const r of rawList) {
        const num = String(r || '').replace(/[^0-9]/g, '')
        if (num.length >= 6) return num + '@s.whatsapp.net'
    }
    const botNum = String(conn?.user?.id || '').split(':')[0].split('@')[0].replace(/[^0-9]/g, '')
    return botNum ? botNum + '@s.whatsapp.net' : 'owner@s.whatsapp.net'
}

async function execCommand({ mode = 'bot', command = '', alsoSendWa = false } = {}) {
    let cmd = String(command || '').trim()
    if (!cmd) throw new Error('Perintah kosong.')
    if (cmd.length > 4000) throw new Error('Perintah terlalu panjang.')

    if (cmd.startsWith('$ ')) { mode = 'shell'; cmd = cmd.slice(2).trim() }
    else if (cmd.startsWith('> ')) { mode = 'eval'; cmd = cmd.slice(2).trim() }

    const t0 = Date.now()
    pushActivity('cmd', `Panel CMD [${mode.toUpperCase()}]`, cmd, 'WebPanel Owner')

    if (mode === 'shell') {
        return await new Promise(resolve => {
            exec(cmd, { cwd: ROOT, timeout: 15000, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
                const out = []
                if (stdout && stdout.trim()) out.push(stdout.replace(/\n$/, ''))
                if (stderr && stderr.trim()) out.push('[stderr]\n' + stderr.replace(/\n$/, ''))
                if (!out.length) out.push(err ? err.message : '(Selesai tanpa output)')
                resolve({
                    ok: !err,
                    mode: 'shell',
                    command: cmd,
                    outputs: out,
                    exitCode: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
                    elapsedMs: Date.now() - t0
                })
            })
        })
    }

    if (mode === 'eval') {
        try {
            let fn
            try {
                fn = new Function('conn', 'global', 'require', 'process', 'os', 'fs', 'path', `return (async () => { return (${cmd}) })()`)
            } catch {
                fn = new Function('conn', 'global', 'require', 'process', 'os', 'fs', 'path', `return (async () => { ${cmd} })()`)
            }
            const val = await fn(global.conn, global, require, process, os, fs, path)
            const formatted = typeof val === 'string' ? val : util.inspect(val, { depth: 2, maxArrayLength: 60, breakLength: 80 })
            return { ok: true, mode: 'eval', command: cmd, outputs: [formatted], elapsedMs: Date.now() - t0 }
        } catch (e) {
            return { ok: false, mode: 'eval', command: cmd, outputs: [String(e.stack || e.message || e)], elapsedMs: Date.now() - t0 }
        }
    }

    const conn = global.conn
    if (!conn || !conn.user) {
        return {
            ok: false,
            mode: 'bot',
            command: cmd,
            outputs: ['[Bot Offline] WhatsApp belum terhubung. Gunakan mode SHELL ($ perintah) atau EVAL (> kode) untuk perintah server.'],
            elapsedMs: Date.now() - t0
        }
    }

    ensureAttached()
    const ownerJid = resolveOwnerJid(conn)
    const fakeId = 'WEBPANEL_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7).toUpperCase()
    const session = { fakeId, ownerJid, alsoSendWa: !!alsoSendWa, outputs: [] }
    cmdSessions.set(fakeId, session)
    activeOwnerWindow = { fakeId, ownerJid, until: Date.now() + 4000 }

    const webMsg = {
        key: { remoteJid: ownerJid, fromMe: false, id: fakeId },
        messageTimestamp: Math.floor(Date.now() / 1000),
        pushName: 'Owner (WebPanel)',
        message: { conversation: cmd }
    }

    try {
        if (conn.ev && typeof conn.ev.emit === 'function') {
            conn.ev.emit('messages.upsert', { messages: [webMsg], type: 'notify' })
        }
        await new Promise(resolve => {
            let settled = false
            const deadline = Date.now() + 2800
            const poll = setInterval(() => {
                if (session.outputs.length > 0 && !settled) {
                    settled = true
                    setTimeout(() => { clearInterval(poll); resolve() }, 450)
                } else if (Date.now() >= deadline) {
                    clearInterval(poll)
                    resolve()
                }
            }, 80)
        })
    } finally {
        cmdSessions.delete(fakeId)
        if (activeOwnerWindow && activeOwnerWindow.fakeId === fakeId) activeOwnerWindow = null
    }

    const outputs = session.outputs.length
        ? session.outputs
        : ['(Perintah diteruskan ke bot — tidak ada balasan teks langsung dalam 2.8 dtk. Lihat Aktivitas Bot di samping.)']

    return { ok: true, mode: 'bot', command: cmd, outputs, elapsedMs: Date.now() - t0 }
}

module.exports = {
    attachConn,
    ensureAttached,
    recordTx,
    recordRx,
    pushActivity,
    getTraffic,
    getActivity,
    clearActivity,
    execCommand
}
