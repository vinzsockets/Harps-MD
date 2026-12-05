const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const jidOf = p => p.jid || p.phoneNumber || p.id

let handler = async (m, { conn, participants }) => {
    let users = global.db.data.users || {}
    let maks = require('../lib/jadibot/perBotConfig').perBotValue('maxwarn', conn.user && conn.user.jid, global.maxwarn)
    let daftar = participants.map(jidOf).filter(j => users[j] && users[j].warn > 0).map(j => ({ j, w: users[j].warn }))
    if (!daftar.length) throw '✅ Tidak ada member yang punya peringatan.'
    daftar.sort((a, b) => b.w - a.w)
    let teks = `⚠️ *DAFTAR PERINGATAN*\n\n` + daftar.map((d, i) => `${i + 1}. @${d.j.split('@')[0]} — ${d.w}/${maks}`).join('\n')
    await conn.sendMessage(m.chat, { text: teks, mentions: daftar.map(d => d.j) }, { quoted: m })
}

handler.help = ['listwarn']
handler.tags = ['group']
handler.command = /^(listwarn|daftarwarn)$/i
handler.group = true
handler.admin = true

module.exports = handler
