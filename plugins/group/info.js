const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const jidOf = p => p.jid || p.phoneNumber || p.id

let handler = async (m, { conn, participants, groupMetadata, text }) => {
    const chat = global.db.data.chats[m.chat] || {}
    const { isBanned, welcome, detect, sWelcome, sBye, sPromote, sDemote, expired, descUpdate, stiker } = chat
    const antiLink = chat.antiLink || chat.antilink

    const groupAdmins = participants.filter(p => p.admin === 'admin' || p.admin === 'superadmin').map(jidOf)
    const listAdmin = groupAdmins.map((v, i) => `${i + 1}. @${v.split`@`[0]}`).join('\n')
    const sisa = expired && expired > Date.now() ? msToDate(expired - Date.now()) : 'Tidak diatur'

    if (text) return m.reply(sisa)

    let pp = 'https://telegra.ph/file/3c1ea5866a11088685413.jpg'
    try {
        pp = await conn.profilePictureUrl(m.chat, 'image')
    } catch (e) { }

    const pembuat = groupMetadata.ownerPn || groupMetadata.owner || null
    const caption = `*Informasi Grup*\n
*ID:* 
${groupMetadata.id}
*Nama:* 
${groupMetadata.subject}
*Deskripsi:* 
${groupMetadata.desc || '-'}
*Total Anggota:*
${participants.length} Anggota
*Pembuat Grup:* 
${pembuat ? '@' + pembuat.split('@')[0] : '-'}
*Admin Grup:*
${listAdmin}
*Pengaturan Bot:*
${antiLink ? '✅' : '❌'} Anti Link
${chat.delete ? '❌' : '✅'} Anti Delete
${isBanned ? '✅' : '❌'} Banned
${descUpdate ? '✅' : '❌'} Deskprisi
${detect ? '✅' : '❌'} Detect
${stiker ? '✅' : '❌'} Stiker
${welcome ? '✅' : '❌'} Welcome
*Pengaturan Pesan Bot:*
Welcome: ${sWelcome || '-'}
Bye: ${sBye || '-'}
Promote: ${sPromote || '-'}
Demote: ${sDemote || '-'}
*Tersisa:*
${sisa}
`.trim()
    const mentions = pembuat ? groupAdmins.concat([pembuat]) : groupAdmins
    try {
        await conn.sendMessage(m.chat, { image: { url: pp }, caption, mentions }, { quoted: m })
    } catch (e) {
        engine.report(e, { plugin: 'info.js', command: 'infogrup', sender: m.sender, chat: m.chat, isGroup: true })
        await conn.sendMessage(m.chat, { text: caption, mentions }, { quoted: m })
    }
}
handler.help = ['infogrup']
handler.tags = ['group']
handler.command = /^(gro?upinfo|info(gro?up|gc))$/i

handler.group = true

module.exports = handler

function msToDate(ms) {
    const days = Math.floor(ms / (24 * 60 * 60 * 1000))
    const hours = Math.floor((ms % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000))
    const minutes = Math.floor((ms % (60 * 60 * 1000)) / (60 * 1000))
    return days + ' hari ' + hours + ' jam ' + minutes + ' menit'
}
