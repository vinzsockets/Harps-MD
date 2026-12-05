'use strict';
// =====================================================================
//  Saklar "Bot Utama" (config.js -> global.BotUtama = 'Enable' | 'Disable')
//
//  Enable  (default) : bot utama login ke WhatsApp seperti biasa (butuh 1 nomor + pairing/QR).
//  Disable           : bot utama TIDAK login dan TIDAK menanyakan pairing/QR. SC tetap hidup
//                      (database, plugin, bridge panel, dan semua sesi JadiBot) -- cocok untuk server
//                      tambahan di node lain yang hanya dipakai menampung JadiBot, jadi tidak perlu
//                      beli nomor baru untuk tiap server.
//
//  Nilai yang dianggap "mati": "Disable", "Disabled", "off", "false", "no", "0", false, 0 (huruf besar/kecil
//  bebas). Field kosong / tidak ada -> Enable, supaya config lama tetap berjalan seperti sebelumnya.
// =====================================================================
const OFF = new Set(['disable', 'disabled', 'off', 'false', 'no', 'nonaktif', '0']);

function isEnabled(value) {
    if (value === undefined || value === null || value === '') return true;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    return !OFF.has(String(value).trim().toLowerCase());
}

// Socket "kosong" pengganti global.conn waktu bot utama dimatikan: tidak pernah tersambung, tapi punya
// antarmuka event (ev.on/off) supaya Harps-Dispatcher & plugin loader tetap bisa dipasang tanpa error.
function makeIdleConn() {
    const EventEmitter = require('events');
    const ev = new EventEmitter();
    ev.setMaxListeners(0);
    return {
        idle: true,
        ev,
        user: null,
        ws: { isOpen: false, close() {} },
        authState: { creds: { registered: true } },
        sendMessage: async () => { throw new Error('Bot Utama dinonaktifkan (config.js BotUtama = Disable)'); },
    };
}

module.exports = { isEnabled, makeIdleConn };
