// ship — hitung kecocokan dua orang (hasil tetap untuk pasangan yang sama)
let handler = async (m, { conn, usedPrefix, command }) => {
    let tag = m.mentionedJid || []
    let a, b
    if (tag.length >= 2) { a = tag[0]; b = tag[1] }
    else if (tag.length === 1) { a = m.sender; b = tag[0] }
    else if (m.quoted) { a = m.sender; b = m.quoted.sender }
    else throw `💞 Tag dua orang, atau satu orang (kamu jadi pasangannya).\n\nContoh: ${usedPrefix + command} @a @b`
    let kunci = [a, b].sort().join('|')
    let h = 0
    for (let i = 0; i < kunci.length; i++) h = (h * 31 + kunci.charCodeAt(i)) % 101
    let bar = '█'.repeat(Math.round(h / 10)) + '░'.repeat(10 - Math.round(h / 10))
    let komentar = h >= 85 ? 'Cocok banget, langsung halalin! 💍' : h >= 65 ? 'Cocok, tinggal usaha dikit lagi 😉' : h >= 40 ? 'Lumayan, perlu kenalan lebih jauh 🙂' : 'Mending temenan aja dulu 😅'
    await conn.sendMessage(m.chat, { text: `💞 *SHIP*\n\n@${a.split('@')[0]} ✖ @${b.split('@')[0]}\n\n[${bar}] *${h}%*\n${komentar}`, mentions: [a, b] }, { quoted: m })
}

handler.help = ['ship @a @b']
handler.tags = ['group']
handler.command = /^(ship|cocok)$/i
handler.group = true

module.exports = handler
