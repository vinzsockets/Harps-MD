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

        const buff = await styleByPrompt(img, `Transform this image into a professional passport-style ID photo. Keep the face, identity and hairstyle exactly the same, dress the person in a neat formal outfit (white shirt with dark blazer or suit), face the camera straight with a neutral expression, evenly lit with a plain solid red background. Sharp focus, crisp edges, high quality.`);

        await conn.sendMessage(m.chat, { image: buff, caption: '🪪 Pas Foto Style' }, { quoted: m });
        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });
    } catch (e) {
        await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
        const { userMessage } = error.handle(e, { plugin: 'topasfoto', command, sender: m.sender, chat: m.chat, isGroup: m.isGroup, isOwner });
        m.reply(userMessage);
    }
};

handler.help = ['topasfoto'];
handler.command = ['topasfoto', 'pasfoto', 'pasphoto', 'idphoto'];
handler.tags = ['ai'];
handler.premium = false;
handler.limit = true;

module.exports = handler;
