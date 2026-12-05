// pilih — bot memilihkan salah satu opsi
let handler = async (m, { conn, text, usedPrefix, command }) => {
    let opsi = (text || '').split('|').map(v => v.trim()).filter(Boolean)
    if (opsi.length < 2) throw `🎲 Pisahkan opsi dengan |\n\nContoh: ${usedPrefix + command} nasi goreng|mie ayam|bakso`
    let hasil = opsi[Math.floor(Math.random() * opsi.length)]
    m.reply(`🎲 Dari *${opsi.length}* pilihan, bot memilih:\n\n👉 *${hasil}*`)
}

handler.help = ['pilih <a|b|c>']
handler.tags = ['group']
handler.command = /^(pilih|pilihin)$/i
handler.group = true

module.exports = handler
