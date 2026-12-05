const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const DURASI = { off: 0, '24j': 86400, '7h': 604800, '90h': 7776000 }

let handler = async (m, { conn, args, usedPrefix, command }) => {
    let pilih = (args[0] || '').toLowerCase()
    if (!(pilih in DURASI)) throw `⏳ *PESAN SEMENTARA*\n\n${usedPrefix + command} 24j → hilang setelah 24 jam\n${usedPrefix + command} 7h  → 7 hari\n${usedPrefix + command} 90h → 90 hari\n${usedPrefix + command} off → matikan`
    await conn.groupToggleEphemeral(m.chat, DURASI[pilih])
    m.reply(pilih === 'off' ? '✅ Pesan sementara dimatikan.' : `✅ Pesan sementara aktif: *${pilih}*`)
}

handler.help = ['pesansementara <24j/7h/90h/off>']
handler.tags = ['group']
handler.command = /^(pesansementara|ephemeral)$/i
handler.group = true
handler.admin = true
handler.botAdmin = true

module.exports = handler
