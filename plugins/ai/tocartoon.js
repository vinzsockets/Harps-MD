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

        const buff = await styleByPrompt(img, `Transform this image into a vibrant cartoon style like Disney or Pixar animation. Apply bold colors, smooth shading, exaggerated features, and that playful cartoon aesthetic. Keep the original composition but make it look like a frame from an animated movie with clean lines, expressive faces, and bright cheerful colors.`);

        await conn.sendMessage(m.chat, { image: buff, caption: '🎬 Cartoon Style' }, { quoted: m });
        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });
    } catch (e) {
        await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
        const { userMessage } = error.handle(e, { plugin: 'tocartoon', command, sender: m.sender, chat: m.chat, isGroup: m.isGroup, isOwner });
        m.reply(userMessage);
    }
};

handler.help = ['tocartoon'];
handler.command = ['tocartoon', 'cartoon', 'cartoonify', 'tooncartoon'];
handler.tags = ['ai'];
handler.premium = false;
handler.limit = true;

module.exports = handler;
