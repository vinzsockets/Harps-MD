const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { isOwner, isSewa }) => {
    if (!(isOwner || isSewa)) throw `Perintah ini hanya untuk Owner Bot atau member yang *Sewa Bot* !`

    if (global.opts["self"] === false) return m.reply(`Dah Public dari tadi ${m.sender.split("@")[0] === global.owner[1] ? "Mbak" : "Bang"} :v`)

    global.opts["self"] = false
    m.reply(`Berhasil Public bot!`)
}

handler.help = ["public"]
handler.tags = ["owner"]
handler.command = /^(public)$/i

handler.noJadibot = true

module.exports = handler
