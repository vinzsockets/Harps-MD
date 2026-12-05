const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, args, usedPrefix, command }) => {
    let pilih = (args[0] || '').toLowerCase()
    if (!['on', 'off'].includes(pilih)) throw `🔒 *LOCK INFO GRUP*\n\n${usedPrefix + command} on  → hanya admin yang boleh edit info grup\n${usedPrefix + command} off → semua member boleh edit`
    await conn.groupSettingUpdate(m.chat, pilih === 'on' ? 'locked' : 'unlocked')
    m.reply(pilih === 'on' ? '🔒 Info grup dikunci. Hanya admin yang bisa mengedit.' : '🔓 Info grup dibuka untuk semua member.')
}

handler.help = ['lockinfo <on/off>']
handler.tags = ['group']
handler.command = /^(lockinfo|kunciinfo)$/i
handler.group = true
handler.admin = true
handler.botAdmin = true

module.exports = handler
