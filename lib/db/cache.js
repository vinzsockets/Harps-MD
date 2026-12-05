/**
 * lib/db/cache.js
 * ============================================================================
 * Cache KHUSUS milik Harps-Dispatcher — terpisah dari database.js lama
 * (yang cuma queue save/load JSON) dan terpisah dari SQLite adapter.
 *
 * Tiga tanggung jawab:
 *   1. TTL cache generik: dipakai lib/user.js, lib/groups.js, lib/sewaUsers.js,
 *      lib/userprem.js supaya pengecekan yang sering banget dipanggil per
 *      pesan (isSewa, isPremium, leaderboard) tidak perlu query SQLite tiap
 *      kali — cukup query ulang kalau data di cache sudah lewat umur (TTL).
 *   2. Scheduler nulis (write-back) global.db ke SQLite, snapshot JSON
 *      (action/database/users.json & groups.json), dan backup berkala.
 *      Dipindah kesini dari Browser.js/Harps-Dispatcher.js biar satu pintu.
 *   3. Jaring pengaman reset harian buat request_stats — reset per-baris
 *      sebenarnya sudah LAZY (lihat sqlite.js bumpRequest), tapi scheduler
 *      disini jalan tiap jam buat beberes baris yang sudah lewat hari tapi
 *      lama tidak disentuh (supaya leaderboard tetap rapi walau tidak ada
 *      yang query).
 * ============================================================================
 */

const { todayJakarta } = require('./sqlite')

class TTLCache {
    /** @param {Number} ttlMs default umur cache dalam ms */
    constructor(ttlMs = 10_000) {
        this.ttlMs = ttlMs
        this.store = new Map() // key -> { value, expiresAt }
        this.hits = 0
        this.misses = 0
    }

    get(key) {
        const entry = this.store.get(key)
        if (!entry) { this.misses++; return undefined }
        if (Date.now() > entry.expiresAt) {
            this.store.delete(key)
            this.misses++
            return undefined
        }
        this.hits++
        return entry.value
    }

    set(key, value, ttlMs = this.ttlMs) {
        this.store.set(key, { value, expiresAt: Date.now() + ttlMs })
        return value
    }

    /** Ambil dari cache, atau hitung (fn) sekali lalu simpan — pola paling sering dipakai. */
    getOrCompute(key, fn, ttlMs = this.ttlMs) {
        const cached = this.get(key)
        if (cached !== undefined) return cached
        const value = fn()
        this.set(key, value, ttlMs)
        return value
    }

    invalidate(key) {
        this.store.delete(key)
    }

    invalidatePrefix(prefix) {
        for (const key of this.store.keys()) {
            if (key.startsWith(prefix)) this.store.delete(key)
        }
    }

    clear() {
        this.store.clear()
    }

    /** Buang entri yang sudah expired — dipanggil scheduler biar Map tidak membengkak selamanya. */
    sweep() {
        const now = Date.now()
        let removed = 0
        for (const [key, entry] of this.store) {
            if (now > entry.expiresAt) { this.store.delete(key); removed++ }
        }
        return removed
    }

    statSummary() {
        const total = this.hits + this.misses
        return {
            size: this.store.size,
            hits: this.hits,
            misses: this.misses,
            hitRate: total ? +(this.hits / total * 100).toFixed(1) : 0
        }
    }
}

class DispatcherCache {
    constructor() {
        /** Cache umum berumur pendek (leaderboard, isSewa, isPremium, dsb). */
        this.short = new TTLCache(10_000)
        /** Cache untuk data yang jarang berubah (settings grup, metadata). */
        this.long = new TTLCache(120_000)

        this._timers = []
        this._lastDailyResetDate = null
    }

    /**
     * Nyalain semua scheduler background. Dipanggil sekali dari Browser.js
     * setelah global.db siap.
     * @param {Object} opt
     * @param {Function} opt.getDb  -> () => global.db (Low instance)
     * @param {import('./sqlite').HarpsSQLite} opt.sqlite
     * @param {Number} [opt.writeIntervalMs]
     * @param {Number} [opt.snapshotIntervalMs]
     * @param {Number} [opt.backupIntervalMs]
     * @param {Number} [opt.sweepIntervalMs]
     */
    start(opt) {
        const {
            getDb,
            sqlite,
            writeIntervalMs = 20_000,
            snapshotIntervalMs = 5 * 60_000,
            backupIntervalMs = 60 * 60_000,
            sweepIntervalMs = 60 * 60_000,
        } = opt

        this.sqlite = sqlite

        // 1) Write-back berkala ke SQLite (menggantikan setInterval terpisah
        //    yang tadinya ada di Browser.js & Harps-Dispatcher.js).
        this._timers.push(setInterval(async () => {
            try {
                const db = getDb()
                if (db && db.data) await db.write()
            } catch (e) {
                console.error('[DispatcherCache] Gagal write-back ke SQLite:', e.message)
            }
        }, writeIntervalMs))

        // 2) Snapshot JSON manusiawi (action/database/users.json & groups.json).
        this._timers.push(setInterval(() => {
            try {
                const result = sqlite.exportSnapshot()
                this.long.set('lastSnapshot', { ...result, at: Date.now() }, snapshotIntervalMs + 5000)
            } catch (e) {
                console.error('[DispatcherCache] Gagal export snapshot JSON:', e.message)
            }
        }, snapshotIntervalMs))

        // 3) Backup .sqlite berkala (VACUUM INTO + rotasi).
        this._timers.push(setInterval(() => {
            try { sqlite.backup(5) } catch (e) { console.error('[DispatcherCache] Gagal backup SQLite:', e.message) }
        }, backupIntervalMs))

        // 4) Sapu bersih baris request_stats yang basi + TTL cache yang expired.
        this._timers.push(setInterval(() => {
            try {
                this.short.sweep()
                this.long.sweep()
                for (const scope of sqlite.listRequestScopes()) sqlite.resetScopeDaily(scope)
            } catch (e) {
                console.error('[DispatcherCache] Gagal sweep harian:', e.message)
            }
        }, sweepIntervalMs))

        for (const t of this._timers) if (typeof t.unref === 'function') t.unref()

        return this
    }

    stop() {
        for (const t of this._timers) clearInterval(t)
        this._timers = []
    }

    hasDayChanged() {
        const today = todayJakarta()
        const changed = this._lastDailyResetDate !== null && this._lastDailyResetDate !== today
        this._lastDailyResetDate = today
        return changed
    }

    debugStats() {
        return { short: this.short.statSummary(), long: this.long.statSummary() }
    }
}

let _instance = null
function getCache() {
    if (!_instance) _instance = new DispatcherCache()
    return _instance
}

module.exports = { TTLCache, DispatcherCache, getCache }
