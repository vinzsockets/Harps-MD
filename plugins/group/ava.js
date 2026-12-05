const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async(m, { conn, command }) => {
  const DEFAULT_PP = "https://telegra.ph/file/24fa902ead26340f3df2c.png"
  let who = m.sender
  if (m.isGroup) who = m.mentionedJid[0] ? m.mentionedJid[0] : (m.quoted ? m.quoted.sender : m.sender)
  else if (m.quoted && m.quoted.sender) who = m.quoted.sender
  let pp = await conn.profilePictureUrl(who, 'image').catch((_) => DEFAULT_PP)
  try {
    await conn.sendMessage(m.chat, { image: { url: pp }, caption: 'Selesai....' }, { quoted: m })
  } catch (e) {
    engine.report(e, { plugin: 'ava.js', command, sender: m.sender, chat: m.chat, isGroup: m.isGroup })
    await m.reply(`Foto profil: ${pp}`)
  }
}
handler.help = ['ava <@tag/reply>']
handler.tags = ['group']
handler.command = /^(avatar|ava)$/i
handler.group = true
handler.limit = true
module.exports = handler
