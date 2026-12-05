/**
 * lib/sewaUsers.js
 * ============================================================================
 * Pengganti lib/sewaDB.js — data sewa bot sekarang disimpan di tabel
 * sewa_users pada SQLite (lib/db/sqlite.js), bukan lagi database/sewaData.json.
 *
 * API-nya SENGAJA dibuat identik dengan sewaDB.js lama (get/isActive/add/
 * remove/list/reload/formatSisa/formatTanggal) supaya plugin yang sudah ada
 * (ceksewa.js, dan command sewa lain di luar paket ini) tetap jalan
 * tanpa perlu diubah. lib/sewaDB.js sekarang cuma re-export dari sini —
 * lihat file itu untuk catatan kompatibilitasnya.
 * ============================================================================
 */

const { getInstance } = require('./db/sqlite')
const { getCache } = require('./db/cache')

const isNumber = x => typeof x === 'number' && !isNaN(x)

function sqlite() { return getInstance() }
function cache() { return getCache() }

function formatTanggal(ts) {
    if (!isNumber(ts) || ts <= 0) return '-'
    return new Date(ts).toLocaleString('id-ID', {
        timeZone: 'Asia/Jakarta',
        dateStyle: 'full',
        timeStyle: 'short'
    })
}

function formatSisa(ms) {
    if (!isNumber(ms) || ms <= 0) return '0 hari 0 jam 0 menit'
    const hari = Math.floor(ms / 86400000)
    const jam = Math.floor((ms % 86400000) / 3600000)
    const menit = Math.floor((ms % 3600000) / 60000)
    return `${hari} hari ${jam} jam ${menit} menit`
}

function rowToPublic(row) {
    if (!row) return null
    return {
        nomor: row.jid.split('@')[0],
        status: row.status,
        mulaiSewa: row.mulai_sewa,
        berakhirSewa: formatTanggal(row.expired_at),
        expiredAt: row.expired_at,
        ditambahkanOleh: row.ditambahkan_oleh,
        terakhirDiperbarui: formatTanggal(row.updated_at)
    }
}

/** Ambil 1 data user (mentah), atau null kalau belum pernah sewa. */
function get(jid) {
    return rowToPublic(sqlite().getSewa(jid))
}

/** Cek apakah sewa user masih aktif. Otomatis nonaktifin + simpan kalau udah kadaluarsa. */
function isActive(jid) {
    return cache().short.getOrCompute(`sewa:isActive:${jid}`, () => {
        const row = sqlite().getSewa(jid)
        if (!row || row.status !== 'aktif') return false
        if (isNumber(row.expired_at) && row.expired_at > 0 && row.expired_at < Date.now()) {
            sqlite().upsertSewa(jid, { status: 'nonaktif' })
            cache().short.invalidate(`sewa:isActive:${jid}`)
            return false
        }
        return true
    }, 5_000)
}

/**
 * Tambah/perpanjang sewa.
 * @param {string} jid JID user yang disewakan
 * @param {number} ms durasi tambahan dalam milidetik
 * @param {string} addedBy JID owner/admin yang menambahkan
 */
function add(jid, ms, addedBy) {
    const now = Date.now()
    const existing = sqlite().getSewa(jid)
    const sudahAktif = existing && existing.status === 'aktif' && isNumber(existing.expired_at) && existing.expired_at > now
    const baseTime = sudahAktif ? existing.expired_at : now
    const expiredAt = baseTime + ms

    const row = sqlite().upsertSewa(jid, {
        status: 'aktif',
        mulai_sewa: sudahAktif ? existing.mulai_sewa : formatTanggal(now),
        expired_at: expiredAt,
        ditambahkan_oleh: addedBy ? addedBy.split('@')[0] : '-',
        dicabut_pada: null
    })
    cache().short.invalidate(`sewa:isActive:${jid}`)

    const sisaMs = expiredAt - now
    return { ...rowToPublic(row), sisaMs, sisaText: formatSisa(sisaMs) }
}

/** Cabut sewa user. Return false kalau user memang lagi nggak sewa. */
function remove(jid) {
    const row = sqlite().getSewa(jid)
    if (!row || row.status !== 'aktif') return false
    sqlite().upsertSewa(jid, { status: 'nonaktif', dicabut_pada: Date.now() })
    cache().short.invalidate(`sewa:isActive:${jid}`)
    return true
}

/** List semua penyewa (default: yang aktif aja), diurutkan dari yang paling deket habis. */
function list(onlyActive = true) {
    return sqlite().listSewa(onlyActive).map(row => ({ jid: row.jid, ...rowToPublic(row) }))
}

/** Ada di versi lama buat kompatibilitas — SQLite selalu sinkron jadi ini no-op. */
function reload() {
    cache().short.invalidatePrefix('sewa:')
    return true
}

module.exports = { get, isActive, add, remove, list, reload, formatSisa, formatTanggal }
