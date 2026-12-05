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

        const buff = await styleByPrompt(img, `Transform this image into a classical oil painting style. Apply thick brushstrokes, rich colors, and the texture of traditional oil paint on canvas. Keep the original composition but make it look like a masterpiece painting with visible brushwork, artistic color blending, and that timeless gallery-quality aesthetic.`);

        await conn.sendMessage(m.chat, { image: buff, caption: '🖼️ Oil Painting Style' }, { quoted: m });
        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });
    } catch (e) {
        await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
        const { userMessage } = error.handle(e, { plugin: 'tooilpainting', command, sender: m.sender, chat: m.chat, isGroup: m.isGroup, isOwner });
        m.reply(userMessage);
    }
};

handler.help = ['tooilpainting'];
handler.command = ['tooilpainting', 'oilpainting', 'tooil', 'oil'];
handler.tags = ['ai'];
handler.premium = false;
handler.limit = true;

module.exports = handler;
