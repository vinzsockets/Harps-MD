// jodoh — pilih dua member acak untuk dijodohkan
const jidOf = p => p.jid || p.phoneNumber || p.id

let handler = async (m, { conn, participants }) => {
    let pool = participants.map(jidOf).filter(j => j && j !== conn.user.jid)
    if (pool.length < 2) throw 'Member grup kurang dari 2 orang.'
    let a = pool[Math.floor(Math.random() * pool.length)]
    let sisa = pool.filter(j => j !== a)
    let b = sisa[Math.floor(Math.random() * sisa.length)]
    let persen = 50 + Math.floor(Math.random() * 51)
    await conn.sendMessage(m.chat, { text: `💘 *JODOH HARI INI*\n\n@${a.split('@')[0]} ❤️ @${b.split('@')[0]}\n\nKecocokan: *${persen}%*`, mentions: [a, b] }, { quoted: m })
}

handler.help = ['jodoh']
handler.tags = ['group']
handler.command = /^(jodoh|jodohin)$/i
handler.group = true

module.exports = handler
