const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, participants }) => {
    let total = participants.length
    let super_ = participants.filter(p => p.admin === 'superadmin').length
    let admin = participants.filter(p => p.admin === 'admin').length + super_
    let teks = `📊 *STATISTIK ANGGOTA*\n\n◦ Total: *${total}*\n◦ Admin: *${admin}*\n◦ Member biasa: *${total - admin}*`
    await conn.sendMessage(m.chat, { text: teks }, { quoted: m })
}

handler.help = ['jumlahmember']
handler.tags = ['group']
handler.command = /^(jumlahmember|statmember)$/i
handler.group = true

module.exports = handler
