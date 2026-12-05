const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, usedPrefix, command }) => {
    if (!m.quoted) throw `🗑️ Reply pesan yang mau dihapus.\n\nContoh: reply pesan lalu ketik ${usedPrefix + command}`
    let key = m.quoted.key || m.quoted.vM?.key || m.quoted.fakeObj?.key
    if (!key) key = { remoteJid: m.chat, fromMe: false, id: m.quoted.id, participant: m.quoted.sender }
    await conn.sendMessage(m.chat, { delete: key })
    await conn.sendMessage(m.chat, { delete: m.key }).catch(() => {})
}

handler.help = ['delpesan']
handler.tags = ['group']
handler.command = /^(delpesan|hpspesan)$/i
handler.group = true
handler.admin = true
handler.botAdmin = true

module.exports = handler
