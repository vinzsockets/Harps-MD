const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, text, args, groupMetadata }) => {

    const lama = 86400000 * 7
    const now = new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" })
    const milliseconds = new Date(now).getTime()

    const jidOf = p => p.jid || p.phoneNumber || p.id
    const botNum = String(conn.user && (conn.user.jid || conn.user.id) || '').split(':')[0].split('@')[0]
    let member = groupMetadata.participants.map(jidOf)
    let total = 0
    const sider = []

    for (let i = 0; i < member.length; i++) {
        let users = groupMetadata.participants.find(u => jidOf(u) === member[i])
        if (users && (users.admin === 'admin' || users.admin === 'superadmin')) continue
        if (member[i].split('@')[0].split(':')[0] === botNum) continue
        if ((typeof global.db.data.users[member[i]] === 'undefined' || milliseconds - global.db.data.users[member[i]].lastseen > lama)) {
            if (typeof global.db.data.users[member[i]] !== 'undefined') {
                if (global.db.data.users[member[i]].banned === true) {
                    total++
                    sider.push(member[i])
                }
            } else {
                total++
                sider.push(member[i])
            }
        }
    }

    if (!args[0]) {
        return conn.reply(m.chat, `🚩 Use the command with options:\n1. \`gcsider list\` to list inactive members\n2. \`gcsider kick\` to kick inactive members`, m)
    }

    if (args[0] === 'list') {
        if (total === 0) return conn.reply(m.chat, `🚩 *There are no siders in this group.*`, m)
        
        const groupName = await conn.getName(m.chat)
        const message = `*${total}/${member.length}* anggota grup *${groupName}* adalah sider:\n${sider.map(v => '  ○ @' + v.replace(/@.+/, '')).join('\n')}`

        return conn.reply(m.chat, message, m, {
            contextInfo: {
                mentionedJid: sider
            }
        })
    }

    if (args[0] === 'kick') {
        if (total === 0) return conn.reply(m.chat, `🚩 *There are no siders to kick in this group.*`, m)

        let terhapus = 0
        for (const user of sider) {
            try {
                await conn.groupParticipantsUpdate(m.chat, [user], 'remove')
                terhapus++
            } catch (e) {
                engine.report(e, { plugin: 'sider.js', command: 'kick', sender: m.sender, chat: m.chat, isGroup: true })
            }
            await new Promise(r => setTimeout(r, 1500))
        }

        return conn.reply(m.chat, `🚩 Successfully removed *${terhapus}/${total}* inactive members from the group.`, m)
    }

    return conn.reply(m.chat, `🚩 Invalid option. Use \`--list\` to view inactive members or \`--kick\` to remove them.`, m)
}

handler.help = ['sider']
handler.tags = ['group']
handler.command = /^(sider|gcsider)$/i
handler.group = true
handler.admin = true
handler.botAdmin = true

module.exports = handler
