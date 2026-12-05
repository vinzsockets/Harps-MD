const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const jidOf = p => p.jid || p.phoneNumber || p.id

let handler = async (m, { conn, participants, groupMetadata }) => {
    let daftar = participants.map(p => ({ no: jidOf(p).split('@')[0], admin: !!p.admin }))
    let max = 150
    let baris = daftar.slice(0, max).map((p, i) => `${String(i + 1).padStart(2, '0')}. +${p.no}${p.admin ? ' 👑' : ''}`)
    let teks = `👥 *DAFTAR MEMBER* — ${groupMetadata && groupMetadata.subject ? groupMetadata.subject : ''}\nTotal: ${daftar.length}\n\n` + baris.join('\n')
    if (daftar.length > max) teks += `\n\n…dan ${daftar.length - max} member lainnya`
    await conn.sendMessage(m.chat, { text: teks }, { quoted: m })
}

handler.help = ['listmember']
handler.tags = ['group']
handler.command = /^(listmember|daftarmember)$/i
handler.group = true

module.exports = handler
