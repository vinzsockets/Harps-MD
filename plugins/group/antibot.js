const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()

/*
 * antibot - deteksi akun bot lain di grup dengan sistem skor.
 * Satu sinyal lemah tidak cukup; skor dari beberapa sinyal dijumlah dalam jendela
 * 30 menit. Skor >= ambang (sesuai level) -> pesan dihapus (mode delete) atau
 * pengirim juga dikeluarkan (mode kick). Admin, owner, bot ini sendiri, jadibot
 * milik bot ini, dan nomor di whitelist tidak pernah disentuh.
 */

const WINDOW_MS = 30 * 60 * 1000
const NOTIF_COOLDOWN_MS = 10 * 60 * 1000
const THRESHOLD = { low: 90, mid: 60, high: 40 }
const LEVEL_LABEL = { low: 'rendah (ketat, minim salah deteksi)', mid: 'sedang', high: 'tinggi (agresif)' }
const BOT_ONLY_KEYS = ['interactiveMessage', 'buttonsMessage', 'listMessage', 'templateMessage', 'productMessage', 'carouselMessage']
const PREFIX_RE = /^[.!#\/$+*\-,;:?&]\S/
const BOXCHAR_RE = /[╭╰╮╯┌└┐┘├┤│┃┏┗┓┛╔╚╗╝║═─━]/g
const BOTWORD_RE = /(^|[^a-z])(bot|botz|md|wabot|assistant|asisten|ai ?bot)([^a-z]|$)/i
const SIGNATURE_RE = /(powered by|runtime\s*:|ping\s*:|total (?:fitur|command)|ketik\s+\S*(?:menu|help)|©\s*\d{4})/i

const state = global.__harpsAntibot || (global.__harpsAntibot = { events: new Map(), cmds: new Map(), notif: new Map(), recent: new Map(), locks: new Set() })

const num = j => String(j || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '')

function getCfg(chat) {
    if (!chat.antibot || typeof chat.antibot !== 'object') chat.antibot = {}
    const c = chat.antibot
    if (!['off', 'delete', 'kick'].includes(c.mode)) c.mode = 'off'
    if (!THRESHOLD[c.level]) c.level = 'mid'
    if (!Array.isArray(c.whitelist)) c.whitelist = []
    if (!c.known || typeof c.known !== 'object') c.known = {}
    return c
}

function globalKnown() {
    const d = global.db.data
    if (!d.antibotKnown || typeof d.antibotKnown !== 'object') d.antibotKnown = {}
    return d.antibotKnown
}

function deepFind(obj, keys, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 5) return null
    for (const k of Object.keys(obj)) {
        if (keys.includes(k)) return { key: k, value: obj[k] }
        const v = obj[k]
        if (v && typeof v === 'object') {
            const r = deepFind(v, keys, depth + 1)
            if (r) return r
        }
    }
    return null
}

function ownNumbers(conn) {
    const out = new Set()
    const add = j => { const n = num(j); if (n) out.add(n) }
    add(conn.user && (conn.user.jid || conn.user.id))
    add(global.conn && global.conn.user && (global.conn.user.jid || global.conn.user.id))
    try {
        for (const s of manager.jadibotList()) add(s.number)
    } catch (e) { }
    return out
}

function analyze(m, ctxInfo) {
    const hits = []
    const msg = m.message || {}
    const text = String(m.text || '')

    const bot = deepFind(msg, BOT_ONLY_KEYS)
    if (bot) hits.push({ key: 'tombol', w: 60, why: `kirim pesan ${bot.key} (user biasa tidak bisa)` })

    if (m.isBaileys) hits.push({ key: 'baileys', w: 25, why: 'ID pesan berpola library bot (Baileys)' })
    else {
        const id = String(m.id || (m.key && m.key.id) || '')
        if (/^BAE5[0-9A-F]{12}$/i.test(id)) hits.push({ key: 'id', w: 30, why: 'ID pesan berpola BAE5 (library bot)' })
    }

    const ad = ctxInfo && ctxInfo.externalAdReply
    if (ad && (ad.title || ad.body || ad.thumbnailUrl || ad.thumbnail)) hits.push({ key: 'adreply', w: 30, why: 'pesan memakai externalAdReply (tampilan iklan khas bot)' })
    if (ctxInfo && Number(ctxInfo.forwardingScore) >= 999) hits.push({ key: 'fwd999', w: 30, why: 'forwardingScore 999 (dipalsukan bot)' })

    const lines = text.split('\n')
    const box = (text.match(BOXCHAR_RE) || []).length
    if (lines.length >= 6 && box >= 8) hits.push({ key: 'kotak', w: 20, why: 'format menu kotak/garis khas bot' })
    if (SIGNATURE_RE.test(text) && lines.length >= 3) hits.push({ key: 'signature', w: 15, why: 'teks bertanda tangan bot (powered by/runtime/ping)' })

    const name = String(m.pushName || '')
    if (name && BOTWORD_RE.test(name)) hits.push({ key: 'nama', w: 10, why: `nama profil mengandung kata bot (${name})` })

    return hits
}

