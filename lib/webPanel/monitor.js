// monitor.js — pemantau trafik pesan & resource live dengan auto-cleanup hemat RAM.
const util = require('util')
const fs = require('fs')
const path = require('path')
const os = require('os')
const { exec } = require('child_process')

const ROOT = path.resolve(__dirname, '..', '..')
const TRAFFIC_FILE = path.join(ROOT, 'database', 'webpanel_traffic.json')
const ATTACHED = Symbol('webPanelMonitorAttached')
const CONSOLE_HOOKED = Symbol('webPanelConsoleHooked')

// Batas kapasitas & TTL agar pemakaian RAM tetap minimal
const LIVE_STEP_MS = 5000          // 5 detik per titik pesan live
const MAX_LIVE = 60                // Maks 60 titik (5 menit), lewat batas otomatis hapus
const MAX_HOURS = 24               // Maks 24 jam terakhir, lewat batas otomatis hapus
const MAX_DAYS = 28                // Maks 28 hari terakhir, lewat batas otomatis hapus

const RES_STEP_MS = 2500           // 2.5 detik per titik telemetry live
const MAX_RES_POINTS = 60          // Maks 60 titik (~2.5 menit) di RAM, lewat batas otomatis hapus
const RES_TTL_MS = MAX_RES_POINTS * RES_STEP_MS + 5000
const RES_IDLE_PURGE_MS = 30000    // Jika dashboard tidak dibuka > 30 dtk, kosongkan buffer telemetry dari RAM

const MAX_ACTIVITIES = 100         // Maks 100 log aktivitas di RAM, lewat batas otomatis hapus
const ACTIVITY_TTL_MS = 15 * 60000 // Log > 15 menit otomatis dihapus dari RAM

const MAX_SEEN_IDS = 1000          // Maks 1000 ID pesan dedup di RAM
const SEEN_TTL_MS = 10 * 60000     // ID > 10 menit otomatis dihapus

const seenMsgIds = new Map()       // id -> timestamp
const activities = []
let activitySeq = 0
let saveTimer = null
let lastResourceViewAt = 0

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

function trimArrayHead(arr, maxLen) {
    if (arr.length > maxLen) {
        arr.splice(0, arr.length - maxLen)
    }
}

