const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const LINK = /chat\.whatsapp\.com\/([0-9A-Za-z]{20,24})/i

let handler = async (m, { conn, args, usedPrefix, command }) => {
    let chat = global.db.data.chats[m.chat]
    let mode = (args[0] || '').toLowerCase()
    if (!['on', 'kick', 'off'].includes(mode)) {
        let now = chat.antilink ? (chat.antilink === 'kick' ? 'AKTIF (hapus + kick)' : 'AKTIF (hapus)') : 'MATI'
        throw `🔗 *ANTILINK*\n\nStatus: *${now}*\n\n${usedPrefix + command} on   → hapus pesan berisi link grup\n${usedPrefix + command} kick → hapus pesan + kick pengirim\n${usedPrefix + command} off  → matikan`
    }
    chat.antilink = mode === 'off' ? false : mode
    m.reply(mode === 'off' ? '✅ Antilink dimatikan.' : `✅ Antilink aktif (${mode === 'kick' ? 'hapus + kick' : 'hapus pesan'}). Admin tidak terkena.`)
}

handler.before = async function (m, { conn, isAdmin, isOwner, isBotAdmin }) {
    try {
        if (!m.isGroup || m.fromMe || m.isBaileys) return false
        let chat = global.db.data.chats[m.chat]
        if (!chat || !chat.antilink) return false
        let found = (m.text || '').match(LINK)
        if (!found) return false
        if (isAdmin || isOwner) return false
        if (!isBotAdmin) return false
        let own = await conn.groupInviteCode(m.chat).catch(() => null)
        if (own && own === found[1]) return false

        await conn.sendMessage(m.chat, { delete: m.key }).catch(() => {})
        await conn.sendMessage(m.chat, { text: `🚫 @${m.sender.split('@')[0]} dilarang kirim link grup di sini.`, mentions: [m.sender] }).catch(() => {})
        if (chat.antilink === 'kick') await conn.groupParticipantsUpdate(m.chat, [m.sender], 'remove').catch(() => {})
        return true
    } catch (e) {
        console.error('antilink before:', e)
        return false
    }
}

handler.help = ['antilink <on/kick/off>']
handler.tags = ['group']
handler.command = /^(antilink)$/i
handler.group = true
handler.admin = true
handler.botAdmin = true

module.exports = handler
