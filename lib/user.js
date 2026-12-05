/**
 * lib/user.js
 * ============================================================================
 * Modul akses data user, dipakai Harps-Dispatcher.js.
 *
 * Field RPG yang sudah ada (saldo, health, exp, dst) TETAP di
 * global.db.data.users[jid] persis seperti sebelumnya — modul ini tidak
 * memindahkannya supaya semua plugin RPG yang sudah ada (rpg-*.js) tidak
 * perlu diubah sama sekali.
 *
 * Yang BARU disediakan modul ini:
 *   - Penghitung "request terbanyak" per user, lintas-grup (scope 'global'),
 *     yang RESET OTOMATIS SETIAP HARI (WIB) tapi tetap menyimpan total
 *     sepanjang masa (totalCount) buat statistik jangka panjang.
 *   - Leaderboard, di-cache singkat (lib/db/cache.js) supaya command
 *     `.toprequest` yang dipanggil bolak-balik tidak menghantam SQLite tiap
 *     kali.
 *   - Helper ensureRequestFields supaya field baru ini otomatis muncul di
 *     objek user lama tanpa perlu migrasi manual (pola "if (!isNumber(...))"
 *     yang sudah jadi konvensi di Harps-Dispatcher.js, cuma ditaruh di satu
 *     tempat biar tidak menambah panjang blok default yang sudah raksasa).
 * ============================================================================
 */

const { getInstance, todayJakarta } = require('./db/sqlite')
const { getCache } = require('./db/cache')

const isNumber = x => typeof x === 'number' && !isNaN(x)
const REQUEST_SCOPE_GLOBAL = 'global'

function sqlite() { return getInstance() }
function cache() { return getCache() }

/**
 * Pastikan field request-counter ada di object user (mutasi langsung,
 * konsisten dengan gaya "if (!isNumber(user.x)) user.x = 0" yang dipakai
 * di seluruh Harps-Dispatcher.js).
 * @param {Object} user object dari global.db.data.users[jid]
 */
function ensureRequestFields(user) {
    if (!user || typeof user !== 'object') return user
    if (!isNumber(user.requestToday)) user.requestToday = 0
    if (!isNumber(user.requestTotal)) user.requestTotal = 0
    if (!('requestDate' in user) || typeof user.requestDate !== 'string') user.requestDate = todayJakarta()
    if (!isNumber(user.requestBestDay)) user.requestBestDay = 0
    return user
}

/**
 * Kalau tanggal tersimpan di user beda dari hari ini (WIB), nolkan
 * requestToday. Dipanggil lazy (pas ada request baru) — tidak bergantung
 * timer yang bisa "kelewat" kalau proses restart pas tengah malam.
 */
function resetIfNewDay(user) {
    ensureRequestFields(user)
    const today = todayJakarta()
    if (user.requestDate !== today) {
        if (user.requestToday > user.requestBestDay) user.requestBestDay = user.requestToday
        user.requestToday = 0
        user.requestDate = today
    }
    return user
}

/**
 * Tambah 1 hitungan request untuk user (dipanggil dispatcher tiap kali
 * command valid dieksekusi). Menulis ke DUA tempat sekaligus:
 *   - global.db.data.users[jid]  -> supaya plugin lama bisa baca langsung
 *     tanpa require modul ini (mis. tampilkan di profil user)
 *   - request_stats di SQLite    -> sumber leaderboard yang cepat & terindex
 * @param {String} jid
 * @param {Object} userObj object user dari global.db.data.users[jid] (opsional,
 *                          kalau tidak dikasih fungsi ini hanya update SQLite)
 */
function bumpRequest(jid, userObj) {
    const stat = sqlite().bumpRequest(REQUEST_SCOPE_GLOBAL, jid)
    if (userObj) {
        resetIfNewDay(userObj)
        userObj.requestToday = stat.todayCount
        userObj.requestTotal = stat.totalCount
        userObj.requestDate = stat.resetDate
        if (userObj.requestToday > userObj.requestBestDay) userObj.requestBestDay = userObj.requestToday
    }
    cache().short.invalidatePrefix('leaderboard:global:')
    return stat
}

/** Baca statistik request user tanpa menambah hitungan. */
function getRequestStats(jid) {
    return sqlite().getRequestStats(REQUEST_SCOPE_GLOBAL, jid)
}

/**
 * Leaderboard user paling aktif hari ini (lintas grup). Di-cache 10 detik
 * supaya command `.toprequest`/`.leaderboard` yang dipanggil banyak orang
 * beruntun tidak membombardir SQLite.
 * @param {Number} limit
 */
function getGlobalLeaderboard(limit = 10) {
    return cache().short.getOrCompute(
        `leaderboard:global:${limit}`,
        () => sqlite().getLeaderboard(REQUEST_SCOPE_GLOBAL, limit)
    )
}

/** Format leaderboard jadi teks siap-kirim, dipakai command owner/plugin toprequest. */
function formatLeaderboard(rows, opt = {}) {
    const { title = '📊 REQUEST TERBANYAK HARI INI', getName } = opt
    if (!rows || !rows.length) return `${title}\n\nBelum ada data request hari ini.`
    let text = `${title}\n\n`
    rows.forEach((row, i) => {
        const name = typeof getName === 'function' ? (getName(row.jid) || row.jid.split('@')[0]) : row.jid.split('@')[0]
        text += `${i + 1}. ${name} — ${row.todayCount}x hari ini (total ${row.totalCount}x)\n`
    })
    return text.trim()
}

/**
 * Ambil object user dari cache dispatcher (global.db.data.users), bikin
 * kalau belum ada. TIDAK mengisi field RPG (itu masih tanggung jawab blok
 * default besar di Harps-Dispatcher.js) — hanya memastikan objeknya ada
 * supaya modul lain aman mengaksesnya.
 * @param {String} jid
 */
function getUser(jid) {
    if (!global.db || !global.db.data) return null
    if (typeof global.db.data.users[jid] !== 'object' || global.db.data.users[jid] === null) {
        global.db.data.users[jid] = {}
    }
    return global.db.data.users[jid]
}

function isBanned(jid) {
    const user = getUser(jid)
    return !!(user && user.banned)
}

/**
 * Reset requestToday SEMUA user secara paksa (jaring pengaman, dipanggil
 * scheduler cache.js tiap jam — lihat lib/db/cache.js). Baris yang memang
 * sudah lazy-reset otomatis di-skip oleh SQLite (WHERE reset_date != today).
 */
function resetAllDaily() {
    return sqlite().resetScopeDaily(REQUEST_SCOPE_GLOBAL)
}

/**
 * Hitung ulang requestBestDay semua user berdasar SQLite (dipakai kalau
 * mau audit/perbaiki data lama). Tidak dipanggil otomatis di manapun.
 */
function recomputeBestDay(jid) {
    const stat = getRequestStats(jid)
    const user = getUser(jid)
    if (user && stat.todayCount > (user.requestBestDay || 0)) user.requestBestDay = stat.todayCount
    return user ? user.requestBestDay : 0
}

module.exports = {
    ensureRequestFields,
    resetIfNewDay,
    bumpRequest,
    getRequestStats,
    getGlobalLeaderboard,
    formatLeaderboard,
    getUser,
    isBanned,
    resetAllDaily,
    recomputeBestDay,
    REQUEST_SCOPE_GLOBAL
}
