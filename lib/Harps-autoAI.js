/**
 * lib/Harps-autoAI.js
 * ============================================================================
 * ASUMSI (permintaan awal cuma bilang "bikin Harps-autoAI.js" tanpa detail
 * fiturnya harus ngapain, jadi ini interpretasi yang saya ambil — kasih tau
 * kalau maksudnya beda): modul "auto-reply AI" — bot otomatis membalas pakai
 * AI TANPA perlu command/prefix, kalau:
 *   - Chat pribadi (DM): selalu aktif (asal provider sudah disambungkan)
 *   - Grup: cuma kalau chat.autoAI diaktifkan DAN bot di-mention atau
 *     pesannya me-reply pesan bot
 *
 * PROVIDER AI-NYA SENGAJA TIDAK DI-HARDCODE ke API/endpoint tertentu, karena
 * saya tidak tahu API AI mana yang mau dipakai (Neoxr, OpenAI-compatible,
 * dst — config.js tidak ikut ter-upload). Sambungkan providernya sendiri:
 *
 *   const autoAI = require('./lib/Harps-autoAI')
 *   autoAI.setProvider(async (prompt, ctx) => {
 *     // ctx: { sender, chat, isGroup, history: [{role,text}, ...] }
 *     let res = await fetch(global.API('neoxr', '/ai/chatbot', { text: prompt, id: ctx.chat }, 'apikey')).then(r => r.json())
 *     return res.message || res.result || null
 *   })
 *
 * Selama setProvider() belum pernah dipanggil, modul ini no-op total (tidak
 * pernah membalas apa pun) — supaya tidak "menyala sendiri" secara tidak
 * terduga sebelum kalian benar-benar menyambungkan API AI-nya.
 *
 * Sudah disambungkan ke titik pemanggilan di Harps-Dispatcher.js (dipanggil
 * kalau pesan TIDAK match command apa pun).
 * ============================================================================
 */

let _provider = null

const HISTORY_LIMIT = 6        // simpan 6 pertukaran terakhir per chat buat konteks percakapan
const RATE_WINDOW_MS = 30_000
const RATE_MAX = 3             // maksimal 3 request AI per user per 30 detik (anti-abuse/cost blowup)

const _history = new Map()     // chat jid -> [{role, text}]
const _rateTracker = new Map() // sender jid -> timestamps[]

/** Daftarkan fungsi provider AI: async (prompt, ctx) => string|null. Wajib dipanggil dulu sebelum fitur ini aktif. */
function setProvider(fn) {
    if (typeof fn !== 'function') throw new Error('Provider harus berupa async function (prompt, ctx) => string')
    _provider = fn
}

function isConfigured() {
    return typeof _provider === 'function'
}

function isRateLimited(jid) {
    const now = Date.now()
    let arr = _rateTracker.get(jid)
    if (!arr) { arr = []; _rateTracker.set(jid, arr) }
    while (arr.length && now - arr[0] > RATE_WINDOW_MS) arr.shift()
    arr.push(now)
    if (arr.length > 50) arr.splice(0, arr.length - 50) // batas aman memory per-jid
    return arr.length > RATE_MAX
}

function pushHistory(chatJid, role, text) {
    let h = _history.get(chatJid)
    if (!h) { h = []; _history.set(chatJid, h) }
    h.push({ role, text })
    if (h.length > HISTORY_LIMIT * 2) h.splice(0, h.length - HISTORY_LIMIT * 2)
}

function getHistory(chatJid) {
    return _history.get(chatJid) || []
}

function clearHistory(chatJid) {
    _history.delete(chatJid)
}

// Beberes history chat yang sudah lama tidak dipakai biar Map tidak
// membengkak selamanya di bot yang jalan bertahun-tahun.
const _lastTouched = new Map()
setInterval(() => {
    const now = Date.now()
    for (const [jid, t] of _lastTouched) {
        if (now - t > 6 * 60 * 60_000) { _history.delete(jid); _lastTouched.delete(jid) }
    }
}, 30 * 60_000).unref?.()

/**
 * Cek apakah pesan ini seharusnya dijawab otomatis oleh AI.
 * @param {Object} m pesan (hasil smsg)
 * @param {Object} conn
 * @param {Boolean} isGroupAutoAIEnabled nilai chat.autoAI grup ybs (abaikan untuk DM)
 */
function shouldHandle(m, conn, isGroupAutoAIEnabled) {
    if (!isConfigured()) return false
    if (m.fromMe) return false
    if (!m.text || typeof m.text !== 'string' || !m.text.trim()) return false
    // Jangan rebutan sama balasan tombol fitur lain (setwelcome/setbye, swgc, dst)
    if (/^[A-Z_]+\|/.test(m.text)) return false

    if (!m.isGroup) return true

    const botNumber = (conn?.user?.jid || '').split(':')[0].split('@')[0]
    const mentionsBot = (m.mentionedJid || []).some(j => j.split('@')[0] === botNumber)
    const repliedToBot = !!m.quoted?.fromMe

    return !!isGroupAutoAIEnabled && (mentionsBot || repliedToBot)
}

/**
 * Entry point utama, dipanggil dari Harps-Dispatcher.js untuk pesan yang
 * tidak match command apa pun.
 * @returns {Boolean} true kalau pesan ini ditangani (jadi dispatcher tidak
 *                     perlu proses apa-apa lagi setelahnya)
 */
async function handleIncoming(m, conn, isGroupAutoAIEnabled) {
    if (!shouldHandle(m, conn, isGroupAutoAIEnabled)) return false

    if (isRateLimited(m.sender)) {
        m.reply('⏳ Pelan-pelan, tunggu beberapa detik dulu sebelum tanya lagi ya.').catch(() => {})
        return true
    }

    try {
        conn.sendPresenceUpdate?.('composing', m.chat).catch?.(() => {})

        const botNumber = (conn?.user?.jid || '').split(':')[0].split('@')[0]
        const prompt = m.text.replace(new RegExp(`@${botNumber}`, 'g'), '').trim()
        if (!prompt) return true

        _lastTouched.set(m.chat, Date.now())
        const reply = await _provider(prompt, {
            sender: m.sender,
            chat: m.chat,
            isGroup: m.isGroup,
            history: getHistory(m.chat)
        })
        if (!reply) return true

        pushHistory(m.chat, 'user', prompt)
        pushHistory(m.chat, 'assistant', reply)

        await m.reply(reply)
    } catch (e) {
        console.error('[Harps-autoAI] Gagal dapat balasan AI:', e.message)
        m.reply('⚠️ AI lagi gangguan, coba lagi nanti.').catch(() => {})
    }
    return true
}

module.exports = { setProvider, isConfigured, shouldHandle, handleIncoming, getHistory, clearHistory }
