const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, participants }) => {
    global.db.data.chats[m.chat].isBanned = true
    m.reply('Berhasil membanned chat, Bot tidak akan respon di chat ini.')
}
handler.help = ['mute']
handler.tags = ['owner']
handler.command = ['mute']
handler.owner = true

module.exports = handler
