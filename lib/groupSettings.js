/**
 * lib/groupSettings.js
 * ============================================================================
 * Satu pintu untuk data pengaturan per-grup yang ditulis ke
 * action/database/groups.json.
 *
 * Aturan (sesuai permintaan):
 *   - SETIAP grup wajib punya `id` (JID grup) dan `name` (subject grup).
 *   - notifsholat OFF  -> "off" (disable)
 *   - notifsholat ON   -> "on"  (Database on)
 *   - closegc (tutup/buka otomatis) pakai aturan yang sama: "on" / "off",
 *     plus jam tutup, jam buka, dan status grup saat ini (closed/opened).
 *
 * Sumber data tetap global.db.data.chats (SQLite). groups.json adalah
 * cermin yang ditulis SEGERA setiap ada perubahan (command on/off, bot
 * menutup/membuka grup) dan juga berkala lewat lib/db/sqlite.js.
 *
 * Modul ini sengaja TIDAK require lib/db/sqlite supaya tidak ada circular
 * require (sqlite.js yang memanggil modul ini).
 * ============================================================================
 */

const fs = require('fs')
const path = require('path')

const DB_DIR = path.join(__dirname, '..', 'action', 'database')
const GROUPS_FILE = path.join(DB_DIR, 'groups.json')

const isGroupJid = jid => typeof jid === 'string' && jid.endsWith('@g.us')
const onOff = v => (v ? 'on' : 'off')

/** Ambil nama grup dari metadata / cache conn.chats (tanpa request jaringan). */
function cachedGroupName(jid) {
    try {
        const c = (global.conn && global.conn.chats && global.conn.chats[jid]) || {}
        return (c.metadata && c.metadata.subject) || c.subject || ''
    } catch {
        return ''
    }
}

/**
 * Pastikan satu chat grup punya id, name, notifsholat, dan struktur closegc.
 * Aman dipanggil berulang. Tidak pernah menimpa nilai yang sudah ada,
 * kecuali `name` (selalu diikutkan nama terbaru kalau diketahui).
 *
 * @param {Object} chat   global.db.data.chats[jid]
 * @param {String} jid    JID grup
 * @param {String} [name] nama grup terbaru kalau sudah diketahui
 */
function ensureGroupFields(chat, jid, name) {
    if (!chat || typeof chat !== 'object' || !isGroupJid(jid)) return chat
    chat.id = jid
    const latest = name || cachedGroupName(jid)
    if (latest) chat.name = latest
    else if (typeof chat.name !== 'string') chat.name = ''
    if (typeof chat.notifsholat !== 'boolean') chat.notifsholat = !!chat.notifsholat
    return chat
}

/** Ubah satu chat grup menjadi record bentuk groups.json. */
function buildGroupRecord(jid, chat = {}) {
    const auto = chat.autoGc && typeof chat.autoGc === 'object' ? chat.autoGc : null
    return {
        id: jid,
        name: chat.name || cachedGroupName(jid) || '',
        notifsholat: onOff(chat.notifsholat),
        closegc: onOff(!!auto),
        closeTime: auto ? auto.closeTime : null,
        openTime: auto ? auto.openTime : null,
        groupStatus: chat.groupStatus || 'unknown',
        updatedAt: new Date().toISOString()
    }
}

/** Bangun seluruh isi groups.json dari object chats. Hanya grup (@g.us). */
function buildGroupsSnapshot(chats = {}) {
    const out = {}
    for (const [jid, chat] of Object.entries(chats)) {
        if (!isGroupJid(jid)) continue
        out[jid] = buildGroupRecord(jid, chat)
    }
    return out
}

/** Tulis groups.json secara atomic (tmp -> rename). */
function writeGroupsFile(snapshot, file = GROUPS_FILE) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const tmp = file + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(snapshot, null, 2))
    fs.renameSync(tmp, file)
    return file
}

/**
 * Sinkron SEGERA dari global.db.data.chats ke groups.json.
 * Dipanggil setelah command notifsholat / closegc dan saat bot
 * menutup/membuka grup otomatis. Tidak pernah melempar error.
 */
function syncGroupsJson() {
    try {
        const chats = global.db && global.db.data && global.db.data.chats
        if (!chats) return null
        for (const [jid, chat] of Object.entries(chats)) {
            if (isGroupJid(jid)) ensureGroupFields(chat, jid)
        }
        const snapshot = buildGroupsSnapshot(chats)
        writeGroupsFile(snapshot)
        return snapshot
    } catch (e) {
        console.error('[groupSettings] Gagal sync groups.json:', e.message)
        return null
    }
}

/**
 * Isi / segarkan `id` + `name` SEMUA grup di database dari WhatsApp, lalu tulis groups.json.
 * Satu panggilan groupFetchAllParticipating() cukup untuk semua grup; kalau tidak tersedia,
 * fallback ke groupMetadata per grup yang namanya masih kosong.
 * @returns {Promise<number>} jumlah grup yang namanya berubah/terisi
 */
async function refreshGroupNames(conn = global.conn) {
    try {
        const chats = global.db && global.db.data && global.db.data.chats
        if (!conn || !chats) return 0

        let all = null
        try {
            if (typeof conn.groupFetchAllParticipating === 'function') all = await conn.groupFetchAllParticipating()
        } catch { /* fallback di bawah */ }

        let updated = 0
        for (const [jid, chat] of Object.entries(chats)) {
            if (!isGroupJid(jid) || !chat || typeof chat !== 'object') continue
            let subject = all && all[jid] && all[jid].subject
            if (!subject && !all && !chat.name) {
                try { subject = (await conn.groupMetadata(jid)).subject } catch { /* bot sudah keluar grup */ }
            }
            const before = chat.name
            ensureGroupFields(chat, jid, subject)
            if (chat.name !== before) updated++
        }
        syncGroupsJson()
        return updated
    } catch (e) {
        console.error('[groupSettings] Gagal refresh nama grup:', e.message)
        return 0
    }
}

// Segarkan nama grup + groups.json berkala (sekali timer, aman dari hot-reload).
if (global.__harpsGroupSettingsTimer) clearInterval(global.__harpsGroupSettingsTimer)
if (global.__harpsGroupSettingsBoot) clearTimeout(global.__harpsGroupSettingsBoot)
global.__harpsGroupSettingsBoot = setTimeout(() => refreshGroupNames(), 20 * 1000)
global.__harpsGroupSettingsTimer = setInterval(() => refreshGroupNames(), 10 * 60 * 1000)
for (const t of [global.__harpsGroupSettingsBoot, global.__harpsGroupSettingsTimer]) {
    if (t && typeof t.unref === 'function') t.unref()
}

module.exports = {
    refreshGroupNames,
    GROUPS_FILE,
    isGroupJid,
    ensureGroupFields,
    buildGroupRecord,
    buildGroupsSnapshot,
    writeGroupsFile,
    syncGroupsJson
}
