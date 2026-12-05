const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const jidOf = p => p.jid || p.phoneNumber || p.id

let handler = async (m, { conn, args, participants, usedPrefix, command }) => {
    let n = parseInt(args[0])
    if (!n || n < 2 || n > 10) throw `👥 Masukkan jumlah tim (2-10).\n\nContoh: ${usedPrefix + command} 3`
    let pool = participants.map(jidOf).filter(j => j && j !== conn.user.jid)
    if (pool.length < n) throw `Member (${pool.length}) kurang dari jumlah tim (${n}).`
    for (let i = pool.length - 1; i > 0; i--) {
        let j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]]
    }
    let tim = Array.from({ length: n }, () => [])
    pool.forEach((j, i) => tim[i % n].push(j))
    let teks = `🏆 *PEMBAGIAN ${n} TIM*\n`
    tim.forEach((t, i) => { teks += `\n*Tim ${i + 1}* (${t.length})\n` + t.map(j => `◦ @${j.split('@')[0]}`).join('\n') + '\n' })
    await conn.sendMessage(m.chat, { text: teks, mentions: pool }, { quoted: m })
}

handler.help = ['bagitim <jumlah tim>']
handler.tags = ['group']
handler.command = /^(bagitim|acaktim)$/i
handler.group = true
handler.admin = true

module.exports = handler
