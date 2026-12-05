const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const jidOf = p => p.jid || p.phoneNumber || p.id

let handler = async (m, { conn, text, participants }) => {
    let biasa = participants.filter(p => !p.admin).map(jidOf).filter(j => j && j !== conn.user.jid)
    if (!biasa.length) throw 'Tidak ada member biasa di grup ini.'
    let teks = `📢 *UNTUK MEMBER*\n\n${text ? text : 'Perhatian untuk semua member!'}\n\n` + biasa.map(j => `◦ @${j.split('@')[0]}`).join('\n')
    await conn.sendMessage(m.chat, { text: teks, mentions: biasa }, { quoted: m })
}

handler.help = ['tagmember <pesan>']
handler.tags = ['group']
handler.command = /^(tagmember|tagbiasa)$/i
handler.group = true
handler.admin = true

module.exports = handler
