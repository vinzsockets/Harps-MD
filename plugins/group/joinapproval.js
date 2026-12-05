const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, args, usedPrefix, command }) => {
    let pilih = (args[0] || '').toLowerCase()
    if (!['on', 'off'].includes(pilih)) throw `🛂 *PERSETUJUAN MASUK*\n\n${usedPrefix + command} on  → anggota baru harus disetujui admin\n${usedPrefix + command} off → siapa pun bisa langsung masuk lewat link`
    await conn.groupJoinApprovalMode(m.chat, pilih)
    m.reply(pilih === 'on' ? '🛂 Persetujuan admin untuk anggota baru *diaktifkan*.' : '✅ Persetujuan admin *dimatikan*.')
}

handler.help = ['joinapproval <on/off>']
handler.tags = ['group']
handler.command = /^(joinapproval|persetujuan)$/i
handler.group = true
handler.admin = true
handler.botAdmin = true

module.exports = handler
