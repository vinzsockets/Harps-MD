const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let fs = require('fs')
let path = require('path')

let handler = async (m, { conn, text, command, usedPrefix }) => {
    conn.tmpPlugin = conn.tmpPlugin ? conn.tmpPlugin : {}

    if (!conn.tmpPlugin[m.sender]) return m.reply(`Belum ada kode yang dikirim. Gunakan ${usedPrefix}postplugins terlebih dahulu.`)
    if (!text) return m.reply(`Masukkan nama filenya!\nContoh: ${usedPrefix + command} info-creator`)

    let filename = path.basename(text.trim())
    if (!filename || filename === '.js') return m.reply('Nama file tidak valid!')
    if (!filename.endsWith('.js')) {
        filename += '.js'
    }
    try {
        new (require('vm').Script)('(function (exports, require, module, __filename, __dirname) { ' + conn.tmpPlugin[m.sender] + '\n});', { filename })
    } catch (e) {
        return m.reply(`Kode punya syntax error, plugin tidak disimpan:\n${e.message}`)
    }

    let filePath = path.join(process.cwd(), 'plugins', filename)

    fs.writeFileSync(filePath, conn.tmpPlugin[m.sender])
    delete conn.tmpPlugin[m.sender]

    m.reply(`Sukses! Plugin tersimpan dengan nama ${filename}`)
}

handler.command = ['konfirmasipl']
handler.help = ['konfirmasipl']
handler.tags = ['owner']
handler.owner = true

handler.noJadibot = true
module.exports = handler
