const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { text, usedPrefix, command }) => {
    let chat = global.db.data.chats[m.chat]
    if (!text) throw `📜 Tulis peraturannya.\n\nContoh:\n${usedPrefix + command} 1. Dilarang spam\n2. Saling menghormati\n\nHapus: ${usedPrefix + command} hapus`
    if (text.trim().toLowerCase() === 'hapus') {
        delete chat.rules
        return m.reply('🗑️ Peraturan grup dihapus.')
    }
    if (text.length > 1500) throw 'Peraturan terlalu panjang (maksimal 1500 karakter).'
    chat.rules = text.trim()
    m.reply(`✅ Peraturan grup tersimpan. Member bisa membacanya dengan *${usedPrefix}rules*`)
}

handler.help = ['setrules <teks>']
handler.tags = ['group']
handler.command = /^(setrules|aturan)$/i
handler.group = true
handler.admin = true

module.exports = handler
