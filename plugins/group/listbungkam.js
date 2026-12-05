const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn }) => {
    let chat = global.db.data.chats[m.chat]
    let list = chat && Array.isArray(chat.mutedUsers) ? chat.mutedUsers : []
    if (!list.length) throw '🔊 Tidak ada member yang sedang di-mute.'
    let teks = `🔇 *DAFTAR MEMBER DI-MUTE* (${list.length})\n\n` + list.map((j, i) => `${i + 1}. @${j.split('@')[0]}`).join('\n')
    await conn.sendMessage(m.chat, { text: teks, mentions: list }, { quoted: m })
}

handler.help = ['listbungkam']
handler.tags = ['group']
handler.command = /^(listbungkam|mutedmember)$/i
handler.group = true
handler.admin = true

module.exports = handler