function pairingHit(m, ctxInfo) {
    const quotedId = (m.quoted && m.quoted.id) || (ctxInfo && ctxInfo.stanzaId)
    if (!quotedId) return null
    const list = state.cmds.get(m.chat) || []
    const cmd = list.find(c => c.id === quotedId)
    if (!cmd || cmd.sender === m.sender) return null
    const gap = Date.now() - cmd.at
    if (gap > 4000) return null
    if (String(m.text || '').length < 20 && !deepFind(m.message || {}, BOT_ONLY_KEYS)) return null
    return { key: 'balascepat', w: 25, why: `membalas command orang lain dalam ${(gap / 1000).toFixed(1)} dtk` }
}

function burstHit(chatId, sender) {
    const key = chatId + '|' + sender
    const arr = (state.recent.get(key) || []).filter(t => Date.now() - t < 10000)
    arr.push(Date.now())
    state.recent.set(key, arr)
    if (arr.length >= 6) return { key: 'burst', w: 20, why: `${arr.length} pesan dalam 10 detik` }
    return null
}

function addEvents(chatId, sender, hits) {
    const key = chatId + '|' + sender
    const now = Date.now()
    const list = (state.events.get(key) || []).filter(e => now - e.at < WINDOW_MS)
    for (const h of hits) {
        const same = list.filter(e => e.key === h.key).length
        if (h.key === 'balascepat' || h.key === 'burst' || same === 0) list.push({ ...h, at: now })
    }
    state.events.set(key, list.slice(-40))
    return list
}

function score(list) {
    const per = {}
    for (const e of list) per[e.key] = Math.max(per[e.key] || 0, 0) + e.w
    let total = 0
    for (const [k, v] of Object.entries(per)) total += k === 'balascepat' || k === 'burst' ? Math.min(v, 75) : v
    return total
}

function reasons(list) {
    const seen = new Map()
    for (const e of list) if (!seen.has(e.key)) seen.set(e.key, e.why)
    return [...seen.values()]
}

function cleanup() {
    const now = Date.now()
    if (state.lastClean && now - state.lastClean < 60000) return
    state.lastClean = now
    for (const [k, v] of state.events) if (!v.length || now - v[v.length - 1].at > WINDOW_MS) state.events.delete(k)
    for (const [k, v] of state.recent) if (!v.length || now - v[v.length - 1] > 10000) state.recent.delete(k)
    for (const [k, v] of state.cmds) {
        const f = v.filter(c => now - c.at < 10000)
        if (f.length) state.cmds.set(k, f)
        else state.cmds.delete(k)
    }
    for (const [k, v] of state.notif) if (now - v > NOTIF_COOLDOWN_MS) state.notif.delete(k)
}

