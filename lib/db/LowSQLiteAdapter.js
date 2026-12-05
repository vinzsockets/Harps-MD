/**
 * lib/db/LowSQLiteAdapter.js
 * ============================================================================
 * Adapter kompatibel dengan interface Low (read()/write(data)) dari
 * lib/lowdb/Low.js, tapi nyimpennya ke SQLite (lib/db/sqlite.js) bukan file
 * JSON tunggal.
 *
 * Dipakai di Browser.js persis seperti adapter lama:
 *   global.db = new Low(new LowSQLiteAdapter())
 *   await global.db.read()
 *   global.db.data.users[jid]...   <- tetap object JS biasa, TIDAK BERUBAH
 *   await global.db.write()
 *
 * Bedanya di dalam: write() tidak nulis ulang semua data. Adapter menyimpan
 * snapshot ringkas (hash per key) dari read/write terakhir, lalu pas write()
 * dipanggil lagi cuma baris yang benar2 berubah yang di-UPSERT ke SQLite.
 * Untuk bot dengan ribuan user tapi cuma puluhan yang aktif chat tiap menit,
 * ini bisa memangkas volume tulis-disk sampai >90% dibanding dump semua data.
 * ============================================================================
 */

const crypto = require('crypto')
const { getInstance, NAMESPACES } = require('./sqlite')

function hashOf(value) {
    return crypto.createHash('sha1').update(JSON.stringify(value)).digest('hex')
}

class LowSQLiteAdapter {
    constructor(opt = {}) {
        this.sqlite = getInstance(opt)
        this._lastHash = { users: new Map(), chats: new Map(), stats: new Map(), msgs: new Map(), sticker: new Map() }
        this._migrated = false
    }

    async read() {
        if (!this._migrated) {
            const result = this.sqlite.migrateLegacyIfNeeded({
                legacyDbPath: this.sqlite.legacyDbPath,
                legacySewaPath: this.sqlite.legacySewaPath
            })
            if (result.migrated) {
                console.log(`[SQLite] Migrasi data lama selesai — users:${result.importedUsers} chats:${result.importedChats} sewa:${result.importedSewa}`)
            }
            this._migrated = true
        }

        const data = {}
        for (const ns of NAMESPACES) {
            data[ns] = this.sqlite.allKV(ns)
            const hashMap = new Map()
            for (const [key, value] of Object.entries(data[ns])) hashMap.set(key, hashOf(value))
            this._lastHash[ns] = hashMap
        }
        return data
    }

    async write(data) {
        if (!data || typeof data !== 'object') return
        for (const ns of NAMESPACES) {
            const nsData = data[ns]
            if (!nsData || typeof nsData !== 'object') continue

            const prevHash = this._lastHash[ns] || new Map()
            const nextHash = new Map()
            const dirty = {}
            let dirtyCount = 0

            for (const [key, value] of Object.entries(nsData)) {
                const h = hashOf(value)
                nextHash.set(key, h)
                if (prevHash.get(key) !== h) {
                    dirty[key] = value
                    dirtyCount++
                }
            }

            // Key yang hilang dari object (dihapus di memory) -> hapus juga di SQLite
            const removedKeys = []
            for (const key of prevHash.keys()) {
                if (!(key in nsData)) removedKeys.push(key)
            }

            if (dirtyCount > 0) this.sqlite.bulkSetKV(ns, dirty)
            if (removedKeys.length > 0) this.sqlite.bulkDeleteKV(ns, removedKeys)

            this._lastHash[ns] = nextHash
        }
    }

    /** Statistik ringan buat dipantau (mis. lewat command owner .dbstatus). */
    stats() {
        const out = {}
        for (const ns of NAMESPACES) out[ns] = this._lastHash[ns]?.size || 0
        return out
    }
}

module.exports = { LowSQLiteAdapter }
