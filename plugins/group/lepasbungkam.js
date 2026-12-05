const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, usedPrefix, command }) => {
    let chat = global.db.data.chats[m.chat]
    chat.mutedUsers = Array.isArray(chat.mutedUsers) ? chat.mutedUsers : []
    let who = m.mentionedJid && m.mentionedJid[0] ? m.mentionedJid[0] : m.quoted ? m.quoted.sender : null
    if (!who) throw `🔊 Tag atau reply orang yang mau dilepas bungkamnya.\n\nContoh: ${usedPrefix + command} @user`
    if (!chat.mutedUsers.includes(who)) throw `@${who.split('@')[0]} tidak sedang di-mute.`
    chat.mutedUsers = chat.mutedUsers.filter(v => v !== who)
    await conn.sendMessage(m.chat, { text: `🔊 @${who.split('@')[0]} sudah boleh bicara lagi.`, mentions: [who] }, { quoted: m })
}

handler.help = ['lepasbungkam @user']
handler.tags = ['group']
handler.command = /^(lepasbungkam|unmutemember)$/i
handler.group = true
handler.admin = true

module.exports = handler
