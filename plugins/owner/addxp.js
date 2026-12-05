const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const { MessageType } = require('@vinzsocket/baileys');

let handler = async (m, { conn, text }) => {
  if (!text) {
    throw 'Masukkan jumlah xp yang ingin ditambahkan pada pengguna. Contoh: .addxp @user 10';
  }
    
 	if (typeof conn.chatRead === 'function') await conn.chatRead(m.chat).catch(() => {})
	conn.sendMessage(m.chat, {
		react: {
			text: '🕒',
			key: m.key,
		}
	}).catch(() => {})

  let mentionedJid = m.mentionedJid[0];
  if (!mentionedJid) {
    throw 'Tag pengguna yang ingin ditambahkan xpnya Contoh: .addxp @user 10';
  }

  let pointsToAdd = parseInt(text.split(' ')[1]);
  if (isNaN(pointsToAdd)) {
    throw 'Jumlah xp yang dimasukkan harus berupa angka. Contoh: .addxp @user 10';
  }

  let users = global.db.data.users;
  if (!users[mentionedJid]) {
    users[mentionedJid] = {
      exp: 0,
      lastclaim: 0
    };
  }

  users[mentionedJid].exp = (Number(users[mentionedJid].exp) || 0) + pointsToAdd;

  conn.reply(m.chat, `Berhasil menambahkan ${pointsToAdd}exp untuk @${mentionedJid.split('@')[0]}.`, m, {
    mentions: [mentionedJid]
  });
};

handler.help = ['addxp @user <jumlah xp>'];
handler.tags = ['owner'];
handler.command = /^addxp$/i;
handler.owner = true;

module.exports = handler;
