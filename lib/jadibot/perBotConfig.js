// Config per-nomor-jadibot, DISIMPAN SEBAGAI FILE TERPISAH per bot (bukan nested key di satu
// config.json gede lagi): database/jadibot_config/<nomor>/config.json
//
// Bot utama (global.conn) TETAP pakai config.js (global) seperti biasa, tidak berubah.
// Tiap nomor jadibot baca/tulis file config MILIKNYA SENDIRI di sini. Field yang boleh disimpan di
// sini: owner, mods, prems, spam, gcspam, autobio, antiporn, maxwarn, wait, nameowner, numberowner,
// mail, packname, author, WelcomeAndBye, dan field custom lain yang BUKAN link/token/API key.
// Field link/token/API key (gc, channel, instagram, btc, aksesKey, neoxrKey, lolhuman, key_google,
// githubKey, panelKey, Qris, geminiKey, geminiModel, imgbbKey, imagekitPrivateKey,
// cloudinaryCloudName, cloudinaryUploadPreset, APIs, APIKeys) SENGAJA tetap global -- lihat
// GLOBAL_ONLY_FIELDS di bawah -- supaya tidak kesebar/perlu diisi ulang di tiap bot.
const fs = require('fs');
const path = require('path');

const BOT_CONFIG_DIR = path.join(__dirname, '..', '..', 'database', 'jadibot_config');

// Field yang SENGAJA TETAP GLOBAL (link, token, API key) -- tidak pernah ditulis ke file per-bot,
// dipakai juga oleh panel (server.js) sebagai referensi validasi field mana yang boleh per-bot.
const GLOBAL_ONLY_FIELDS = [
  'gc', 'channel', 'instagram',
  'btc', 'aksesKey', 'neoxrKey', 'lolhuman', 'key_google', 'githubKey', 'panelKey', 'Qris',
  'geminiKey', 'geminiModel', 'imgbbKey', 'imagekitPrivateKey', 'cloudinaryCloudName', 'cloudinaryUploadPreset',
  'APIs', 'APIKeys',
];

function normalize(num) {
  return String(num || '').split(':')[0].replace(/[^0-9]/g, '');
}

function isMainBotNumber(botNumber) {
  const mainJid = global.conn?.user?.jid;
  if (!botNumber) return true; // tidak ada info bot spesifik -> kompatibel lama (pengaturan global)
  if (!mainJid) return true; // bot utama belum konek -> anggap global, aman buat setup awal
  return normalize(mainJid) === normalize(botNumber);
}

function botDir(botNumber) {
  return path.join(BOT_CONFIG_DIR, normalize(botNumber));
}

function botConfigPath(botNumber) {
  return path.join(botDir(botNumber), 'config.json');
}

// Baca config SATU bot (file-nya sendiri). Balikin {} kalau belum pernah diatur / file belum ada.
function readBotConfig(botNumber) {
  try {
    return JSON.parse(fs.readFileSync(botConfigPath(botNumber), 'utf8')) || {};
  } catch {
    return {};
  }
}

// Timpa SEBAGIAN field config satu bot (shallow merge per key) lalu simpan ke file-nya sendiri.
// Otomatis bikin folder database/jadibot_config/<nomor>/ kalau belum ada. Field di GLOBAL_ONLY_FIELDS
// tidak akan pernah ditulis ke sini walau kebawa di `patch` (safety net, selain validasi di panel).
function writeBotConfig(botNumber, patch) {
  const bn = normalize(botNumber);
  if (!bn) throw new Error('Nomor bot tidak valid');
  const current = readBotConfig(bn);
  for (const [k, v] of Object.entries(patch || {})) {
    if (GLOBAL_ONLY_FIELDS.includes(k)) continue;
    current[k] = v;
  }
  fs.mkdirSync(botDir(bn), { recursive: true });
  fs.writeFileSync(botConfigPath(bn), JSON.stringify(current, null, 2));
  return current;
}

function deleteBotConfig(botNumber) {
  const bn = normalize(botNumber);
  try { fs.rmSync(botDir(bn), { recursive: true, force: true }); } catch { /* sudah tidak ada / gagal hapus, abaikan */ }
}

function listBotNumbers() {
  try { return fs.readdirSync(BOT_CONFIG_DIR, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name); }
  catch { return []; }
}

// Ambil nilai toggle (boolean) khusus satu bot: bot utama -> globalDefault apa adanya; jadibot yang
// SUDAH override field `key`-nya sendiri -> pakai punya dia; jadibot yang BELUM diatur -> ikut
// globalDefault dulu (supaya tidak mendadak mati/nyala buat bot yang belum sempat dikustomisasi).
function perBotToggle(key, botNumber, globalDefault) {
  if (isMainBotNumber(botNumber)) return !!globalDefault;
  const pb = readBotConfig(botNumber);
  if (Object.prototype.hasOwnProperty.call(pb, key)) return !!pb[key];
  return !!globalDefault;
}

// Sama seperti perBotToggle tapi buat nilai non-boolean (string/number), mis. maxwarn, nameowner, dll.
function perBotValue(key, botNumber, globalDefault) {
  if (isMainBotNumber(botNumber)) return globalDefault;
  const pb = readBotConfig(botNumber);
  if (Object.prototype.hasOwnProperty.call(pb, key) && pb[key] !== undefined && pb[key] !== '') return pb[key];
  return globalDefault;
}

// Migrasi SEKALI JALAN dari format lama (config.json lama -> perBot: {nomor: {...}}) ke file terpisah.
// Dipanggil dari Browser.js:loadConfig(). Tidak menimpa file yang sudah ada (kalau sudah pernah
// dimigrasikan / sudah diatur ulang manual, dibiarkan).
function migrateLegacyPerBot(legacyPerBot) {
  if (!legacyPerBot || typeof legacyPerBot !== 'object') return;
  for (const [bn, data] of Object.entries(legacyPerBot)) {
    if (!data || typeof data !== 'object') continue;
    try {
      if (fs.existsSync(botConfigPath(bn))) continue; // sudah ada file baru, jangan ditimpa
      fs.mkdirSync(botDir(bn), { recursive: true });
      fs.writeFileSync(botConfigPath(bn), JSON.stringify(data, null, 2));
    } catch (e) {
      console.error('[perBotConfig] Gagal migrasi config lama utk ' + bn + ':', e.message);
    }
  }
}

module.exports = {
  BOT_CONFIG_DIR, GLOBAL_ONLY_FIELDS,
  normalize, isMainBotNumber, botDir, botConfigPath,
  readBotConfig, writeBotConfig, deleteBotConfig, listBotNumbers,
  perBotToggle, perBotValue, migrateLegacyPerBot,
};
