/**
 * lib/sewaDB.js
 * ============================================================================
 * DEPRECATED — file ini sekarang cuma re-export dari lib/sewaUsers.js
 * (implementasi baru yang sudah pindah ke SQLite, lihat file itu untuk
 * detail & alasannya).
 *
 * Dibiarkan ada supaya plugin lama di luar paket ini yang masih
 * require('./lib/sewaDB') atau require('../lib/sewaDB') TIDAK PERLU DIUBAH
 * dan tetap jalan seperti biasa. Untuk kode baru, require('./lib/sewaUsers')
 * langsung saja.
 * ============================================================================
 */

module.exports = require('./sewaUsers')
