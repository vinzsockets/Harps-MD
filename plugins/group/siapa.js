// siapa — pilih satu member acak: "siapa yang paling ..."
const jidOf = p => p.jid || p.phoneNumber || p.id

let handler = async (m, { conn, text, participants, usedPrefix, command }) => {
    if (!text) throw `🎯 Lanjutkan kalimatnya.\n\nContoh: ${usedPrefix + command} paling pelit`
    let pool = participants.map(jidOf).filter(j => j && j !== conn.user.jid)
    if (!pool.length) throw 'Tidak ada member.'
    let pilih = pool[Math.floor(Math.random() * pool.length)]
    await conn.sendMessage(m.chat, { text: `🎯 Yang *${text}* di grup ini adalah… @${pilih.split('@')[0]}!`, mentions: [pilih] }, { quoted: m })
}

handler.help = ['siapa <kalimat>']
handler.tags = ['group']
handler.command = /^(siapa|siapayang)$/i
handler.group = true

module.exports = handler
