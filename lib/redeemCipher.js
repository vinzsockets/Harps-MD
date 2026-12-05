// lib/redeemCipher.js
//
// Cipher yang sama persis dengan yang dipakai di halaman web Spin,
// dibangun dari open.js kamu — tapi dipisah jadi 2 tabel (ANGKA &
// HURUF) karena beberapa key di file aslinya kepakai dua kali
// ('9', '7', '11' — sekali buat angka, sekali buat huruf), jadi
// kalau digabung satu object salah satu nilainya ketimpa.
//
// Format kode yang dibaca di sini: HURUF~ANGKA
//   HURUF = nama tier (mis. "SECRET"), di-encode huruf demi huruf
//   ANGKA = nonce acak, biar tiap kode beda
//   tiap karakter di dalam satu bagian dipisah "-"
// Contoh: "05-19-21-04-19-44~1-7-22-11" -> tier "SECRET"

const LETTER_CODE = {
  A: '01', B: '10', C: '21', D: '12', E: '19', F: '9', G: '02', H: '7',
  I: '14', J: '16', K: '51', L: '24', M: '90', N: '55', O: '11', P: '66',
  Q: '03', R: '04', S: '05', T: '44', U: '06', V: '07', W: '08', X: '09',
  Y: '88', Z: '87', ' ': '23', '.': '32', ',': '39',
};

const NUMBER_CODE = {
  0: '7', 1: '9', 2: '3', 3: '1', 4: '22', 5: '4', 6: '2', 7: '5', 8: '6', 9: '11', 10: '8',
};

function invertMap(map) {
  const out = {};
  for (const key of Object.keys(map)) out[map[key]] = key;
  return out;
}

const CODE_TO_LETTER = invertMap(LETTER_CODE);
const CODE_TO_NUMBER = invertMap(NUMBER_CODE);

function encodeLetters(text) {
  return String(text).toUpperCase().split('').map((ch) => LETTER_CODE[ch]).filter(Boolean).join('-');
}

function decodeLetters(codeStr) {
  if (!codeStr) return '';
  return codeStr.split('-').map((c) => CODE_TO_LETTER[c] || '').join('');
}

function encodeDigits(numStr) {
  return String(numStr).split('').map((d) => NUMBER_CODE[d]).filter(Boolean).join('-');
}

function decodeDigits(codeStr) {
  if (!codeStr) return '';
  return codeStr.split('-').map((c) => CODE_TO_NUMBER[c] || '').join('');
}

// Bikin kode baru untuk satu tier — disediakan di sini juga (bukan
// cuma di web) kalau suatu saat kamu mau bot yang generate kode,
// misalnya buat command owner ".givecode secret".
function generateWinCode(tierLabel) {
  const nonce = String(Math.floor(1000 + Math.random() * 9000));
  return `${encodeLetters(tierLabel)}~${encodeDigits(nonce)}`;
}

// Baca kode hasil generateWinCode() / hasil tarikan di web.
// Balikin { tier, nonce } kalau formatnya valid, atau null kalau
// bukan format yang dikenal. `tier` dibalikin lowercase (mis.
// "secret") biar langsung cocok sama key di TIERS/redeemDB.
function decodeWinCode(code) {
  if (typeof code !== 'string') return null;
  const parts = code.trim().split('~');
  if (parts.length !== 2) return null;
  const word = decodeLetters(parts[0]);
  const nonce = decodeDigits(parts[1]);
  if (!word || !nonce) return null;
  return { tier: word.toLowerCase(), nonce };
}

module.exports = {
  LETTER_CODE,
  NUMBER_CODE,
  encodeLetters,
  decodeLetters,
  encodeDigits,
  decodeDigits,
  generateWinCode,
  decodeWinCode,
};