let handler = async (m, { conn, args, usedPrefix, command, isBotAdmin, participants }) => {
    const chat = global.db.data.chats[m.chat] || (global.db.data.chats[m.chat] = {})
    const cfg = getCfg(chat)
    const sub = (args[0] || '').toLowerCase()
    const target = () => (m.mentionedJid && m.mentionedJid[0]) || (m.quoted && m.quoted.sender) || (args[1] ? num(args[1]) + '@s.whatsapp.net' : null)

    if (sub === 'on' || sub === 'delete' || sub === 'kick') {
        cfg.mode = sub === 'kick' ? 'kick' : 'delete'
        const note = isBotAdmin ? '' : '\n\n⚠️ Bot belum jadi admin, jadi belum bisa menghapus atau mengeluarkan. Jadikan bot admin dulu.'
        return m.reply(`🤖🚫 *ANTIBOT AKTIF* (mode ${cfg.mode === 'kick' ? 'hapus pesan + kick' : 'hapus pesan'}, sensitivitas ${cfg.level})\nAdmin, owner, dan whitelist tidak terkena.${note}`)
    }
    if (sub === 'off') {
        cfg.mode = 'off'
        return m.reply('✅ Antibot dimatikan.')
    }
    if (sub === 'level') {
        const lv = (args[1] || '').toLowerCase()
        if (!THRESHOLD[lv]) throw `Pilih level: *low* (ketat), *mid*, atau *high* (agresif).\nContoh: ${usedPrefix + command} level mid`
        cfg.level = lv
        return m.reply(`✅ Sensitivitas antibot: *${lv}* - ${LEVEL_LABEL[lv]}`)
    }
    if (sub === 'whitelist' || sub === 'wl') {
        const act = (args[1] || '').toLowerCase()
        if (act === 'list' || !act) {
            const l = cfg.whitelist
            return conn.sendMessage(m.chat, { text: l.length ? `📋 *WHITELIST ANTIBOT*\n\n${l.map((j, i) => `${i + 1}. @${num(j)}`).join('\n')}` : 'Whitelist kosong.', mentions: l.map(j => num(j) + '@s.whatsapp.net') }, { quoted: m })
        }
        const who = (m.mentionedJid && m.mentionedJid[0]) || (m.quoted && m.quoted.sender) || (args[2] ? num(args[2]) + '@s.whatsapp.net' : null)
        if (!who) throw `Tag/reply/tulis nomornya.\nContoh: ${usedPrefix + command} whitelist add @user`
        const n = num(who)
        if (act === 'add') {
            if (!cfg.whitelist.includes(n)) cfg.whitelist.push(n)
            delete cfg.known[n]
            return m.reply(`✅ ${n} masuk whitelist antibot.`)
        }
        if (act === 'del' || act === 'hapus') {
            cfg.whitelist = cfg.whitelist.filter(x => x !== n)
            return m.reply(`✅ ${n} dihapus dari whitelist antibot.`)
        }
        throw `Pakai: ${usedPrefix + command} whitelist add/del/list`
    }
    if (sub === 'list') {
        const keys = Object.keys(cfg.known)
        if (!keys.length) return m.reply('Belum ada bot terdeteksi di grup ini.')
        const body = keys.map((n, i) => `${i + 1}. @${n}\n   skor ${cfg.known[n].score} | terdeteksi ${cfg.known[n].count}x\n   ${cfg.known[n].reasons.slice(0, 2).join('; ')}`).join('\n')
        return conn.sendMessage(m.chat, { text: `🤖 *BOT TERDETEKSI* (${keys.length})\n\n${body}`, mentions: keys.map(n => n + '@s.whatsapp.net') }, { quoted: m })
    }
    if (sub === 'info') {
        const who = target()
        if (!who) throw `Tag atau reply orangnya.\nContoh: ${usedPrefix + command} info @user`
        const list = (state.events.get(m.chat + '|' + who) || []).filter(e => Date.now() - e.at < WINDOW_MS)
        const total = score(list)
        const gk = globalKnown()[num(who)]
        const body = list.length ? reasons(list).map(r => `- ${r}`).join('\n') : '- tidak ada sinyal mencurigakan'
        return conn.sendMessage(m.chat, { text: `🔎 *ANALISIS @${num(who)}*\n\nSkor: *${total}* / ambang ${THRESHOLD[cfg.level]}\n${body}${gk ? '\n- pernah terdeteksi bot di grup lain' : ''}`, mentions: [who] }, { quoted: m })
    }
    if (sub === 'reset') {
        cfg.known = {}
        for (const k of [...state.events.keys()]) if (k.startsWith(m.chat + '|')) state.events.delete(k)
        return m.reply('✅ Daftar bot terdeteksi dan skor sementara direset.')
    }

    const status = cfg.mode === 'off' ? 'MATI' : cfg.mode === 'kick' ? 'AKTIF (hapus + kick)' : 'AKTIF (hapus pesan)'
    throw `🤖🚫 *ANTIBOT*\n\nStatus: *${status}*\nSensitivitas: *${cfg.level}* (ambang ${THRESHOLD[cfg.level]})\nBot terdeteksi: ${Object.keys(cfg.known).length} | whitelist: ${cfg.whitelist.length}\n\n${usedPrefix + command} on        -> hapus pesan bot\n${usedPrefix + command} kick      -> hapus pesan + kick\n${usedPrefix + command} off       -> matikan\n${usedPrefix + command} level low/mid/high\n${usedPrefix + command} whitelist add/del/list @user\n${usedPrefix + command} list      -> bot terdeteksi\n${usedPrefix + command} info @user -> analisis skor\n${usedPrefix + command} reset`
}

