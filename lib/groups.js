/**
 * lib/groups.js
 * ============================================================================
 * Modul akses data grup, dipakai Harps-Dispatcher.js.
 *
 * Data grup TETAP di global.db.data.chats[jid] (key chat, bukan cuma grup —
 * private chat juga lewat sini, sesuai konvensi lama). Modul ini menambahkan
 * lapisan "request terbanyak per anggota, per grup" di atas struktur
 * chat.memgc[jid] yang SEBENARNYA SUDAH ADA di Harps-Dispatcher.js
 * (field command/commandTotal) tapi belum pernah di-reset harian dan belum
 * ada cara gampang buat lihat leaderboard-nya. Modul ini melengkapi dua hal
 * itu tanpa mengubah bentuk data lama.
 *
 * ISOLASI PER GRUP: setiap grup punya row memgc & request_stats sendiri
 * (di-key oleh JID grup), jadi hitungan request grup A tidak pernah
 * bercampur dengan grup B walau ada anggota yang sama di kedua grup.
 * ============================================================================
 */

const { getInstance, todayJakarta } = require('./db/sqlite')
const { getCache } = require('./db/cache')

const isNumber = x => typeof x === 'number' && !isNaN(x)

function sqlite() { return getInstance() }
function cache() { return getCache() }

/** Ambil (atau siapkan objek kosong) chat/grup dari cache dispatcher. */
function getGroup(jid) {
    if (!global.db || !global.db.data) return null
    if (typeof global.db.data.chats[jid] !== 'object' || global.db.data.chats[jid] === null) {
        global.db.data.chats[jid] = {}
    }
    return global.db.data.chats[jid]
}

/** Pastikan counter request level-grup (agregat semua anggota) ada. */
function ensureGroupRequestFields(chat) {
    if (!chat || typeof chat !== 'object') return chat
    if (!isNumber(chat.requestToday)) chat.requestToday = 0
    if (!isNumber(chat.requestTotal)) chat.requestTotal = 0
    if (!('requestDate' in chat) || typeof chat.requestDate !== 'string') chat.requestDate = todayJakarta()
    return chat
}

function resetGroupIfNewDay(chat) {
    ensureGroupRequestFields(chat)
    const today = todayJakarta()
    if (chat.requestDate !== today) {
        chat.requestToday = 0
        chat.requestDate = today
    }
    return chat
}

/**
 * Pastikan counter request per-anggota (chat.memgc[jid]) punya field tanggal
 * reset. SENGAJA PAKAI NAMA FIELD BARU (requestToday/requestDate/requestBestDay),
 * BUKAN command/commandTotal yang sudah ada — supaya field lama yang mungkin
 * masih dibaca plugin lain (di luar paket ini) tidak berubah semantiknya.
 * Dispatcher tetap meng-increment command/commandTotal sendiri seperti biasa.
 */
function ensureMemberRequestFields(memgc) {
    if (!memgc || typeof memgc !== 'object') return memgc
    if (!isNumber(memgc.requestToday)) memgc.requestToday = 0
    if (!isNumber(memgc.requestTotal)) memgc.requestTotal = 0
    if (!('resetDate' in memgc) || typeof memgc.resetDate !== 'string') memgc.resetDate = todayJakarta()
    if (!isNumber(memgc.requestBestDay)) memgc.requestBestDay = 0
    return memgc
}

/**
 * Reset memgc.requestToday kalau tanggalnya sudah beda dari hari ini.
 * memgc.requestTotal TIDAK PERNAH direset (statistik sepanjang masa).
 */
function resetMemberIfNewDay(memgc) {
    ensureMemberRequestFields(memgc)
    const today = todayJakarta()
    if (memgc.resetDate !== today) {
        if (memgc.requestToday > memgc.requestBestDay) memgc.requestBestDay = memgc.requestToday
        memgc.requestToday = 0
        memgc.resetDate = today
    }
    return memgc
}

