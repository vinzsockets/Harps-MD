const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn }) => {
  conn.chatModify({ delete: true, lastMessages: [{ key: m.key, messageTimestamp: m.messageTimestamp }] }, m.chat)
  let a = await m.reply("Successfully deleted this chat!")
}

handler.help = ['deletechat'];
handler.tags = ['owner'];
handler.command = /^(deletechat|delchat|dchat|clearchat|cleanchat)$/i;
handler.owner = true;

module.exports = handler;