handler.before = async function (m, { conn, isAdmin, isOwner, isBotAdmin }) {
    try {
        if (!m.isGroup || m.fromMe) return false
        const chat = global.db && global.db.data && global.db.data.chats && global.db.data.chats[m.chat]
        if (!chat || !chat.antibot || chat.antibot.mode === 'off' || !m.sender) return false
        const cfg = getCfg(chat)
        cleanup()

        const senderNum = num(m.sender)
        const text = String(m.text || '')

        if (PREFIX_RE.test(text)) {
            const list = state.cmds.get(m.chat) || []
            list.push({ id: m.id || (m.key && m.key.id), sender: m.sender, at: Date.now() })
            state.cmds.set(m.chat, list.slice(-30))
        }

        if (isAdmin || isOwner) return false
        if (cfg.whitelist.includes(senderNum)) return false
        if (ownNumbers(conn).has(senderNum)) return false

        const ctxInfo = (m.msg && m.msg.contextInfo) || (deepFind(m.message || {}, ['contextInfo']) || {}).value || null
        const hits = analyze(m, ctxInfo)
        const pair = pairingHit(m, ctxInfo)
        if (pair) hits.push(pair)
        const burst = burstHit(m.chat, m.sender)
        if (burst) hits.push(burst)

        const gKnown = globalKnown()[senderNum]
        if (gKnown && hits.length) hits.push({ key: 'dikenal', w: 25, why: 'nomor ini pernah terdeteksi bot di grup lain' })

        const list = hits.length ? addEvents(m.chat, m.sender, hits) : (state.events.get(m.chat + '|' + m.sender) || [])
        const total = score(list)
        const known = cfg.known[senderNum]
        const limit = THRESHOLD[cfg.level]
        if (total < limit && !(known && hits.length)) return false

        if (!isBotAdmin) return false
        const lockKey = m.chat + '|' + m.sender
        if (state.locks.has(lockKey)) return true
        state.locks.add(lockKey)
        try {
            const why = reasons(list)
            cfg.known[senderNum] = { score: Math.max(total, (known && known.score) || 0), count: ((known && known.count) || 0) + 1, at: Date.now(), reasons: why.length ? why : (known ? known.reasons : []) }
            if (total >= THRESHOLD.low) globalKnown()[senderNum] = { at: Date.now(), score: total }

            await conn.sendMessage(m.chat, { delete: m.key }).catch(() => { })

            const nKey = lockKey + '|n'
            const lastN = state.notif.get(nKey) || 0
            if (cfg.mode === 'kick') {
                await conn.groupParticipantsUpdate(m.chat, [m.sender], 'remove').catch(e => engine.report(e, { plugin: 'antibot.js', command: 'kick', sender: m.sender, chat: m.chat, isGroup: true }))
                state.events.delete(lockKey)
                delete cfg.known[senderNum]
                await conn.sendMessage(m.chat, { text: `🤖🚫 @${senderNum} terdeteksi sebagai bot (skor ${total}) dan dikeluarkan.\nAlasan: ${why.slice(0, 3).join('; ')}`, mentions: [m.sender] }).catch(() => { })
            } else if (Date.now() - lastN > NOTIF_COOLDOWN_MS) {
                state.notif.set(nKey, Date.now())
                await conn.sendMessage(m.chat, { text: `🤖🚫 @${senderNum} terdeteksi sebagai bot lain (skor ${total}). Pesannya dihapus.\nAlasan: ${why.slice(0, 3).join('; ')}\n\nAdmin: salah deteksi? ketik *antibot whitelist add @${senderNum}*`, mentions: [m.sender] }).catch(() => { })
            }
            manager.activity.log('group', cfg.mode === 'kick' ? 'antibot-kick' : 'antibot-hapus', { jid: m.chat, number: senderNum, score: total }, null)
        } finally {
            setTimeout(() => state.locks.delete(lockKey), 3000)
        }
        return true
    } catch (e) {
        engine.report(e, { plugin: 'antibot.js', command: 'before', sender: m.sender, chat: m.chat, isGroup: true })
        return false
    }
}

handler.help = ['antibot <on/kick/off/level/whitelist/list/info>']
handler.tags = ['group']
handler.command = /^(antibot)$/i
handler.group = true
handler.admin = true

module.exports = handler
