const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, usedPrefix, groupMetadata }) => {
    let chat = global.db.data.chats[m.chat]
    if (!chat || !chat.rules) throw `📜 Grup ini belum punya peraturan.\nAdmin bisa menyimpannya dengan *${usedPrefix}setrules <teks>*`
    let judul = groupMetadata && groupMetadata.subject ? groupMetadata.subject : 'Grup'
    await conn.sendMessage(m.chat, { text: `📜 *PERATURAN ${judul.toUpperCase()}*\n\n${chat.rules}` }, { quoted: m })
}

handler.help = ['rules']
handler.tags = ['group']
handler.command = /^(rules|peraturan)$/i
handler.group = true

module.exports = handler
