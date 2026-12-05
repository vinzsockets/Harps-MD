const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, groupMetadata }) => {
    let url = await conn.profilePictureUrl(m.chat, 'image').catch(() => null)
    if (!url) throw '🖼️ Grup ini belum punya foto profil.'
    await conn.sendMessage(m.chat, { image: { url }, caption: `🖼️ Foto profil *${groupMetadata && groupMetadata.subject ? groupMetadata.subject : 'grup'}*` }, { quoted: m })
}

handler.help = ['ppgc']
handler.tags = ['group']
handler.command = /^(ppgc|fotogc)$/i
handler.group = true

module.exports = handler
