const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, groupMetadata }) => {
    let owner = groupMetadata && (groupMetadata.ownerPn || groupMetadata.owner)
    if (!owner) throw '👑 Data pemilik grup tidak tersedia.'
    let dibuat = groupMetadata.creation
        ? new Date(groupMetadata.creation * 1000).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })
        : '-'
    await conn.sendMessage(m.chat, { text: `👑 *PEMILIK GRUP*\n\n◦ Pembuat: @${owner.split('@')[0]}\n◦ Dibuat: ${dibuat}`, mentions: [owner] }, { quoted: m })
}

handler.help = ['pemilikgc']
handler.tags = ['group']
handler.command = /^(pemilikgc|ownergc)$/i
handler.group = true

module.exports = handler
