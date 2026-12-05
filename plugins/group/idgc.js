const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m) => {
    m.reply(`🆔 *ID GRUP*\n${m.chat}`)
}

handler.help = ['idgc']
handler.tags = ['group']
handler.command = /^(idgc|idgrup)$/i
handler.group = true

module.exports = handler
