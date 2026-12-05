const fs = require('fs')
const path = require('path')
const { getErrorEngine } = require(path.join(process.cwd(), 'lib', 'Harps-Error_Enggine.js'))

const IMAGE_AFK = './assets/image/afk.jpg'

function loadImage(file, context) {
    try {
        return fs.readFileSync(file)
    } catch (e) {
        getErrorEngine().report(new Error(`File gambar tidak ditemukan atau gagal dibaca: ${file} (${e.code || e.message})`), context)
        return null
    }
}

let handler = async (m, { text, conn }) => {
    const context = {
        plugin: 'afk.js',
        command: 'afk',
        sender: m.sender,
        chat: m.chat,
        isGroup: m.isGroup
    }

    let user = global.db.data.users[m.sender]
    if (!user) throw new Error(`Data user tidak ditemukan di database untuk ${m.sender}`)

    user.afk = +new Date
    user.afkReason = text

    let alasan = text ? text : 'Tanpa Alasan'
    let caption = `╭─〔 🍃 〕 *Afk Mode Active*\n│ ⌁ Alasan : ${alasan}\n│ ⌁ Status : 🔴 Lagi ngilang\n╰──────────〔 🍃 〕\n\n* ੈ✩‧₊˚mini nOtes ᗢ 💌 3\n⑅ yang mention bakal dikasih tau kok\n⑅ sabar ya, nanti juga balik~`

    let mediaGambar = loadImage(IMAGE_AFK, context)

    if (!mediaGambar) {
        await conn.sendMessage(m.chat, { text: caption }, { quoted: m })
        return
    }

    await conn.sendMessage(m.chat, {
        document: mediaGambar,
        fileName: 'Mode AFK Aktif',
        mimetype: 'image/jpeg',
        jpegThumbnail: mediaGambar,
        caption: caption
    }, { quoted: m })
}

handler.help = ['afk [alasan]']
handler.tags = ['info']
handler.command = /^afk$/i

module.exports = handler
