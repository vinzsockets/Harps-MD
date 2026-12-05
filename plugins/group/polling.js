const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, text, usedPrefix, command }) => {
    let bagian = (text || '').split('|').map(v => v.trim()).filter(Boolean)
    if (bagian.length < 3) throw `📊 *BUAT POLLING*\n\nFormat: ${usedPrefix + command} pertanyaan|opsi 1|opsi 2|opsi 3\n\nContoh:\n${usedPrefix + command} Makan apa?|Bakso|Nasi goreng|Mie ayam`
    let [nama, ...opsi] = bagian
    if (opsi.length > 12) throw 'Maksimal 12 opsi.'
    if (new Set(opsi.map(v => v.toLowerCase())).size !== opsi.length) throw 'Opsi tidak boleh sama.'
    await conn.sendMessage(m.chat, { poll: { name: nama, values: opsi, selectableCount: 1 } }, { quoted: m })
}

handler.help = ['polling <pertanyaan|opsi1|opsi2>']
handler.tags = ['group']
handler.command = /^(polling|buatpoll)$/i
handler.group = true
handler.admin = true

module.exports = handler
