'use strict';
// Penyimpanan config WelcomeAndBye: database/group/config.json
//
// Satu file, dipisah per pemilik supaya config satu bot TIDAK ikut berlaku di bot lain / di global:
//
//   {
//     "version": 1,
//     "global": { "WelcomeAndBye": [ { "Id-Group": "...@g.us", "Setwelcome": true, ... } ] },   <- bot utama
//     "bots": {
//       "628111111111": { "WelcomeAndBye": [ { "Id-Group": "...@g.us", ... } ] },               <- jadibot nomor itu
//       "628222222222": { "WelcomeAndBye": [ ... ] }
//     }
//   }
//
// User/owner yang mau menambah config Welcome & Bye sendiri cukup menambah blok nomornya di "bots"
// (lewat panel, perintah WhatsApp #setwelcome, atau edit file ini langsung). Blok nomor lain dan
// "global" tidak tersentuh. Bentuk singkat "628xxx": [ ...entri... ] (array langsung) juga dibaca.
//
// Dipakai bersama oleh SC (lib/welcomeBye.js) dan panel (lib/scWelcome.js) -> satu sumber kebenaran.
const fs = require('fs');
const path = require('path');

const GROUP_DIR = path.join(__dirname, '..', '..', 'database', 'group');
const GROUP_CONFIG_PATH = path.join(GROUP_DIR, 'config.json');
// config.json lama (sebelum jadi config.js). Dibaca HANYA sekali untuk memindahkan data WelcomeAndBye lama
// ke database/group/config.json kalau file itu belum ada. config.js tidak menyimpan data Welcome/Bye sama sekali.
const LEGACY_SC_CONFIG_PATH = path.join(__dirname, '..', '..', 'config.json');
const BOT_CONFIG_DIR = path.join(__dirname, '..', '..', 'database', 'jadibot_config');

const normalize = num => String(num || '').split(':')[0].replace(/[^0-9]/g, '');
const isList = v => Array.isArray(v);

function emptyStore() {
    return { version: 1, global: { WelcomeAndBye: [] }, bots: {} };
}

// Kumpulkan data lama (config.json global lama + database/jadibot_config/<nomor>/config.json) sekali saja,
// dipakai hanya saat database/group/config.json belum ada. Data lama TIDAK dihapus.
function migrateLegacy() {
    const store = emptyStore();
    try {
        const c = JSON.parse(fs.readFileSync(LEGACY_SC_CONFIG_PATH, 'utf8'));
        if (isList(c.WelcomeAndBye)) store.global.WelcomeAndBye = c.WelcomeAndBye;
    } catch { /* tidak ada config.json lama (normal: sekarang pakai config.js) */ }
    try {
        for (const d of fs.readdirSync(BOT_CONFIG_DIR, { withFileTypes: true })) {
            if (!d.isDirectory()) continue;
            try {
                const pb = JSON.parse(fs.readFileSync(path.join(BOT_CONFIG_DIR, d.name, 'config.json'), 'utf8'));
                if (isList(pb.WelcomeAndBye) && pb.WelcomeAndBye.length) store.bots[normalize(d.name)] = { WelcomeAndBye: pb.WelcomeAndBye };
            } catch { /* lewati bot tanpa config */ }
        }
    } catch { /* belum ada folder jadibot_config */ }
    return store;
}

function writeStore(store) {
    fs.mkdirSync(GROUP_DIR, { recursive: true });
    const tmp = GROUP_CONFIG_PATH + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
    fs.renameSync(tmp, GROUP_CONFIG_PATH);
}

function readStore() {
    let raw;
    try {
        raw = JSON.parse(fs.readFileSync(GROUP_CONFIG_PATH, 'utf8'));
    } catch (e) {
        if (e.code === 'ENOENT') {
            const migrated = migrateLegacy();
            try { writeStore(migrated); } catch (err) { console.error('[groupConfig] Gagal membuat config.json:', err.message); }
            return migrated;
        }
        // File rusak (salah edit manual): jangan timpa, pakai kosong supaya bot tetap jalan.
        console.error('[groupConfig] config.json tidak valid, dibaca kosong:', e.message);
        return emptyStore();
    }
    const store = (raw && typeof raw === 'object') ? raw : emptyStore();
    store.version ||= 1;
    if (!store.global || typeof store.global !== 'object') store.global = { WelcomeAndBye: [] };
    if (!isList(store.global.WelcomeAndBye)) store.global.WelcomeAndBye = [];
    if (!store.bots || typeof store.bots !== 'object') store.bots = {};
    return store;
}

// scope: 'global' (bot utama) atau nomor jadibot.
function listEntries(scope) {
    const store = readStore();
    if (scope === 'global' || !scope) return store.global.WelcomeAndBye;
    const b = store.bots[normalize(scope)];
    if (isList(b)) return b;                       // bentuk singkat hasil edit manual
    return b && isList(b.WelcomeAndBye) ? b.WelcomeAndBye : [];
}

function setEntries(scope, list) {
    if (!isList(list)) throw new Error('Daftar WelcomeAndBye harus berupa array');
    const store = readStore();
    if (scope === 'global' || !scope) {
        store.global.WelcomeAndBye = list;
    } else {
        const n = normalize(scope);
        if (!n) throw new Error('Nomor bot tidak valid');
        const cur = store.bots[n];
        store.bots[n] = (cur && !isList(cur) && typeof cur === 'object') ? { ...cur, WelcomeAndBye: list } : { WelcomeAndBye: list };
    }
    writeStore(store);
    return list;
}

// Hapus semua config welcome/bye milik satu bot (dipakai tombol "Reset ke default").
function deleteBot(number) {
    const n = normalize(number);
    const store = readStore();
    if (!(n in store.bots)) return false;
    delete store.bots[n];
    writeStore(store);
    return true;
}

module.exports = { GROUP_CONFIG_PATH, normalize, readStore, listEntries, setEntries, deleteBot };
