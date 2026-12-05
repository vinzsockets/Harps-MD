const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let ownerConfig = require('../lib/ownerConfig')

let handler = async (m, { conn, text }) => {
    let who
    if (m.isGroup) who = m.mentionedJid[0] ? m.mentionedJid[0] : m.quoted ? m.quoted.sender : text
    else who = m.chat
    if (!who) throw `tag orangnya!`

    let num = ownerConfig.delOwner(who.split`@`[0], conn.user?.jid)
    conn.reply(m.chat, `@${num} sekarang bukan owner lagi !`, m, {
        contextInfo: {
            mentionedJid: [who]
        }
    })
}
handler.help = ['delowner [@user]']
handler.tags = ['owner']
handler.command = /^(del|hapus|-)owner$/i
handler.owner = true
module.exports = handler
