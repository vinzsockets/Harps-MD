const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async(m, { conn, text }) => {
  if (!text) throw `Masukkan prefix baru yang ingin digunakan!\n\n*Contoh:* .setprefix #!.`
  
  global.prefix = new RegExp('^[' + (text || global.opts['prefix'] || '#.!').replace(/[|\\{}()[\]^$+*?.\-\^]/g, '\\$&') + ']')
  
  if (!global.opts) global.opts = {}
  global.opts['prefix'] = text

  await m.reply(`✅ *Sukses!* Prefix bot telah ditukar ke: *${text}*\n\nSilakan coba ketik: *${text[0]}menu*`)
}

handler.help = ['setprefix <prefix>']
handler.tags = ['owner']
handler.command = /^(setprefix)$/i

handler.rowner = true

handler.noJadibot = true
module.exports = handler
