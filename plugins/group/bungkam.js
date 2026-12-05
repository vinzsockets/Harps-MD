const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, text, usedPrefix, command, participants }) => {
    let chat = global.db.data.chats[m.chat]
    chat.mutedUsers = Array.isArray(chat.mutedUsers) ? chat.mutedUsers : []
    let who = m.mentionedJid && m.mentionedJid[0] ? m.mentionedJid[0] : m.quoted ? m.quoted.sender : null
    if (!who) throw `🔇 Tag atau reply orang yang mau di-mute.\n\nContoh: ${usedPrefix + command} @user`
    if (who === conn.user.jid) throw 'Tidak bisa mem-mute bot.'
    let target = participants.find(p => (p.jid || p.phoneNumber || p.id) === who)
    if (target && (target.admin === 'admin' || target.admin === 'superadmin')) throw 'Admin tidak bisa di-mute.'
    if (chat.mutedUsers.includes(who)) throw `@${who.split('@')[0]} sudah di-mute.`
    chat.mutedUsers.push(who)
    await conn.sendMessage(m.chat, { text: `🔇 @${who.split('@')[0]} di-mute. Pesannya akan dihapus otomatis.`, mentions: [who] }, { quoted: m })
}

handler.before = async function (m, { conn, isAdmin, isOwner, isBotAdmin }) {
    try {
        if (!m.isGroup || m.fromMe || m.isBaileys) return false
        let chat = global.db.data.chats[m.chat]
        if (!chat || !Array.isArray(chat.mutedUsers) || !chat.mutedUsers.length) return false
        if (!chat.mutedUsers.includes(m.sender)) return false
        if (isAdmin || isOwner || !isBotAdmin) return false
        await conn.sendMessage(m.chat, { delete: m.key }).catch(() => {})
        return true
    } catch (e) {
        console.error('bungkam before:', e)
        return false
    }
}

handler.help = ['bungkam @user']
handler.tags = ['group']
handler.command = /^(bungkam|mutemember)$/i
handler.group = true
handler.admin = true
handler.botAdmin = true

module.exports = handler
