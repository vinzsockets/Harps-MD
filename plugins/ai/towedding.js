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

        const buff = await styleByPrompt(img, `Transform this photo into an elegant wedding portrait. Dress the subject in a beautiful wedding outfit with tasteful accessories, set in a romantic wedding venue with soft flowers and warm golden light. Keep the original face, identity and features exactly the same, photorealistic, professional photography, high detail.`);

        await conn.sendMessage(m.chat, { image: buff, caption: '💍 Wedding Style' }, { quoted: m });
        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });
    } catch (e) {
        await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
        const { userMessage } = error.handle(e, { plugin: 'towedding', command, sender: m.sender, chat: m.chat, isGroup: m.isGroup, isOwner });
        m.reply(userMessage);
    }
};

handler.help = ['towedding'];
handler.command = ['towedding', 'wedding', 'nikah', 'tonikah'];
handler.tags = ['ai'];
handler.premium = false;
handler.limit = true;

module.exports = handler;
