const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const sewaDB = require('../lib/sewaDB')

let handler = async (m, { conn, usedPrefix, command, text }) => {
    if (!text) throw `❀ Contoh Penggunaan:\n*${usedPrefix + command}* @user|30h\n\nSatuan waktu:\nh = hari\nj = jam\nmenit = menit\n\nContoh lain:\n*${usedPrefix + command}* @user|7h (7 hari)\n*${usedPrefix + command}* @user|12j (12 jam)`

    let who
    if (m.mentionedJid && m.mentionedJid[0]) who = m.mentionedJid[0]
    else if (m.quoted && m.quoted.sender) who = m.quoted.sender
    else if (text.split('|')[0]) {
        let raw = text.split('|')[0].replace(/[^0-9]/g, '')
        if (raw) who = raw + '@s.whatsapp.net'
    }
    if (!who) throw `Tag/mention usernya atau reply pesan orangnya!\n\nContoh: *${usedPrefix + command}* @user|30h`

    let waktu = text.split('|')[1]
    if (!waktu) throw `Masukkan lama waktu sewa!\n\nContoh: *${usedPrefix + command}* @user|30h\n\nSatuan waktu: h (hari), j (jam), menit`

    let match = waktu.trim().match(/^(\d+)\s*(h|hari|j|jam|menit|mnt|m)?$/i)
    if (!match) throw `Format waktu salah!\n\nContoh: 30h (30 hari), 12j (12 jam), 45menit (45 menit)`

    let angka = parseInt(match[1])
    let satuan = (match[2] || 'h').toLowerCase()
    let ms
    if (satuan.startsWith('j')) ms = angka * 60 * 60 * 1000
    else if (satuan === 'menit' || satuan === 'mnt' || satuan === 'm') ms = angka * 60 * 1000
    else ms = angka * 24 * 60 * 60 * 1000

    let hasil = sewaDB.add(who, ms, m.sender)

    await conn.reply(m.chat, `✅ *Berhasil Menambahkan Sewa Bot!*

👤 User: @${who.split('@')[0]}
⏳ Total sisa waktu sewa: ${hasil.sisaText}
📅 Berakhir pada: ${hasil.berakhirSewa}
🔓 Akses: *Unlimited* (tanpa batas token/limit)

> User sekarang bisa ketik *${usedPrefix}HarpsBot <link grup>* untuk menambahkan Bot ke grupnya sendiri.`, m, {
        mentions: [who]
    })
}

handler.help = ['addsewa @user|30h']
handler.tags = ['owner']
handler.command = ['addsewa']
handler.owner = true

handler.noJadibot = true
module.exports = handler
