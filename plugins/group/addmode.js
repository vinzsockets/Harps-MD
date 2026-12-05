const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, args, usedPrefix, command }) => {
    let pilih = (args[0] || '').toLowerCase()
    let peta = { admin: 'admin_add', semua: 'all_member_add' }
    if (!(pilih in peta)) throw `➕ *MODE TAMBAH ANGGOTA*\n\n${usedPrefix + command} admin  → hanya admin yang boleh menambah\n${usedPrefix + command} semua  → semua member boleh menambah`
    await conn.groupMemberAddMode(m.chat, peta[pilih])
    m.reply(pilih === 'admin' ? '✅ Sekarang hanya admin yang bisa menambah anggota.' : '✅ Sekarang semua member bisa menambah anggota.')
}

handler.help = ['addmode <admin/semua>']
handler.tags = ['group']
handler.command = /^(addmode|modetambah)$/i
handler.group = true
handler.admin = true
handler.botAdmin = true

module.exports = handler
