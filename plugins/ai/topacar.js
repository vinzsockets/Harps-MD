const { styleByPrompt } = require('../lib/aiStyle');
const { getErrorEngine } = require('../lib/Harps-Error_Enggine');

const error = getErrorEngine();

const PACAR_CEWEK = `Edit this photo so the person is posing together with a beautiful, affectionate girlfriend standing close beside them, like a sweet romantic couple photo. Keep the original person's face, identity, hairstyle, clothing and pose exactly the same. Add a natural-looking girlfriend with a warm smile and her arm gently around them, matching the scene lighting, consistent perspective, realistic shadows and skin texture, photorealistic, high detail, no distortion.`;

const PACAR_COWOK = `Edit this photo so the person is posing together with a handsome, affectionate boyfriend standing close beside them, like a sweet romantic couple photo. Keep the original person's face, identity, hairstyle, clothing and pose exactly the same. Add a natural-looking boyfriend with a warm smile and his arm gently around them, matching the scene lighting, consistent perspective, realistic shadows and skin texture, photorealistic, high detail, no distortion.`;

let handler = async (m, { conn, usedPrefix, command, isOwner }) => {
    var q = m.quoted ? m.quoted : m;
    var mime = (q.msg || q).mimetype || q.mediaType || '';

    if (!/image/g.test(mime) || /webp/g.test(mime)) {
        return m.reply(`💕 *Pacar Style*\n\nKirim/reply gambar dengan caption *${usedPrefix + command}*\n\nVarian: *topacar* (pacar cewek), *topacarcowok* (pacar cowok)`);
    }

    await conn.sendMessage(m.chat, { react: { text: '🕕', key: m.key } });

    try {
        const img = await q.download?.();
        if (!img) throw 'Gagal download gambar, coba kirim ulang gambarnya.';

        const cmd = command.toLowerCase();
        const cowok = ['topacarcowok', 'pacarcowok', 'topacar2', 'pacar2'].includes(cmd);

        const buff = await styleByPrompt(img, cowok ? PACAR_COWOK : PACAR_CEWEK);

        await conn.sendMessage(m.chat, { image: buff, caption: cowok ? '💕 Pacar Cowok' : '💕 Pacar Cewek' }, { quoted: m });
        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });
    } catch (e) {
        await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
        const { userMessage } = error.handle(e, { plugin: 'topacar', command, sender: m.sender, chat: m.chat, isGroup: m.isGroup, isOwner });
        m.reply(userMessage);
    }
};

handler.help = ['topacar', 'topacarcowok'];
handler.command = ['topacar', 'pacar', 'pacarcewek', 'topacarcowok', 'pacarcowok', 'topacar2', 'pacar2'];
handler.tags = ['ai'];
handler.premium = false;
handler.limit = true;

module.exports = handler;
