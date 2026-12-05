const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const sewaDB = require('../lib/sewaDB')

let handler = async (m, { conn, usedPrefix, command, text }) => {
    let who
    if (m.mentionedJid && m.mentionedJid[0]) who = m.mentionedJid[0]
    else if (m.quoted && m.quoted.sender) who = m.quoted.sender
    else if (text) who = text.replace(/[^0-9]/g, '') + '@s.whatsapp.net'

    if (!who) throw `Tag/mention usernya atau reply pesan orangnya!\n\nContoh: *${usedPrefix + command}* @user`

    let berhasil = sewaDB.remove(who)
    if (!berhasil) throw `User @${who.split('@')[0]} tidak sedang menyewa Bot.`

    await conn.reply(m.chat, `✅ Status Sewa Bot untuk @${who.split('@')[0]} telah dicabut.`, m, {
        mentions: [who]
    })
}

handler.help = ['delsewa @user']
handler.tags = ['owner']
handler.command = ['delsewa']
handler.owner = true

handler.noJadibot = true
module.exports = handler
