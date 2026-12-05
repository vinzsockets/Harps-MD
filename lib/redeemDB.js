// lib/redeemDB.js
//
// Nyimpen stok tiap tier hadiah + daftar kode yang sudah dipakai,
// biar beneran global buat semua user bot — bukan per-device kayak
// stok tarikan di web. Polanya sama kayak lib/sewaDB.js: baca/tulis
// file JSON secara sync, di-cache di memori biar gak buka file
// tiap kali dipanggil.

const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'database', 'redeemData.json');

// Ganti angka di sini kalau mau ubah total hadiah yang bisa
// ditukar. Idealnya samain sama TIERS di web (spin.html), meski
// gak wajib identik — ini yang jadi batas "beneran" (stok di web
// cuma ngebatasin berapa kali satu device bisa narik).
const DEFAULT_STOCK = {
  common: 1000,
  rare: 100,
  epic: 50,
  cheat: 50,
  secret: 10,
};

let cache = null;

function ensureDir() {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function save() {
  ensureDir();
  fs.writeFileSync(DB_PATH, JSON.stringify(cache, null, 2));
}

function load() {
  if (cache) return cache;
  ensureDir();
  if (!fs.existsSync(DB_PATH)) {
    cache = { stock: { ...DEFAULT_STOCK }, redeemed: {} };
    save();
    return cache;
  }
  try {
    cache = JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
  } catch (e) {
    cache = { stock: { ...DEFAULT_STOCK }, redeemed: {} };
  }
  // Jaga-jaga kalau ada tier baru yang belum ada di file lama
  for (const key of Object.keys(DEFAULT_STOCK)) {
    if (typeof cache.stock[key] !== 'number') cache.stock[key] = DEFAULT_STOCK[key];
  }
  if (!cache.redeemed) cache.redeemed = {};
  return cache;
}

function getStock(tier) {
  return load().stock[tier] ?? 0;
}

function getAllStock() {
  return { ...load().stock };
}

function isRedeemed(code) {
  return Boolean(load().redeemed[code]);
}

function getAllRedeemed() {
  return { ...load().redeemed };
}

// Klaim satu kode untuk satu user.
// Balikin { ok: true } kalau berhasil,
// atau { ok: false, reason: 'used' | 'empty' | 'unknown_tier' } kalau gagal.
function claim(code, tier, sender) {
  const db = load();
  if (typeof db.stock[tier] !== 'number') return { ok: false, reason: 'unknown_tier' };
  if (db.redeemed[code]) return { ok: false, reason: 'used' };
  if (db.stock[tier] <= 0) return { ok: false, reason: 'empty' };
  db.stock[tier] -= 1;
  db.redeemed[code] = { tier, sender, at: Date.now() };
  save();
  return { ok: true };
}

module.exports = { DEFAULT_STOCK, getStock, getAllStock, isRedeemed, getAllRedeemed, claim };
