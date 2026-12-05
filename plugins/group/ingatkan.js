// ingatkan — pengingat sekali jalan di grup (hilang kalau bot restart)
const MAX_MENIT = 1440
const aktif = {}

let handler = async (m, { conn, args, usedPrefix, command }) => {
    let menit = parseInt(args[0])
    let isi = args.slice(1).join(' ').trim()
    if (!menit || menit < 1 || menit > MAX_MENIT || !isi) throw `⏰ Format: ${usedPrefix + command} <menit> <pesan>\n\nContoh: ${usedPrefix + command} 30 rapat dimulai\n\nMaksimal ${MAX_MENIT} menit (24 jam). Pengingat hilang kalau bot restart.`
    aktif[m.sender] = aktif[m.sender] || 0
    if (aktif[m.sender] >= 3) throw 'Kamu sudah punya 3 pengingat aktif. Tunggu salah satu selesai.'
    aktif[m.sender]++
    let chat = m.chat, pengirim = m.sender
    setTimeout(async () => {
        aktif[pengirim] = Math.max(0, (aktif[pengirim] || 1) - 1)
        await conn.sendMessage(chat, { text: `⏰ *PENGINGAT*\n\n@${pengirim.split('@')[0]}: ${isi}`, mentions: [pengirim] }).catch(() => {})
    }, menit * 60 * 1000)
    m.reply(`✅ Oke, aku ingatkan dalam *${menit} menit*.`)
}

handler.help = ['ingatkan <menit> <pesan>']
handler.tags = ['group']
handler.command = /^(ingatkan|remindme)$/i
handler.group = true

module.exports = handler
