// store.js — penyimpanan akun & status panel web (database/webpanel.json).
// Password TIDAK disimpan polos: di-hash pakai scrypt + salt acak.
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const FILE = path.join(__dirname, '..', '..', 'database', 'webpanel.json')

function read() {
    try { return JSON.parse(fs.readFileSync(FILE, 'utf8')) } catch { return {} }
}
function write(data) {
    fs.mkdirSync(path.dirname(FILE), { recursive: true })
    const tmp = FILE + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 })
    fs.renameSync(tmp, FILE)
}
function patch(obj) {
    const d = read()
    Object.assign(d, obj)
    write(d)
    return d
}

function hashPassword(pw) {
    const salt = crypto.randomBytes(16)
    const hash = crypto.scryptSync(pw, salt, 64)
    return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`
}
function checkHash(pw, stored) {
    try {
        const [, saltHex, hashHex] = String(stored).split('$')
        const expected = Buffer.from(hashHex, 'hex')
        const got = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), expected.length)
        return crypto.timingSafeEqual(got, expected)
    } catch { return false }
}

const USER_RE = /^[A-Za-z0-9_.-]{3,32}$/
function validateCredentials(user, pass) {
    if (!USER_RE.test(user || '')) return 'Username 3-32 karakter: huruf, angka, titik, strip, underscore.'
    if (typeof pass !== 'string' || pass.length < 8) return 'Password minimal 8 karakter.'
    if (pass.length > 128) return 'Password maksimal 128 karakter.'
    if (pass.toLowerCase() === String(user).toLowerCase()) return 'Password tidak boleh sama dengan username.'
    return null
}

function hasCredentials() {
    const d = read()
    return !!(d.user && d.pass)
}
function setCredentials(user, pass) {
    const err = validateCredentials(user, pass)
    if (err) throw new Error(err)
    patch({ user, pass: hashPassword(pass), credUpdatedAt: Date.now() })
}
// Selalu hitung hash (walau user salah) supaya waktu responsnya seragam.
function verify(user, pass) {
    const d = read()
    const dummy = 'scrypt$00000000000000000000000000000000$' + '00'.repeat(64)
    const okPass = checkHash(String(pass || ''), d.pass || dummy)
    const okUser = !!d.user && d.user.length === String(user || '').length &&
        crypto.timingSafeEqual(Buffer.from(d.user), Buffer.from(String(user || '')))
    return okPass && okUser
}
function getUser() { return read().user || null }

module.exports = { read, write, patch, hasCredentials, setCredentials, verify, getUser, validateCredentials, USER_RE, FILE }
