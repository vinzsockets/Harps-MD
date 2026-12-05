/**
 * lib/userprem.js
 * ============================================================================
 * Manajemen member Premium, terpisah dari data sewa (lib/sewaUsers.js) dan
 * terpisah dari field lama user.tprem/user.premium/user.premiumTime yang
 * sebelumnya cuma angka mentah di global.db.data.users[jid].
 *
 * KENAPA DIPISAH LAGI (bukan cuma pakai field tprem yang sudah ada):
 *   - Field tprem cuma angka biasa, tidak tahu KAPAN premium-nya berakhir,
 *     siapa yang kasih, atau alasannya — susah diaudit.
 *   - Disimpan di tabel sendiri (premium_users) supaya bisa punya masa
 *     berlaku (expiredAt) ATAU lifetime (expiredAt = null), dicatat siapa
 *     admin yang menambahkan, dan ada catatan (note) opsional.
 *
 * Field lama (user.tprem dkk) TETAP tidak disentuh/dihapus — plugin lama
 * yang membaca field itu tetap jalan. Modul ini murni tambahan lapisan yang
 * lebih rapi buat fitur premium yang baru.
 * ============================================================================
 */

const { getInstance } = require('./db/sqlite')
const { getCache } = require('./db/cache')
const { formatSisa, formatTanggal } = require('./sewaUsers')

const isNumber = x => typeof x === 'number' && !isNaN(x)

function sqlite() { return getInstance() }
function cache() { return getCache() }

function rowToPublic(row) {
    if (!row) return null
    return {
        nomor: row.jid.split('@')[0],
        status: row.status,
        ditambahkanPada: formatTanggal(row.added_at),
        ditambahkanOleh: row.added_by,
        berakhirPada: row.expired_at ? formatTanggal(row.expired_at) : 'Selamanya',
        expiredAt: row.expired_at,
        note: row.note,
        terakhirDiperbarui: formatTanggal(row.updated_at)
    }
}

/** Ambil data mentah premium 1 user, atau null kalau belum pernah jadi premium. */
function get(jid) {
    return rowToPublic(sqlite().getPremium(jid))
}

/**
 * Cek status premium aktif. expiredAt null artinya lifetime (tidak pernah
 * kadaluarsa). Otomatis nonaktifin kalau sudah lewat expiredAt.
 */
function isActive(jid) {
    return cache().short.getOrCompute(`prem:isActive:${jid}`, () => {
        const row = sqlite().getPremium(jid)
        if (!row || row.status !== 'aktif') return false
        if (isNumber(row.expired_at) && row.expired_at > 0 && row.expired_at < Date.now()) {
            sqlite().upsertPremium(jid, { status: 'nonaktif' })
            cache().short.invalidate(`prem:isActive:${jid}`)
            return false
        }
        return true
    }, 5_000)
}

/**
 * Jadikan/perpanjang user sebagai premium.
 * @param {String} jid
 * @param {Object} opt
 * @param {Number} [opt.durationMs] durasi tambahan (ms). Kalau tidak diisi -> lifetime.
 * @param {String} [opt.addedBy] JID owner/admin yang menambahkan
 * @param {String} [opt.note]
 */
function add(jid, opt = {}) {
    const { durationMs, addedBy, note } = opt
    const now = Date.now()
    const existing = sqlite().getPremium(jid)

    let expiredAt = null
    if (isNumber(durationMs) && durationMs > 0) {
        const sudahAktif = existing && existing.status === 'aktif' && isNumber(existing.expired_at) && existing.expired_at > now
        const baseTime = sudahAktif ? existing.expired_at : now
        expiredAt = baseTime + durationMs
    }

    const row = sqlite().upsertPremium(jid, {
        status: 'aktif',
        added_at: existing?.added_at || now,
        added_by: addedBy ? addedBy.split('@')[0] : (existing?.added_by || '-'),
        expired_at: expiredAt,
        note: note ?? existing?.note ?? null
    })
    cache().short.invalidate(`prem:isActive:${jid}`)

    const result = rowToPublic(row)
    if (expiredAt) {
        const sisaMs = expiredAt - now
        result.sisaMs = sisaMs
        result.sisaText = formatSisa(sisaMs)
    }
    return result
}

/** Cabut status premium. Return false kalau memang bukan premium aktif. */
function remove(jid) {
    const row = sqlite().getPremium(jid)
    if (!row || row.status !== 'aktif') return false
    sqlite().upsertPremium(jid, { status: 'nonaktif' })
    cache().short.invalidate(`prem:isActive:${jid}`)
    return true
}

/** List semua member premium (default: yang aktif aja). Lifetime (expiredAt null) ditaruh paling akhir. */
function list(onlyActive = true) {
    return sqlite().listPremium(onlyActive)
        .sort((a, b) => (a.expired_at ?? Infinity) - (b.expired_at ?? Infinity))
        .map(row => ({ jid: row.jid, ...rowToPublic(row) }))
}

function reload() {
    cache().short.invalidatePrefix('prem:')
    return true
}

module.exports = { get, isActive, add, remove, list, reload, formatSisa, formatTanggal }
