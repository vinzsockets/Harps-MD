const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const BATAS_ADD = 2
const JENDELA_MS = 60 * 60 * 1000
const JEDA_ANTAR_ADD_MS = 2000

const jidOf = p => p.jid || p.phoneNumber || p.id
const angkaOf = j => String(j || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '')
const sleep = ms => new Promise(r => setTimeout(r, ms))

function menit(ms) {
    const m = Math.max(1, Math.ceil(ms / 60000))
    return m >= 60 ? '1 jam' : `${m} menit`
}

function ambilUser(jid) {
    const users = global.db.data.users || (global.db.data.users = {})
    if (typeof users[jid] !== 'object' || users[jid] === null) users[jid] = {}
    return users[jid]
}

function hitungKuota(user) {
    const now = Date.now()
    user.addLog = (Array.isArray(user.addLog) ? user.addLog : []).filter(t => Number.isFinite(t) && now - t < JENDELA_MS)
    const terpakai = user.addLog.length
    const sisa = Math.max(0, BATAS_ADD - terpakai)
    const resetDalam = terpakai ? Math.max(0, Math.min(...user.addLog) + JENDELA_MS - now) : 0
    return { terpakai, sisa, resetDalam }
}

function parseNomor(text) {
    const valid = []
    const salah = []
    for (const raw of String(text || '').split(/[\s,;|\n]+/)) {
        if (!raw) continue
        let n = raw.replace(/[^0-9]/g, '')
        if (!n) { salah.push(raw); continue }
        if (n.startsWith('0')) n = '62' + n.slice(1)
        if (n.length < 8 || n.length > 15) { salah.push(raw); continue }
        if (!valid.includes(n)) valid.push(n)
    }
    return { valid, salah }
}

let handler = async (m, { conn, text, usedPrefix, command, participants, isOwner }) => {
    if (m.isBaileys) return

    const user = ambilUser(m.sender)
    const kuota = hitungKuota(user)
    const infoKuota = isOwner
        ? 'Kuota: *tanpa batas* (Owner)'
        : `Kuota add: *${kuota.sisa}/${BATAS_ADD}* member per jam${kuota.sisa === 0 ? ` (reset dalam ${menit(kuota.resetDalam)})` : ''}`

    const { valid, salah } = parseNomor(text)
    if (!valid.length) {
        throw `➕ *TAMBAH MEMBER*\n\nContoh:\n${usedPrefix + command} 6281234567890\n${usedPrefix + command} 081234567890 085678901234\n\n${infoKuota}${salah.length ? `\n\n⚠️ Nomor tidak valid: ${salah.join(', ')}` : ''}`
    }

    if (!isOwner && valid.length > BATAS_ADD) {
        throw `Maksimal *${BATAS_ADD} nomor* sekali add (batas ${BATAS_ADD} member per jam).\n\n${infoKuota}`
    }

    const sudahAda = new Set((participants || []).map(p => angkaOf(jidOf(p))))
    const sudahDiGrup = valid.filter(n => sudahAda.has(n))
    let kandidat = valid.filter(n => !sudahAda.has(n))

    const target = []
    const tidakTerdaftar = []
    for (const n of kandidat) {
        let jid = `${n}@s.whatsapp.net`
        try {
            const res = await conn.onWhatsApp(jid)
            const r = Array.isArray(res) ? res[0] : null
            if (r && r.exists === false) { tidakTerdaftar.push(n); continue }
            if (r && r.jid) jid = r.jid
        } catch { /* kalau pengecekan gagal, tetap coba add */ }
        target.push({ n, jid })
    }

    const baris = []
    if (sudahDiGrup.length) baris.push(`ℹ️ Sudah di grup: ${sudahDiGrup.map(n => '+' + n).join(', ')}`)
    if (tidakTerdaftar.length) baris.push(`❌ Tidak terdaftar di WhatsApp: ${tidakTerdaftar.map(n => '+' + n).join(', ')}`)
    if (salah.length) baris.push(`⚠️ Nomor tidak valid: ${salah.join(', ')}`)

    if (!target.length) {
        return m.reply(baris.join('\n') || 'Tidak ada nomor yang bisa ditambahkan.')
    }

    if (!isOwner && target.length > kuota.sisa) {
        throw `⛔ *Batas add tercapai*\n\nKamu mau menambah ${target.length} member, tapi sisa kuota hanya *${kuota.sisa}* (maksimal ${BATAS_ADD} member per 1 jam).\n${kuota.sisa === 0 ? `Coba lagi dalam *${menit(kuota.resetDalam)}*.` : `Kurangi jumlah nomor atau tunggu *${menit(kuota.resetDalam)}*.`}`
    }

    const berhasil = []
    const undangan = []
    const gagal = []
    for (let i = 0; i < target.length; i++) {
        const { n, jid } = target[i]
        const catat = Date.now()
        if (!isOwner) user.addLog.push(catat)
        try {
            const res = await conn.groupParticipantsUpdate(m.chat, [jid], 'add')
            const r = Array.isArray(res) ? res[0] : null
            const status = String((r && r.status) || '200')
            if (status === '200') berhasil.push(jid)
            else if (status === '409') { sudahDiGrup.push(n); if (!isOwner) user.addLog = user.addLog.filter(t => t !== catat) }
            else if (status === '403') undangan.push(n)
            else if (status === '408') gagal.push(`+${n} (baru keluar dari grup)`)
            else if (status === '401') gagal.push(`+${n} (memblokir bot)`)
            else gagal.push(`+${n} (kode ${status})`)
        } catch (e) {
            if (!isOwner) user.addLog = user.addLog.filter(t => t !== catat)
            const h = engine.handle(e, { plugin: 'add.js', command, sender: m.sender, chat: m.chat, isGroup: m.isGroup, isOwner })
            gagal.push(`+${n} (error #${h.ref})`)
        }
        if (i < target.length - 1) await sleep(JEDA_ANTAR_ADD_MS)
    }

    if (berhasil.length || undangan.length) {
        manager.activity.log('group', 'add-member', { jid: m.chat, ditambah: berhasil.length, undangan: undangan.length }, m.sender)
    }

    let out = []
    if (berhasil.length) out.push(`✅ Berhasil ditambahkan: ${berhasil.map(j => '@' + angkaOf(j)).join(', ')}`)
    if (undangan.length) out.push(`📨 Privasi nomor membatasi add langsung: ${undangan.map(n => '+' + n).join(', ')}\nKirim link grup lewat *${usedPrefix}linkgc*.`)
    if (gagal.length) out.push(`❌ Gagal: ${gagal.join(', ')}`)
    out = out.concat(baris)
    const akhir = hitungKuota(user)
    if (!isOwner) out.push(`\nSisa kuota add: *${akhir.sisa}/${BATAS_ADD}*${akhir.sisa === 0 ? ` (reset dalam ${menit(akhir.resetDalam)})` : ''}`)

    await conn.sendMessage(m.chat, { text: out.join('\n'), mentions: berhasil }, { quoted: m })
}

handler.help = ['add <nomor>']
handler.tags = ['group']
handler.command = /^(add|tambah|addmember|tambahmember)$/i

handler.group = true
handler.admin = true
handler.botAdmin = true

module.exports = handler
