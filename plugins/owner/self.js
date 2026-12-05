const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const groupSelfbot = require('./group/selfbot')

let handler = async (m, { conn, text, isOwner, isSewa, isAdmin }) => {
    let arg = (text || '').trim().toLowerCase()

    if (arg === 'admin' || arg === 'admin off' || arg === 'adminoff') {
        return groupSelfbot.toggle(m, { isOwner, isSewa, isAdmin, arg })
    }

    if (!(isOwner || isSewa)) throw `Perintah ini hanya untuk Owner Bot atau member yang *Sewa Bot* !`

    if (global.opts["self"] === true) return m.reply(`Dah Self dari tadi ${m.sender.split("@")[0] === global.owner[1] ? "Mbak" : "Bang"} :v`)

    global.opts["self"] = true
    m.reply(`Berhasil Self bot!\n\nMulai sekarang bot cuma bakal respon *Owner* & *Sewa*, member lain diem dulu. Ketik *public* buat balikin lagi.`)
}

handler.help = ["self", "self admin"]
handler.tags = ["owner"]
handler.command = /^(self)$/i

handler.noJadibot = true

module.exports = handler
