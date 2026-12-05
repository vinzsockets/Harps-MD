const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const jidOf = p => p.jid || p.phoneNumber || p.id

let handler = async (m, { conn, participants, groupMetadata }) => {
    const groupAdmins = participants
        .filter(p => p.admin === 'admin' || p.admin === 'superadmin')
        .map(jidOf)
    const pemilik = groupMetadata.ownerPn || groupMetadata.owner || null

    let pp = null
    try {
        pp = await conn.profilePictureUrl(m.chat, 'image')
    } catch (e) { }

    const listAdmin = groupAdmins.map((v, i) => `${i + 1}. @${v.split('@')[0]}`).join('\n')
    const text = `*「 TAG ADMIN 」*\n
*Name:* 
${groupMetadata.subject}

*Group Owner:* 
${pemilik ? '@' + pemilik.split('@')[0] : '-'}

*Group Admins:*
${listAdmin}
`.trim()
    const mentions = pemilik ? [...new Set(groupAdmins.concat([pemilik]))] : groupAdmins
    try {
        if (!pp) throw new Error('grup tanpa foto profil')
        await conn.sendMessage(m.chat, { image: { url: pp }, caption: text, mentions }, { quoted: m })
    } catch (e) {
        if (pp) engine.report(e, { plugin: 'tagadmin.js', command: 'tagadmin', sender: m.sender, chat: m.chat, isGroup: true })
        await conn.sendMessage(m.chat, { text, mentions }, { quoted: m })
    }
}
handler.help = ['tagadmin']
handler.tags = ['group']
handler.command = /^(tagadmin)$/i

handler.group = true

module.exports = handler
