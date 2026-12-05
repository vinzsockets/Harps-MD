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

        const buff = await styleByPrompt(img, `Transform skin tone to a darker complexion, maintain facial features, realistic shadows, high detail, natural skin texture, no distortion`);

        await conn.sendMessage(m.chat, { image: buff, caption: '🖤 Black Skin Style' }, { quoted: m });
        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });
    } catch (e) {
        await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
        const { userMessage } = error.handle(e, { plugin: 'toblack', command, sender: m.sender, chat: m.chat, isGroup: m.isGroup, isOwner });
        m.reply(userMessage);
    }
};

handler.help = ['toblack'];
handler.command = ['toblack', 'black', 'hitamkan', 'hitam', 'tohitam', 'hytamkan'];
handler.tags = ['ai'];
handler.premium = false;
handler.limit = true;

module.exports = handler;
