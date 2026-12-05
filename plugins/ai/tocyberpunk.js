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

        const buff = await styleByPrompt(img, `Transform this image into a cyberpunk scene. Place the subject in a rainy futuristic neon city at night with glowing pink, blue and purple neon signs, holographic ads, wet reflective streets and cinematic lighting. Add subtle cybernetic accessories. Keep the original face and identity, ultra detailed, high quality.`);

        await conn.sendMessage(m.chat, { image: buff, caption: '🌆 Cyberpunk Style' }, { quoted: m });
        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });
    } catch (e) {
        await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
        const { userMessage } = error.handle(e, { plugin: 'tocyberpunk', command, sender: m.sender, chat: m.chat, isGroup: m.isGroup, isOwner });
        m.reply(userMessage);
    }
};

handler.help = ['tocyberpunk'];
handler.command = ['tocyberpunk', 'cyberpunk', 'futuristik'];
handler.tags = ['ai'];
handler.premium = false;
handler.limit = true;

module.exports = handler;
