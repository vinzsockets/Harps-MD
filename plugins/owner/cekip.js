const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const fetch = require('node-fetch')

let handler = async (m, { conn }) => {
    await conn.sendMessage(m.chat, {
        react: { text: '🔎', key: m.key }
    })

    try {
        const res = await fetch('https://api.ipify.org?format=json')
        const data = await res.json()

        if (!data.ip) throw new Error('IP server tidak ditemukan')

        await m.reply(
            `*🖥️ SERVER IP*\n\n` +
            `🌐 *Public IP:* ${data.ip}\n` +
            `📡 *Status:* Online\n` +
            `🕐 *Checked:* ${new Date().toLocaleString('id-ID', {
                timeZone: 'Asia/Jakarta'
            })}`
        )

        await conn.sendMessage(m.chat, {
            react: { text: '✅', key: m.key }
        })

    } catch (e) {
        console.error('[CEKIP SERVER]', e)

        await conn.sendMessage(m.chat, {
            react: { text: '❌', key: m.key }
        })

        await m.reply(`❌ Gagal mengambil IP server!\n\n${e.message}`)
    }
}

handler.command = ['cekip', 'serverip', 'ipserver']
handler.help = ['cekip']
handler.tags = ['owner']
handler.owner = true
handler.premium = false
handler.limit = false

handler.noJadibot = true
module.exports = handler