// ===========================================================================
// 1. MESSAGE TRAFFIC (Persisted to JSON, strictly bounded in RAM)
// ===========================================================================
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
        trimArrayHead(state.hourly, MAX_HOURS)
        trimArrayHead(state.daily, MAX_DAYS)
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

    const minHourTs = addHoursTs(alignHourTs(now), -(MAX_HOURS - 1))
    const hourMap = new Map()
    if (saved && Array.isArray(saved.hourly)) {
        for (const h of saved.hourly) {
            if (h && typeof h.ts === 'number') {
                const k = alignHourTs(h.ts)
                if (k >= minHourTs) hourMap.set(k, { tx: Number(h.tx) || 0, rx: Number(h.rx) || 0 })
            }
        }
    }

    const minDayTs = addDaysTs(alignDayTs(now), -(MAX_DAYS - 1))
    const dayMap = new Map()
    if (saved && Array.isArray(saved.daily)) {
        for (const d of saved.daily) {
            if (d && typeof d.ts === 'number') {
                const k = alignDayTs(d.ts)
                if (k >= minDayTs) dayMap.set(k, { tx: Number(d.tx) || 0, rx: Number(d.rx) || 0 })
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
        state.curLive = next
    }
    trimArrayHead(state.live, MAX_LIVE)

    const targetHour = alignHourTs(now)
    while (state.curHour && state.curHour.ts < targetHour) {
        const nextTs = addHoursTs(state.curHour.ts, 1)
        const next = { ts: nextTs, label: formatHourHM(nextTs), tx: 0, rx: 0 }
        state.hourly.push(next)
        state.curHour = next
    }
    trimArrayHead(state.hourly, MAX_HOURS)

    const targetDay = alignDayTs(now)
    while (state.curDay && state.curDay.ts < targetDay) {
        const nextTs = addDaysTs(state.curDay.ts, 1)
        const next = { ts: nextTs, label: formatDayDMY(nextTs), tx: 0, rx: 0 }
        state.daily.push(next)
        state.curDay = next
    }
    trimArrayHead(state.daily, MAX_DAYS)
}

function recordTx(n = 1, approxBytes = 0) {
    advanceBuckets()
    state.totalSent += n
    state.curLive.tx += n
    state.curHour.tx += n
    state.curDay.tx += n
    if (state.curLive.tx > state.peakTx) state.peakTx = state.curLive.tx
    if (approxBytes > 0) resState.fallbackTxBytes += approxBytes
    scheduleSaveTraffic()
}

function recordRx(n = 1, approxBytes = 0) {
    advanceBuckets()
    state.totalRecv += n
    state.curLive.rx += n
    state.curHour.rx += n
    state.curDay.rx += n
    if (state.curLive.rx > state.peakRx) state.peakRx = state.curLive.rx
    if (approxBytes > 0) resState.fallbackRxBytes += approxBytes
    scheduleSaveTraffic()
}

// ===========================================================================
// 2. LIVE RESOURCE TELEMETRY (Bandwidth, CPU, RAM, ROM — IN-MEMORY + AUTO-EVICT)
// ===========================================================================
const resState = {
    points: [],
    prevCpuSnap: null,
    prevNetSnap: null,
    sessionRxBytes: 0,
    sessionTxBytes: 0,
    fallbackRxBytes: 0,
    fallbackTxBytes: 0,
    latest: null
}

function purgeResourceBuffer() {
    resState.points.length = 0
    resState.prevCpuSnap = null
    resState.prevNetSnap = null
    resState.latest = null
}

function readCpuSnapshot() {
    const cpus = os.cpus() || []
    let idle = 0
    let total = 0
    for (const c of cpus) {
        const t = c.times || {}
        const u = (t.user || 0) + (t.nice || 0) + (t.sys || 0) + (t.irq || 0)
        const id = t.idle || 0
        idle += id
        total += u + id
    }
    return { idle, total, cores: cpus.length || 1, ts: Date.now() }
}

function calcCpuPercent(cur, prev) {
    if (!prev || cur.total <= prev.total) {
        const load = os.loadavg()[0] || 0
        const cores = cur.cores || 1
        return Math.min(100, Math.max(0, Number(((load / cores) * 100).toFixed(1))))
    }
    const dTotal = cur.total - prev.total
    const dIdle = Math.max(0, cur.idle - prev.idle)
    const pct = ((dTotal - dIdle) / dTotal) * 100
    return Math.min(100, Math.max(0, Number(pct.toFixed(1))))
}

function readNetBytes() {
    try {
        if (fs.existsSync('/proc/net/dev')) {
            const raw = fs.readFileSync('/proc/net/dev', 'utf8')
            const lines = raw.split('\n').slice(2)
            let rx = 0
            let tx = 0
            let found = false
            for (const line of lines) {
                const trimmed = line.trim()
                if (!trimmed || !trimmed.includes(':')) continue
                const [ifaceRaw, rest] = trimmed.split(':')
                const iface = ifaceRaw.trim()
                if (!iface || iface === 'lo') continue
                const cols = rest.trim().split(/\s+/)
                if (cols.length >= 9) {
                    rx += Number(cols[0]) || 0
                    tx += Number(cols[8]) || 0
                    found = true
                }
            }
            if (found) return { rx, tx, source: 'netdev' }
        }
    } catch {}
    return { rx: resState.fallbackRxBytes, tx: resState.fallbackTxBytes, source: 'socket' }
}

function readMemoryStats() {
    let total = os.totalmem()
    let used = Math.max(0, total - os.freemem())

    try {
        if (fs.existsSync('/sys/fs/cgroup/memory.max') && fs.existsSync('/sys/fs/cgroup/memory.current')) {
            const cMax = Number(fs.readFileSync('/sys/fs/cgroup/memory.max', 'utf8').trim())
            const cCur = Number(fs.readFileSync('/sys/fs/cgroup/memory.current', 'utf8').trim())
            if (Number.isFinite(cMax) && cMax > 0 && cMax < total && Number.isFinite(cCur)) {
                total = cMax
                used = Math.min(cMax, Math.max(0, cCur))
            }
        } else if (fs.existsSync('/sys/fs/cgroup/memory/memory.limit_in_bytes') && fs.existsSync('/sys/fs/cgroup/memory/memory.usage_in_bytes')) {
            const cMax = Number(fs.readFileSync('/sys/fs/cgroup/memory/memory.limit_in_bytes', 'utf8').trim())
            const cCur = Number(fs.readFileSync('/sys/fs/cgroup/memory/memory.usage_in_bytes', 'utf8').trim())
            if (Number.isFinite(cMax) && cMax > 0 && cMax < total && Number.isFinite(cCur)) {
                total = cMax
                used = Math.min(cMax, Math.max(0, cCur))
            }
        }
    } catch {}

    const rss = process.memoryUsage().rss
    const pct = total > 0 ? Number(((used / total) * 100).toFixed(1)) : 0
    return { used, total, free: Math.max(0, total - used), rss, pct }
}

function readRomStats() {
    try {
        if (typeof fs.statfsSync === 'function') {
            const st = fs.statfsSync(ROOT)
            const bsize = Number(st.bsize) || 4096
            const blocks = Number(st.blocks) || 0
            const bfree = Number(st.bfree) || 0
            const bavail = Number(st.bavail) || bfree
            const total = blocks * bsize
            const used = Math.max(0, (blocks - bfree) * bsize)
            const free = bavail * bsize
            const pct = total > 0 ? Number(((used / total) * 100).toFixed(1)) : 0
            return { used, total, free, pct }
        }
    } catch {}
    return { used: 0, total: 0, free: 0, pct: 0 }
}

function sampleResources(now = Date.now()) {
    const cpuSnap = readCpuSnapshot()
    const cpuPct = calcCpuPercent(cpuSnap, resState.prevCpuSnap)
    resState.prevCpuSnap = cpuSnap

    const netSnap = readNetBytes()
    let rxRate = 0
    let txRate = 0
    if (resState.prevNetSnap) {
        const dtSec = Math.max(0.25, (now - resState.prevNetSnap.ts) / 1000)
        const dRx = Math.max(0, netSnap.rx - resState.prevNetSnap.rx)
        const dTx = Math.max(0, netSnap.tx - resState.prevNetSnap.tx)
        rxRate = Math.round(dRx / dtSec)
        txRate = Math.round(dTx / dtSec)
        resState.sessionRxBytes += dRx
        resState.sessionTxBytes += dTx
    }
    resState.prevNetSnap = { rx: netSnap.rx, tx: netSnap.tx, ts: now }

    const mem = readMemoryStats()
    const rom = readRomStats()

    // Hapus titik kadaluarsa & pastikan jumlah titik tidak pernah melewati MAX_RES_POINTS
    const cutoff = now - RES_TTL_MS
    while (resState.points.length && resState.points[0].ts < cutoff) {
        resState.points.shift()
    }

    resState.points.push({
        ts: now,
        rxRate,
        txRate,
        cpuPct,
        ramPct: mem.pct,
        ramUsed: mem.used,
        ramTotal: mem.total,
        ramRss: mem.rss,
        romPct: rom.pct,
        romUsed: rom.used,
        romTotal: rom.total
    })
    trimArrayHead(resState.points, MAX_RES_POINTS)

    resState.latest = {
        ts: now,
        cores: cpuSnap.cores,
        cpuPct,
        load1m: Number((os.loadavg()[0] || 0).toFixed(2)),
        bandwidth: {
            rxRate,
            txRate,
            sessionRx: resState.sessionRxBytes,
            sessionTx: resState.sessionTxBytes,
            source: netSnap.source
        },
        ram: mem,
        rom
    }

    // Jika RAM melewati batas aman (85%), langsung pangkas buffer non-esensial
    if (mem.pct >= 85) {
        pruneMemory(true)
    }

    return resState.latest
}

function getResources() {
    const now = Date.now()
    lastResourceViewAt = now
    if (resState.points.length === 0) {
        sampleResources(now - RES_STEP_MS)
        sampleResources(now)
    } else if (!resState.latest || now - resState.latest.ts >= RES_STEP_MS) {
        sampleResources(now)
    }
    return {
        volatile: true,
        intervalMs: RES_STEP_MS,
        maxPoints: MAX_RES_POINTS,
        latest: resState.latest,
        points: resState.points
    }
}

// ===========================================================================
// 3. ACTIVITY FEED, DEDUP & AUTO-PRUNE MEMORY GUARD
// ===========================================================================
function pruneMemory(aggressive = false) {
    const now = Date.now()

    // 1. Hapus log aktivitas yang lewat TTL (15 menit) atau lewat batas MAX_ACTIVITIES
    const actCutoff = now - ACTIVITY_TTL_MS
    while (activities.length && activities[0].ts < actCutoff) {
        activities.shift()
    }
    trimArrayHead(activities, aggressive ? 25 : MAX_ACTIVITIES)

    // 2. Hapus ID dedup yang kadaluarsa atau melewati MAX_SEEN_IDS
    const seenCutoff = now - SEEN_TTL_MS
    for (const [id, ts] of seenMsgIds) {
        if (ts < seenCutoff || seenMsgIds.size > (aggressive ? 200 : MAX_SEEN_IDS)) {
            seenMsgIds.delete(id)
        } else {
            break
        }
    }

    // 3. Jika dashboard tidak dibuka > 30 detik, kosongkan seluruh riwayat grafik resource dari RAM
    if (resState.points.length > 0 && now - lastResourceViewAt > RES_IDLE_PURGE_MS) {
        purgeResourceBuffer()
    } else if (aggressive && resState.points.length > 15) {
        trimArrayHead(resState.points, 15)
    }

    // 4. Bersihkan sesi CMD yang sudah kadaluarsa
    for (const [fid, sess] of cmdSessions) {
        if (now - (sess.createdAt || 0) > 15000) cmdSessions.delete(fid)
    }
    if (activeOwnerWindow && activeOwnerWindow.until <= now) {
        activeOwnerWindow = null
    }

    if (aggressive && typeof global.gc === 'function') {
        try { global.gc() } catch {}
    }
}

function pushActivity(type, title, detail = '', meta = '') {
    const now = Date.now()
    const item = {
        id: ++activitySeq,
        ts: now,
        type, // 'rx' | 'tx' | 'cmd' | 'sys'
        title: String(title || '').slice(0, 90),
        detail: String(detail || '').slice(0, 220),
        meta: String(meta || '').slice(0, 90)
    }
    activities.push(item)
    const actCutoff = now - ACTIVITY_TTL_MS
    while (activities.length && activities[0].ts < actCutoff) {
        activities.shift()
    }
    trimArrayHead(activities, MAX_ACTIVITIES)
    return item
}

function markSeen(id) {
    if (!id) return false
    const now = Date.now()
    const prevTs = seenMsgIds.get(id)
    if (prevTs && now - prevTs < SEEN_TTL_MS) return true
    if (prevTs) seenMsgIds.delete(id)
    seenMsgIds.set(id, now)
    while (seenMsgIds.size > MAX_SEEN_IDS) {
        const oldest = seenMsgIds.keys().next().value
        seenMsgIds.delete(oldest)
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
                    const approxBytes = Buffer.byteLength(txt || '', 'utf8') + 380
                    const isGroup = jid.endsWith('@g.us')
                    const sender = m.pushName || shortJid(m.key.participant || jid)
                    const loc = isGroup ? shortJid(jid) : 'Chat Pribadi'

                    if (m.key.fromMe) {
                        recordTx(1, approxBytes)
                        pushActivity('tx', 'Pesan Terkirim', txt || '[Media]', shortJid(jid))
                    } else {
                        recordRx(1, approxBytes)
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
            const approxBytes = Buffer.byteLength(preview || '', 'utf8') + 420
            const sess = captureCmdOutput(jid, preview, options)
            if (sess && !sess.alsoSendWa && options?.quoted?.key?.id === sess.fakeId) {
                return { key: { remoteJid: jid, fromMe: true, id: 'WP_OUT_' + Date.now() }, message: { conversation: preview } }
            }
            const res = await origSend(jid, content, options)
            const outId = res?.key?.id
            if (!markSeen(outId)) {
                recordTx(1, approxBytes)
                pushActivity('tx', 'Pesan Terkirim', preview, shortJid(jid))
            }
            return res
        }
    }

    if (typeof conn.relayMessage === 'function') {
        const origRelay = conn.relayMessage.bind(conn)
        conn.relayMessage = async function (jid, message, options = {}) {
            const preview = extractMessageText(message) || '[Interactive Message]'
            const approxBytes = Buffer.byteLength(preview || '', 'utf8') + 520
            const sess = captureCmdOutput(jid, preview, options)
            if (sess && !sess.alsoSendWa && options?.quoted?.key?.id === sess.fakeId) {
                return 'WP_OUT_' + Date.now()
            }
            const res = await origRelay(jid, message, options)
            const outId = options?.messageId || (typeof res === 'string' ? res : null)
            if (!markSeen(outId)) {
                recordTx(1, approxBytes)
                pushActivity('tx', 'Pesan Interaktif', preview, shortJid(jid))
            }
            return res
        }
    }

    pushActivity('sys', 'Monitor Trafik Terhubung', 'Pemantau trafik & resource live aktif.', 'WebPanel')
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

// Pemeliharaan bucket & pembersihan otomatis RAM berkala
setInterval(() => {
    advanceBuckets()
    ensureAttached()
    pruneMemory(false)
}, LIVE_STEP_MS).unref()

// Sampling resource hanya berjalan saat dashboard aktif dilihat (hemat CPU & RAM saat idle)
setInterval(() => {
    const now = Date.now()
    if (now - lastResourceViewAt <= RES_IDLE_PURGE_MS) {
        sampleResources(now)
    } else if (resState.points.length > 0) {
        purgeResourceBuffer()
    }
}, RES_STEP_MS).unref()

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
    pushActivity('sys', 'Log Aktivitas Dibersihkan', 'Riwayat aktivitas dihapus dari RAM.', 'WebPanel')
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
            exec(cmd, { cwd: ROOT, timeout: 15000, maxBuffer: 512 * 1024 }, (err, stdout, stderr) => {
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
    const session = { fakeId, ownerJid, alsoSendWa: !!alsoSendWa, outputs: [], createdAt: Date.now() }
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
    getResources,
    getActivity,
    clearActivity,
    pruneMemory,
    execCommand
}
