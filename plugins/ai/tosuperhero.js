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

        const buff = await styleByPrompt(img, `Transform the person in this image into an original superhero with a custom costume, flowing cape and heroic pose, standing on a city rooftop at sunset. Keep the original face and identity clearly visible, dramatic cinematic lighting, comic movie poster quality, high detail.`);

        await conn.sendMessage(m.chat, { image: buff, caption: '🦸 Superhero Style' }, { quoted: m });
        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });
    } catch (e) {
        await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
        const { userMessage } = error.handle(e, { plugin: 'tosuperhero', command, sender: m.sender, chat: m.chat, isGroup: m.isGroup, isOwner });
        m.reply(userMessage);
    }
};

handler.help = ['tosuperhero'];
handler.command = ['tosuperhero', 'superhero', 'pahlawan'];
handler.tags = ['ai'];
handler.premium = false;
handler.limit = true;

module.exports = handler;
