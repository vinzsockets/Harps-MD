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

        const buff = await styleByPrompt(img, `Transform this image into Japanese manga style illustration. Apply black and white manga aesthetics with dramatic shading, speed lines, expressive eyes, and detailed screentones. Keep the original composition but convert it to look like a page from a Japanese manga with bold ink lines, dynamic poses, and that distinctive manga art style.`);

        await conn.sendMessage(m.chat, { image: buff, caption: '📖 Manga Style' }, { quoted: m });
        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });
    } catch (e) {
        await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
        const { userMessage } = error.handle(e, { plugin: 'tomanga', command, sender: m.sender, chat: m.chat, isGroup: m.isGroup, isOwner });
        m.reply(userMessage);
    }
};

handler.help = ['tomanga'];
handler.command = ['tomanga', 'manga', 'mangafy', 'mangastyle'];
handler.tags = ['ai'];
handler.premium = false;
handler.limit = true;

module.exports = handler;
