const { styleByPrompt } = require('../lib/aiStyle');
const { getErrorEngine } = require('../lib/Harps-Error_Enggine');

const error = getErrorEngine();

let handler = async (m, { conn, usedPrefix, command, isOwner }) => {
    var q = m.quoted ? m.quoted : m;
    var mime = (q.msg || q).mimetype || q.mediaType || '';

    if (!/image/g.test(mime) || /webp/g.test(mime)) {
        return m.reply(`Kirim/reply gambar dengan caption *${usedPrefix + command}*`);
    }

    await conn.sendMessage(m.chat, { react: { text: '🕕', key: m.key } });

    try {
        const img = await q.download?.();
        if (!img) throw 'Gagal download gambar, coba kirim ulang gambarnya.';

        const buff = await styleByPrompt(img, `Transform the subject of this image into a LEGO minifigure standing in a small LEGO brick diorama. Use glossy plastic texture, blocky body, simple printed face and clothing colors matching the original. Keep the pose and color scheme recognizable, macro toy photography, shallow depth of field, high detail.`);

        await conn.sendMessage(m.chat, { image: buff, caption: '🧱 LEGO Style' }, { quoted: m });
        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });
    } catch (e) {
        await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
        const { userMessage } = error.handle(e, { plugin: 'tolego', command, sender: m.sender, chat: m.chat, isGroup: m.isGroup, isOwner });
        m.reply(userMessage);
    }
};

handler.help = ['tolego'];
handler.command = ['tolego', 'lego', 'legofy', 'minifigure'];
handler.tags = ['ai'];
handler.premium = false;
handler.limit = true;

module.exports = handler;
