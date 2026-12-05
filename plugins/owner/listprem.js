const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler  = async (m, { conn, text, usedPrefix }) => {

	let users = global.db.data.users

  var text = ""
  var i = 1
  for (let jid in users){
    if (users[jid].premium){
      text += `\nPREMIUM ${i}.(@${jid.replace(/@.+/, '')})`
      i += 1
    }
  }

  return conn.reply(m.chat,`❏ Total Premium : ${i-1} user\n❏ Ingin Upgrade Ke Premium ?\nKetik *${usedPrefix}owner*\n${text}`, false, { contextInfo: { mentionedJid: conn.parseMention(text) }})
}
handler.help = ['listpremium']
handler.tags = ['info']
handler.command = /^(listpremium|premiumlist|listprem|premlist)$/i
handler.limit = true
module.exports = handler