/**
 * Tambah 1 hitungan request anggota di SATU grup tertentu. Dipanggil dari
 * Harps-Dispatcher.js tepat setelah chat.memgc[jid].command++ yang lama
 * (field lama itu dibiarkan apa adanya, ini tambahan lapisan baru di
 * samping). Update tiga lapis: memgc anggota (field baru), agregat grup,
 * dan request_stats SQLite (di-scope per JID grup, jadi leaderboard antar
 * grup tidak tercampur).
 * @param {String} groupJid
 * @param {String} memberJid
 * @param {Object} memgcEntry chat.memgc[memberJid]
 */
function bumpMemberRequest(groupJid, memberJid, memgcEntry) {
    resetMemberIfNewDay(memgcEntry)
    memgcEntry.requestToday++
    memgcEntry.requestTotal++
    if (memgcEntry.requestToday > memgcEntry.requestBestDay) memgcEntry.requestBestDay = memgcEntry.requestToday

    const chat = getGroup(groupJid)
    if (chat) {
        resetGroupIfNewDay(chat)
        chat.requestToday++
        chat.requestTotal++
    }

    const stat = sqlite().bumpRequest(groupJid, memberJid)
    cache().short.invalidatePrefix(`leaderboard:group:${groupJid}:`)
    return stat
}

/**
 * Leaderboard anggota paling aktif DI SATU GRUP hari ini, di-cache 10 detik.
 * @param {String} groupJid
 * @param {Number} limit
 */
function getGroupLeaderboard(groupJid, limit = 10) {
    return cache().short.getOrCompute(
        `leaderboard:group:${groupJid}:${limit}`,
        () => sqlite().getLeaderboard(groupJid, limit)
    )
}

function formatGroupLeaderboard(rows, opt = {}) {
    const { title = '📊 ANGGOTA PALING AKTIF HARI INI', getName } = opt
    if (!rows || !rows.length) return `${title}\n\nBelum ada aktivitas hari ini.`
    let text = `${title}\n\n`
    rows.forEach((row, i) => {
        const name = typeof getName === 'function' ? (getName(row.jid) || row.jid.split('@')[0]) : row.jid.split('@')[0]
        text += `${i + 1}. @${row.jid.split('@')[0]} (${name}) — ${row.todayCount}x hari ini\n`
    })
    return text.trim()
}

/**
 * Cek apakah kategori fitur (tag plugin) aktif di grup ini. Membungkus logika
 * activeFitur yang sudah ada di Harps-Dispatcher.js supaya bisa dipakai ulang
 * dari tempat lain (mis. plugin pengaturan grup) tanpa duplikasi.
 * @param {Object} chat
 * @param {String[]} pluginTags
 */
function isFeatureEnabled(chat, pluginTags = []) {
    if (!chat) return true
    const activeFitur = chat.activeFitur
    if (!Array.isArray(activeFitur) || activeFitur.length === 0 || activeFitur.includes('all')) return true
    const alwaysOn = ['main', 'owner', 'admin']
    const tags = (Array.isArray(pluginTags) ? pluginTags : [pluginTags]).filter(Boolean)
    return tags.length === 0 || tags.some(t => activeFitur.includes(t) || alwaysOn.includes(t))
}

/** Reset requestToday semua grup (jaring pengaman, dipanggil scheduler cache.js). */
function resetAllGroupsDaily() {
    if (!global.db || !global.db.data || !global.db.data.chats) return 0
    const today = todayJakarta()
    let count = 0
    for (const chat of Object.values(global.db.data.chats)) {
        if (chat && chat.requestDate && chat.requestDate !== today) {
            chat.requestToday = 0
            chat.requestDate = today
            count++
        }
        if (chat && chat.memgc) {
            for (const memgc of Object.values(chat.memgc)) {
                if (memgc && memgc.resetDate && memgc.resetDate !== today) {
                    if (memgc.command > (memgc.requestBestDay || 0)) memgc.requestBestDay = memgc.command
                    memgc.command = 0
                    memgc.resetDate = today
                }
            }
        }
    }
    return count
}

module.exports = {
    getGroup,
    ensureGroupRequestFields,
    resetGroupIfNewDay,
    ensureMemberRequestFields,
    resetMemberIfNewDay,
    bumpMemberRequest,
    getGroupLeaderboard,
    formatGroupLeaderboard,
    isFeatureEnabled,
    resetAllGroupsDaily
}
