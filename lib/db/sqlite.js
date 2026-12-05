/**
 * lib/db/sqlite.js
 * ============================================================================
 * Engine database utama Harps-MD — SQLite (better-sqlite3), menggantikan
 * database.json/lowdb sebagai sumber data utama.
 *
 * KENAPA PINDAH DARI JSON FLAT FILE:
 *   1. database.json lama ditulis ULANG SELURUHNYA setiap kali auto-save
 *      (JSON.stringify(seluruh data) -> writeFileSync). Begitu jumlah user
 *      sudah ribuan dengan ratusan field RPG masing-masing, ukuran file bisa
 *      puluhan MB. Nulis file sebesar itu bersifat SYNCHRONOUS dan bisa
 *      memblokir event loop cukup lama sampai keepalive/ping ke WhatsApp
 *      telat terkirim -> salah satu penyebab umum koneksi tiba-tiba putus.
 *   2. Kalau proses mati (crash/kill) di tengah proses tulis, file JSON bisa
 *      korup total dan SEMUA data hilang (tidak ada atomicity).
 *   3. Tidak ada index -> butuh scan seluruh object tiap kali mau bikin
 *      leaderboard/statistik.
 *
 * SQLite (mode WAL) menjawab ketiganya: commit per-baris yang berubah saja
 * (bukan dump semua data), atomic & crash-safe secara desain, dan bisa
 * di-index untuk query cepat (leaderboard request terbanyak dsb).
 *
 * Lapisan atas (Harps-Dispatcher.js, lib/user.js, lib/groups.js, dst) TETAP
 * memakai bentuk object JS biasa (global.db.data.users[jid], dst) — hanya
 * mesin penyimpanannya di bawah yang berubah. Ini penting supaya plugin lama
 * yang mengakses global.db.data langsung tidak perlu diubah sama sekali.
 *
 * File JSON di action/database/users.json & action/database/groups.json
 * TETAP dibuat secara otomatis (lihat exportSnapshot), tapi sifatnya cuma
 * SALINAN untuk dibaca manusia / backup — bukan sumber data yang dipakai
 * bot saat berjalan. Sumber datanya selalu SQLite.
 * ============================================================================
 */

const path = require('path')
const fs = require('fs')

const DEFAULT_DB_DIR = path.join(__dirname, '..', '..', 'action', 'database')
const DEFAULT_DB_FILE = path.join(DEFAULT_DB_DIR, 'harpsmd.sqlite')
const DEFAULT_BACKUP_DIR = path.join(DEFAULT_DB_DIR, 'backups')

const NAMESPACES = ['users', 'chats', 'stats', 'msgs', 'sticker']

function todayJakarta(ts) {
    return new Date(ts || Date.now()).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

function ensureDir(dir) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
}

function loadBetterSqlite3() {
    try {
        return require('better-sqlite3')
    } catch (e) {
        const msg = [
            '',
            '╭──────────────────────────────────────────────────────────────╮',
            '│  [ Harps-MD ] Modul "better-sqlite3" belum terinstall.        │',
            '│  Jalankan salah satu:                                         │',
            '│     npm install better-sqlite3                                │',
            '│     yarn add better-sqlite3                                   │',
            '│  Lalu jalankan ulang bot.                                     │',
            '╰──────────────────────────────────────────────────────────────╯',
            ''
        ].join('\n')
        console.error(msg)
        throw e
    }
}

class HarpsSQLite {
    /**
     * @param {Object} opt
     * @param {String} [opt.file] path ke file .sqlite
     * @param {Boolean} [opt.readonly]
     */
    constructor(opt = {}) {
        const Database = loadBetterSqlite3()
        this.file = opt.file || DEFAULT_DB_FILE
        ensureDir(path.dirname(this.file))
        this.db = new Database(this.file, { readonly: !!opt.readonly, fileMustExist: false })
        this._stmtCache = new Map()
        this._configurePragmas()
        this._migrate()
    }

    _configurePragmas() {
        // WAL = penulis & pembaca tidak saling mengunci, jauh lebih tahan
        // banting untuk pola akses bot (banyak read, banyak write kecil2).
        this.db.pragma('journal_mode = WAL')
        this.db.pragma('synchronous = NORMAL')
        this.db.pragma('foreign_keys = ON')
        this.db.pragma('busy_timeout = 5000')
        this.db.pragma('cache_size = -8000') // ~8MB page cache
    }

