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

let handler = async (m, { conn, text, command, usedPrefix }) => {
    if (!text) throw `Contoh penggunaan: ${usedPrefix + command} <nomor urut>\n\nGunakan *${usedPrefix}listsewa* untuk melihat daftar grup sewa aktif.`;
    if (!/^\d+$/.test(text)) throw "Nomor urut harus berupa angka!";

    let sewaList = Object.entries(global.db.data.chats)
        .filter(([_, chat]) => chat.expired && chat.expired > Date.now())
        .map(([id]) => id);

    let index = parseInt(text) - 1;
    if (index < 0 || index >= sewaList.length) throw "Nomor urut tidak valid!";

    let chatId = sewaList[index];
    let remainingTime = global.db.data.chats[chatId].expired - Date.now();
    let groupInfo = conn.chats[chatId] || { subject: 'Tidak Dikenal' };

    await conn.reply(m.chat, `Informasi Sewa Grup *${groupInfo.subject}*:\n\n*ID*: ${chatId}\n*Sisa Waktu*: ${msToDate(remainingTime)}`, m);
};

handler.help = ['ceksewa <nomor urut>'];
handler.tags = ['owner'];
handler.command = /^(ceksewa|csewa)$/i;
handler.owner = true

handler.noJadibot = true

module.exports = handler;
