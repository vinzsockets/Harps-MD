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

        const buff = await styleByPrompt(img, `Transform this image into Studio Ghibli anime style. Make the characters look like they belong in a Ghibli movie with soft colors, detailed backgrounds, expressive eyes, and that signature warm, magical atmosphere. Keep the original composition but apply the distinct Ghibli artistic style with watercolor-like textures and dreamy lighting.`);

        await conn.sendMessage(m.chat, { image: buff, caption: '🎨 Anime/Ghibli Style' }, { quoted: m });
        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });
    } catch (e) {
        await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
        const { userMessage } = error.handle(e, { plugin: 'toanime', command, sender: m.sender, chat: m.chat, isGroup: m.isGroup, isOwner });
        m.reply(userMessage);
    }
};

handler.help = ['toanime'];
handler.command = ['toanime', 'jadianime', 'animefy'];
handler.tags = ['ai'];
handler.premium = false;
handler.limit = true;

module.exports = handler;
