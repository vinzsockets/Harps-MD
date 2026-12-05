const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, text, command, usedPrefix }) => {
    conn.tmpPlugin = conn.tmpPlugin ? conn.tmpPlugin : {}

    if (!text) return m.reply(`Masukkan kodenya!\nContoh: ${usedPrefix + command} var handler = ...`)

    conn.tmpPlugin[m.sender] = text
    m.reply(`Kode tersimpan sementara.\nKetik ${usedPrefix}konfirmasipl <namaplugin> untuk menyimpan.`)
}

handler.command = ['postplugins']
handler.help = ['postplugins']
handler.tags = ['owner']
handler.owner = true

handler.noJadibot = true
module.exports = handler
