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

        const buff = await styleByPrompt(img, `Transform this image into a high-quality 3D rendered style like Pixar or DreamWorks CGI. Apply realistic lighting, smooth textures, and that polished 3D animated movie look. Keep the original composition but make it look like a frame from a modern 3D animated film with subsurface scattering on skin, detailed hair, and cinematic lighting.`);

        await conn.sendMessage(m.chat, { image: buff, caption: '🧊 3D Render Style' }, { quoted: m });
        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });
    } catch (e) {
        await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
        const { userMessage } = error.handle(e, { plugin: 'to3d', command, sender: m.sender, chat: m.chat, isGroup: m.isGroup, isOwner });
        m.reply(userMessage);
    }
};

handler.help = ['to3d'];
handler.command = ['to3d', '3d', '3dfy', 'to3dmodel'];
handler.tags = ['ai'];
handler.premium = false;
handler.limit = true;

module.exports = handler;
