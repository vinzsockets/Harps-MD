const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()

/**
 * @param {Object} m pesan (hasil smsg)
 * @param {Object} ctx
 * @param {Boolean} ctx.isOwner
 * @param {Boolean} ctx.isSewa
 * @param {Boolean} ctx.isAdmin  admin grup WhatsApp (bukan admin bot)
 * @param {String}  ctx.arg      'admin' | 'admin off' | 'adminoff'
 */
async function toggle(m, ctx) {
    let { isOwner, isSewa, isAdmin, arg } = ctx

    if (!m.isGroup) throw `Fitur ini hanya bisa dipakai di dalam grup!`

    if (!(isOwner || isSewa || isAdmin)) {
        throw `Perintah ini hanya untuk *Admin grup*, Owner Bot, atau member yang *Sewa Bot* !`
    }

    let chat = global.db.data.chats[m.chat]
    let mauAktif = !(arg === 'admin off' || arg === 'adminoff')

    if (chat.selfAdmin === mauAktif) {
        return m.reply(`Mode *Self Admin* di grup ini sudah ${mauAktif ? 'aktif' : 'nonaktif'} dari tadi.`)
    }

    chat.selfAdmin = mauAktif

    return m.reply(mauAktif
        ? `🔒 *Mode Self Admin diaktifkan di grup ini!*\n\nMulai sekarang cuma *Admin grup*, member *Sewa*, dan *Owner Bot* yang bisa pakai perintah Bot di sini. Member biasa tidak bisa.\n\n> Ketik *#self admin off* untuk menonaktifkan.`
        : `🔓 Mode *Self Admin* di grup ini telah *dinonaktifkan*.\n\nSemua member bisa memakai perintah Bot lagi di grup ini.`)
}

module.exports = { toggle }
