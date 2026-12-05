const fs = require('fs')
const path = require('path')
const { getErrorEngine } = require(path.join(process.cwd(), 'lib', 'Harps-Error_Enggine.js'))

const IMAGE_AFK = './assets/image/afk.jpg'
const IMAGE_BACK = './assets/image/afknon.jpg'

const missingReported = new Set()

function loadImage(file, context) {
    try {
        return fs.readFileSync(file)
    } catch (e) {
        if (!missingReported.has(file)) {
            missingReported.add(file)
            getErrorEngine().report(new Error(`File gambar tidak ditemukan atau gagal dibaca: ${file} (${e.code || e.message})`), context)
        }
        return null
    }
}

async function safeSend(conn, jid, content, quoted, context) {
    try {
        await conn.sendMessage(jid, content, { quoted })
    } catch (e) {
        getErrorEngine().report(e, context)
    }
}

let handler = m => m
handler.before = async function (m) {
    let conn = this
    const context = {
        plugin: 'Safk.js',
        command: 'afk-before',
        sender: m?.sender,
        chat: m?.chat,
        isGroup: m?.isGroup
    }

    try {
        if (m.key.fromMe) return true

        if (!global.afkProcessedMessages) global.afkProcessedMessages = new Set()
        const msgId = m.key.id
        if (global.afkProcessedMessages.has(msgId)) return true
        global.afkProcessedMessages.add(msgId)

        if (global.afkProcessedMessages.size > 1500) global.afkProcessedMessages.clear()

        let user = global.db.data.users[m.sender]

        if (user && user.afk > -1 && (Date.now() - user.afk > 3000)) {
            const durasi = clockString(Date.now() - user.afk)

            user.afk = -1
            user.afkReason = ''
            user.afkSpam = 0

            let captionKembali = `╭─〔 🍃 〕 Welcome Back,\n@${m.sender.split('@')[0]}\n│ ⌁ Durasi : ${durasi}\n│ ⌁ Status : 🟢 Online lagi\n╰──────────〔 🍃 〕`

            let mediaGambar = loadImage(IMAGE_BACK, context)

            if (mediaGambar) {
                await safeSend(conn, m.chat, {
                    document: mediaGambar,
                    fileName: 'Mode AFK Nonaktifkan',
                    mimetype: 'image/jpeg',
                    jpegThumbnail: mediaGambar,
                    caption: captionKembali,
                    mentions: [m.sender]
                }, m, context)
            } else {
                await safeSend(conn, m.chat, { text: captionKembali, mentions: [m.sender] }, m, context)
            }
        }

        let jids = [...new Set([...(m.mentionedJid || []), ...(m.quoted ? [m.quoted.sender] : [])])]

        for (let jid of jids) {
            let userAFK = global.db.data.users[jid]
            if (!userAFK) continue

            let afkTime = userAFK.afk
            if (!afkTime || afkTime < 0) continue

            userAFK.afkSpam = userAFK.afkSpam || 0
            const now = Date.now()
            if (now - userAFK.afkSpam < 5000) continue
            userAFK.afkSpam = now

            let reason = userAFK.afkReason || 'Tanpa alasan'

            let captionPeringatan = `Sssttt! sedang afk, jangan reply pesan / tag dlu ya...\n\n╭─〔 🍃 〕 *Sedang Afk*\n│ ⌁ Durasi : ${clockString(now - afkTime)}\n│ ⌁ Alasan : ${reason}\n│ ⌁ Status : 🔴 Sedang afk\n╰──────────〔 🍃 〕`

            let mediaGambar = loadImage(IMAGE_AFK, context)

            if (mediaGambar) {
                await safeSend(conn, m.chat, {
                    document: mediaGambar,
                    fileName: 'MASIH AFK',
                    mimetype: 'image/jpeg',
                    jpegThumbnail: mediaGambar,
                    caption: captionPeringatan
                }, m, context)
            } else {
                await safeSend(conn, m.chat, { text: captionPeringatan }, m, context)
            }
        }
    } catch (e) {
        getErrorEngine().report(e, context)
    }

    return true
}

module.exports = handler

function clockString(ms) {
    let h = isNaN(ms) ? '--' : Math.floor(ms / 3600000)
    let m = isNaN(ms) ? '--' : Math.floor(ms / 60000) % 60
    let s = isNaN(ms) ? '--' : Math.floor(ms / 1000) % 60
    return [h, m, s].map(v => v.toString().padStart(2, 0)).join(':')
}