    /** Cache prepared statement biar tidak re-parse SQL tiap panggil (bagian dari "cache tersendiri"). */
    prep(sql) {
        let stmt = this._stmtCache.get(sql)
        if (!stmt) {
            stmt = this.db.prepare(sql)
            this._stmtCache.set(sql, stmt)
        }
        return stmt
    }

    _migrate() {
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS kv_store (
                namespace   TEXT NOT NULL,
                key         TEXT NOT NULL,
                value       TEXT NOT NULL,
                updated_at  INTEGER NOT NULL,
                PRIMARY KEY (namespace, key)
            );
            CREATE INDEX IF NOT EXISTS idx_kv_namespace ON kv_store(namespace);

            CREATE TABLE IF NOT EXISTS request_stats (
                scope           TEXT NOT NULL,
                jid             TEXT NOT NULL,
                today_count     INTEGER NOT NULL DEFAULT 0,
                total_count     INTEGER NOT NULL DEFAULT 0,
                reset_date      TEXT,
                last_request_at INTEGER,
                PRIMARY KEY (scope, jid)
            );
            CREATE INDEX IF NOT EXISTS idx_request_stats_leaderboard
                ON request_stats(scope, today_count DESC);

            CREATE TABLE IF NOT EXISTS sewa_users (
                jid              TEXT PRIMARY KEY,
                status           TEXT NOT NULL DEFAULT 'nonaktif',
                mulai_sewa       TEXT,
                expired_at       INTEGER,
                ditambahkan_oleh TEXT,
                dicabut_pada     INTEGER,
                updated_at       INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_sewa_status ON sewa_users(status);

            CREATE TABLE IF NOT EXISTS premium_users (
                jid         TEXT PRIMARY KEY,
                status      TEXT NOT NULL DEFAULT 'nonaktif',
                added_at    INTEGER,
                added_by    TEXT,
                expired_at  INTEGER,
                note        TEXT,
                updated_at  INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_premium_status ON premium_users(status);

            CREATE TABLE IF NOT EXISTS meta (
                k TEXT PRIMARY KEY,
                v TEXT
            );
        `)
    }

    // ---------------------------------------------------------------- KV --

    getKV(namespace, key) {
        const row = this.prep('SELECT value FROM kv_store WHERE namespace = ? AND key = ?').get(namespace, key)
        if (!row) return undefined
        try { return JSON.parse(row.value) } catch { return undefined }
    }

    /** Ambil semua entri satu namespace sebagai { [key]: value } — dipakai buat hydrate global.db.data.* */
    allKV(namespace) {
        const rows = this.prep('SELECT key, value FROM kv_store WHERE namespace = ?').all(namespace)
        const out = {}
        for (const row of rows) {
            try { out[row.key] = JSON.parse(row.value) } catch { /* skip corrupt row */ }
        }
        return out
    }

    setKV(namespace, key, value) {
        this.prep(`
            INSERT INTO kv_store (namespace, key, value, updated_at)
            VALUES (@namespace, @key, @value, @updatedAt)
            ON CONFLICT(namespace, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
        `).run({ namespace, key, value: JSON.stringify(value), updatedAt: Date.now() })
    }

    deleteKV(namespace, key) {
        this.prep('DELETE FROM kv_store WHERE namespace = ? AND key = ?').run(namespace, key)
    }

    /**
     * Tulis banyak entri sekaligus dalam SATU transaction. Dipakai oleh
     * LowSQLiteAdapter.write() untuk hanya menyentuh baris yang berubah,
     * bukan dump seluruh database seperti JSON.stringify lama.
     * @param {String} namespace
     * @param {Object} entries { [key]: value }
     */
    bulkSetKV(namespace, entries) {
        const upsert = this.prep(`
            INSERT INTO kv_store (namespace, key, value, updated_at)
            VALUES (@namespace, @key, @value, @updatedAt)
            ON CONFLICT(namespace, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
        `)
        const tx = this.db.transaction((rows) => {
            for (const row of rows) upsert.run(row)
        })
        const now = Date.now()
        const rows = Object.entries(entries).map(([key, value]) => ({
            namespace, key, value: JSON.stringify(value), updatedAt: now
        }))
        if (rows.length) tx(rows)
    }

    bulkDeleteKV(namespace, keys) {
        if (!keys.length) return
        const del = this.prep('DELETE FROM kv_store WHERE namespace = ? AND key = ?')
        const tx = this.db.transaction((ks) => { for (const k of ks) del.run(namespace, k) })
        tx(keys)
    }

    // ------------------------------------------------------- request_stats --

    /**
     * Tambah 1 hitungan request untuk jid pada scope tertentu ('global' atau
     * JID grup). Otomatis reset today_count kalau tanggalnya (WIB) sudah
     * beda dari reset_date tersimpan — reset LAZY seperti pola sewaDB.isActive(),
     * jadi tetap benar walau bot baru nyala lagi setelah lewat tengah malam
     * (tidak bergantung pada setTimeout yang bisa "kelewat" saat proses mati).
     */
    bumpRequest(scope, jid, ts = Date.now()) {
        const today = todayJakarta(ts)
        const row = this.prep('SELECT * FROM request_stats WHERE scope = ? AND jid = ?').get(scope, jid)
        if (!row) {
            this.prep(`
                INSERT INTO request_stats (scope, jid, today_count, total_count, reset_date, last_request_at)
                VALUES (?, ?, 1, 1, ?, ?)
            `).run(scope, jid, today, ts)
            return { todayCount: 1, totalCount: 1, resetDate: today }
        }
        const isNewDay = row.reset_date !== today
        const todayCount = isNewDay ? 1 : row.today_count + 1
        const totalCount = row.total_count + 1
        this.prep(`
            UPDATE request_stats SET today_count = ?, total_count = ?, reset_date = ?, last_request_at = ?
            WHERE scope = ? AND jid = ?
        `).run(todayCount, totalCount, today, ts, scope, jid)
        return { todayCount, totalCount, resetDate: today }
    }

    /** Baca statistik request tanpa menambah hitungan (dengan lazy-reset kalau sudah ganti hari). */
    getRequestStats(scope, jid, ts = Date.now()) {
        const today = todayJakarta(ts)
        const row = this.prep('SELECT * FROM request_stats WHERE scope = ? AND jid = ?').get(scope, jid)
        if (!row) return { todayCount: 0, totalCount: 0, resetDate: today }
        if (row.reset_date !== today) return { todayCount: 0, totalCount: row.total_count, resetDate: row.reset_date }
        return { todayCount: row.today_count, totalCount: row.total_count, resetDate: row.reset_date }
    }

    /**
     * Leaderboard "request terbanyak" untuk satu scope. Baris yang reset_date-nya
     * bukan hari ini dianggap today_count = 0 (belum sempat di-lazy-reset karena
     * belum ada request baru) supaya leaderboard tidak menampilkan data basi.
     */
    getLeaderboard(scope, limit = 10, ts = Date.now()) {
        const today = todayJakarta(ts)
        const rows = this.prep(`
            SELECT jid,
                   CASE WHEN reset_date = ? THEN today_count ELSE 0 END AS today_count,
                   total_count, last_request_at
            FROM request_stats
            WHERE scope = ?
            ORDER BY today_count DESC, total_count DESC
            LIMIT ?
        `).all(today, scope, limit)
        return rows.map(r => ({ jid: r.jid, todayCount: r.today_count, totalCount: r.total_count, lastRequestAt: r.last_request_at }))
    }

    /** Reset paksa semua today_count pada satu scope (dipakai cron harian sebagai jaring pengaman). */
    resetScopeDaily(scope, ts = Date.now()) {
        const today = todayJakarta(ts)
        const info = this.prep(`
            UPDATE request_stats SET today_count = 0, reset_date = ?
            WHERE scope = ? AND reset_date != ?
        `).run(today, scope, today)
        return info.changes
    }

    /** Semua scope grup yang tersimpan (dipakai reset-all harian). */
    listRequestScopes() {
        return this.prep('SELECT DISTINCT scope FROM request_stats').all().map(r => r.scope)
    }

    // ----------------------------------------------------------- sewa_users --

    getSewa(jid) {
        return this.prep('SELECT * FROM sewa_users WHERE jid = ?').get(jid) || null
    }

    upsertSewa(jid, fields) {
        const now = Date.now()
        const existing = this.getSewa(jid)
        const merged = {
            jid,
            status: fields.status ?? existing?.status ?? 'nonaktif',
            mulai_sewa: fields.mulai_sewa ?? existing?.mulai_sewa ?? null,
            expired_at: fields.expired_at ?? existing?.expired_at ?? null,
            ditambahkan_oleh: fields.ditambahkan_oleh ?? existing?.ditambahkan_oleh ?? null,
            dicabut_pada: 'dicabut_pada' in fields ? fields.dicabut_pada : (existing?.dicabut_pada ?? null),
            updated_at: now
        }
        this.prep(`
            INSERT INTO sewa_users (jid, status, mulai_sewa, expired_at, ditambahkan_oleh, dicabut_pada, updated_at)
            VALUES (@jid, @status, @mulai_sewa, @expired_at, @ditambahkan_oleh, @dicabut_pada, @updated_at)
            ON CONFLICT(jid) DO UPDATE SET
                status = excluded.status,
                mulai_sewa = excluded.mulai_sewa,
                expired_at = excluded.expired_at,
                ditambahkan_oleh = excluded.ditambahkan_oleh,
                dicabut_pada = excluded.dicabut_pada,
                updated_at = excluded.updated_at
        `).run(merged)
        return this.getSewa(jid)
    }

    listSewa(onlyActive = true) {
        const rows = onlyActive
            ? this.prep("SELECT * FROM sewa_users WHERE status = 'aktif'").all()
            : this.prep('SELECT * FROM sewa_users').all()
        return rows.sort((a, b) => (a.expired_at || 0) - (b.expired_at || 0))
    }

    // -------------------------------------------------------- premium_users --

    getPremium(jid) {
        return this.prep('SELECT * FROM premium_users WHERE jid = ?').get(jid) || null
    }

    upsertPremium(jid, fields) {
        const now = Date.now()
        const existing = this.getPremium(jid)
        const merged = {
            jid,
            status: fields.status ?? existing?.status ?? 'nonaktif',
            added_at: fields.added_at ?? existing?.added_at ?? now,
            added_by: fields.added_by ?? existing?.added_by ?? null,
            expired_at: 'expired_at' in fields ? fields.expired_at : (existing?.expired_at ?? null),
            note: fields.note ?? existing?.note ?? null,
            updated_at: now
        }
        this.prep(`
            INSERT INTO premium_users (jid, status, added_at, added_by, expired_at, note, updated_at)
            VALUES (@jid, @status, @added_at, @added_by, @expired_at, @note, @updated_at)
            ON CONFLICT(jid) DO UPDATE SET
                status = excluded.status,
                added_at = excluded.added_at,
                added_by = excluded.added_by,
                expired_at = excluded.expired_at,
                note = excluded.note,
                updated_at = excluded.updated_at
        `).run(merged)
        return this.getPremium(jid)
    }

    listPremium(onlyActive = true) {
        const rows = onlyActive
            ? this.prep("SELECT * FROM premium_users WHERE status = 'aktif'").all()
            : this.prep('SELECT * FROM premium_users').all()
        return rows.sort((a, b) => (a.expired_at || 0) - (b.expired_at || 0))
    }

    // -------------------------------------------------------------- meta --

    getMeta(k) {
        const row = this.prep('SELECT v FROM meta WHERE k = ?').get(k)
        return row ? row.v : null
    }

    setMeta(k, v) {
        this.prep(`
            INSERT INTO meta (k, v) VALUES (?, ?)
            ON CONFLICT(k) DO UPDATE SET v = excluded.v
        `).run(k, String(v))
    }

    // --------------------------------------------------------- snapshot --

    /**
     * Ekspor snapshot JSON yang enak dibaca manusia ke action/database/users.json
     * dan action/database/groups.json. INI BUKAN sumber data bot — cuma salinan
     * untuk dilihat/backup/dibawa ke tool lain. Dipanggil berkala oleh
     * lib/db/cache.js, bukan pada tiap pesan (supaya tidak membebani I/O).
     */
    exportSnapshot(targetDir = DEFAULT_DB_DIR) {
        ensureDir(targetDir)
        const users = this.allKV('users')
        const chats = this.allKV('chats')
        // groups.json: tiap grup wajib punya id + nama, plus status notifsholat & closegc
        // (on/off). Pakai data live di memori kalau ada (lebih baru dari SQLite).
        const groupSettings = require('../groupSettings')
        const live = global.db && global.db.data && global.db.data.chats
        const source = live && Object.keys(live).length ? live : chats
        for (const [jid, chat] of Object.entries(source)) {
            if (jid.endsWith('@g.us')) groupSettings.ensureGroupFields(chat, jid)
        }
        const groups = groupSettings.buildGroupsSnapshot(source)

        const usersPath = path.join(targetDir, 'users.json')
        const groupsPath = path.join(targetDir, 'groups.json')
        const tmpUsers = usersPath + '.tmp'
        const tmpGroups = groupsPath + '.tmp'

        fs.writeFileSync(tmpUsers, JSON.stringify(users, null, 2))
        fs.renameSync(tmpUsers, usersPath) // rename = atomic di filesystem yang sama, aman dari corrupt write
        fs.writeFileSync(tmpGroups, JSON.stringify(groups, null, 2))
        fs.renameSync(tmpGroups, groupsPath)

        return { usersPath, groupsPath, userCount: Object.keys(users).length, groupCount: Object.keys(groups).length }
    }

    // ------------------------------------------------------------ backup --

    /** Copy file .sqlite (pakai VACUUM INTO, konsisten walau lagi ada write) + rotasi backup lama. */
    backup(keep = 5, dir = DEFAULT_BACKUP_DIR) {
        ensureDir(dir)
        const stamp = new Date().toISOString().replace(/[:.]/g, '-')
        const dest = path.join(dir, `harpsmd-${stamp}.sqlite`)
        try {
            this.db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`)
        } catch (e) {
            console.error('[HarpsSQLite] Backup gagal:', e.message)
            return null
        }
        try {
            const files = fs.readdirSync(dir).filter(f => f.startsWith('harpsmd-') && f.endsWith('.sqlite')).sort()
            while (files.length > keep) fs.unlinkSync(path.join(dir, files.shift()))
        } catch { /* non-fatal */ }
        return dest
    }

    // --------------------------------------------------------- migration --

    /**
     * Migrasi satu kali dari database.json (lowdb lama) + sewaData.json +
     * store.json legacy ke SQLite, kalau SQLite masih kosong. Ditandai lewat
     * tabel meta supaya tidak diulang tiap start.
     */
    migrateLegacyIfNeeded({ legacyDbPath, legacySewaPath } = {}) {
        if (this.getMeta('migrated_legacy_json') === '1') return { migrated: false, reason: 'already-migrated' }

        let importedUsers = 0, importedChats = 0, importedSewa = 0
        try {
            if (legacyDbPath && fs.existsSync(legacyDbPath)) {
                const raw = JSON.parse(fs.readFileSync(legacyDbPath, 'utf-8'))
                if (raw.users && typeof raw.users === 'object') {
                    this.bulkSetKV('users', raw.users)
                    importedUsers = Object.keys(raw.users).length
                }
                if (raw.chats && typeof raw.chats === 'object') {
                    this.bulkSetKV('chats', raw.chats)
                    importedChats = Object.keys(raw.chats).length
                }
                for (const ns of ['stats', 'msgs', 'sticker']) {
                    if (raw[ns] && typeof raw[ns] === 'object') this.bulkSetKV(ns, raw[ns])
                }
                try { fs.renameSync(legacyDbPath, legacyDbPath + '.migrated') } catch { /* ignore */ }
            }
        } catch (e) {
            console.error('[HarpsSQLite] Gagal migrasi database.json lama:', e.message)
        }

        try {
            if (legacySewaPath && fs.existsSync(legacySewaPath)) {
                const raw = JSON.parse(fs.readFileSync(legacySewaPath, 'utf-8'))
                const users = raw.users || {}
                for (const [jid, u] of Object.entries(users)) {
                    this.upsertSewa(jid, {
                        status: u.status || 'nonaktif',
                        mulai_sewa: u.mulaiSewa || null,
                        expired_at: u.expiredAt || null,
                        ditambahkan_oleh: u.ditambahkanOleh || null
                    })
                    importedSewa++
                }
                try { fs.renameSync(legacySewaPath, legacySewaPath + '.migrated') } catch { /* ignore */ }
            }
        } catch (e) {
            console.error('[HarpsSQLite] Gagal migrasi sewaData.json lama:', e.message)
        }

        this.setMeta('migrated_legacy_json', '1')
        this.setMeta('migrated_at', String(Date.now()))
        return { migrated: true, importedUsers, importedChats, importedSewa }
    }

    close() {
        try { this.db.close() } catch { /* ignore */ }
    }
}

let _instance = null
/** Singleton — semua modul (user.js, groups.js, dst) pakai koneksi yang sama. */
function getInstance(opt) {
    if (!_instance) _instance = new HarpsSQLite(opt)
    return _instance
}

module.exports = { HarpsSQLite, getInstance, todayJakarta, NAMESPACES, DEFAULT_DB_FILE, DEFAULT_DB_DIR }
