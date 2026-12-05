const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
function msToDate(ms) {
    let temp = ms;
    let days = Math.floor(temp / (24 * 60 * 60 * 1000));
    let daysms = temp % (24 * 60 * 60 * 1000);
    let hours = Math.floor(daysms / (60 * 60 * 1000));
    let hoursms = daysms % (60 * 60 * 1000);
    let minutes = Math.floor(hoursms / (60 * 1000));
    return `${days} hari ${hours} jam ${minutes} menit`;
}

let handler = async (m, { conn }) => {
    let sewaList = Object.entries(global.db.data.chats)
        .filter(([_, chat]) => chat.expired && chat.expired > Date.now())
        .map(([id]) => id);

    if (sewaList.length === 0) {
        return conn.reply(m.chat, `Tidak ada grup yang memiliki masa sewa aktif.`, m);
    }

    let listText = '‹ Daftar Grup Sewa Aktif:\n\n';
    for (let i = 0; i < sewaList.length; i++) {
        let chatId = sewaList[i];
        let remainingTime = global.db.data.chats[chatId].expired - Date.now();
        let groupInfo = conn.chats[chatId] || { subject: 'Tidak Dikenal' };
        listText += `*${i + 1}.* *Nama*: ${groupInfo.subject}\n  *ID*: ${chatId}\n  *Sisa Waktu*: ${msToDate(remainingTime)}\n\n`;
    }
    await conn.reply(m.chat, listText, m);
};

handler.help = ['listsewa'];
handler.tags = ['owner'];
handler.command = /^(listsewa)$/i;
handler.owner = true

handler.noJadibot = true

module.exports = handler;
