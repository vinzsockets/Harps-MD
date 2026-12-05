const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, text, args, groupMetadata, usedPrefix, command }) => {
        const war = require('../lib/jadibot/perBotConfig').perBotValue('maxwarn', conn.user?.jid, global.maxwarn)
        let who
        if (m.isGroup) who = m.mentionedJid[0] ? m.mentionedJid[0] : m.quoted ? m.quoted.sender : false
        else who = m.chat
        if (!who) throw `✳️ Memberi label atau menyebut seseorang\n\n📌 Contoh : ${usedPrefix + command} @user`
        if (!(who in global.db.data.users)) throw `✳️ Pengguna hilang dari database saya`
        if (who === conn.user.jid) throw `Bot tidak bisa diperingatkan.`
        let name = await conn.getName(m.sender)
        let userDb = global.db.data.users[who]
        let warn = Number(userDb.warn) || 0
        let alasan = (text || '').replace(/@\d+/g, '').trim() || 'Tanpa alasan'
        let warnBaru = warn + 1
        userDb.warn = warnBaru
        await conn.sendMessage(m.chat, { text: `
⚠️ *Pengguna yang Diperingatkan* ⚠️

▢ *Admin:* ${name}
▢ *Pengguna:* @${who.split`@`[0]}
▢ *Memperingatkan:* ${warnBaru}/${war}
▢ *Alasan:* ${alasan}`, mentions: [who] }, { quoted: m })
        if (warnBaru < war) {
            m.reply(`
⚠️ *PERINGATAN* ⚠️
Anda menerima peringatan dari admin

▢ *Memperingatkan:* ${warnBaru}/${war} 
Jika Anda menerima *${war}* Peringatan bahwa Anda akan dihapus secara otomatis dari grup`, who)
        } else {
            userDb.warn = 0
            await m.reply(`⛔ Pengguna mencapai batas peringatan *${war}* karena itu akan dihapus`)
            await time(3000)
            await conn.groupParticipantsUpdate(m.chat, [who], 'remove')
            m.reply(`♻️ Anda tersingkir dari grup *${groupMetadata.subject}* karena Anda telah diperingatkan *${war}* kali`, who)
        }
}
handler.help = ['warn @user']
handler.tags = ['group']
handler.command = ['warn'] 
handler.group = true
handler.admin = true
handler.botAdmin = true

module.exports = handler

const time = async (ms) => {
            return new Promise(resolve => setTimeout(resolve, ms));
        }
