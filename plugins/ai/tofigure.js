const { styleByPrompt, styleByEndpoint } = require('../lib/aiStyle');
const { getErrorEngine } = require('../lib/Harps-Error_Enggine');

const error = getErrorEngine();

const FIGURINE_PROMPT = `Using the model, create a 1/7 scale commercialized figurine of the characters in the picture, in a realistic style, in a real environment. The figurine is placed on a computer desk. The figurine has a round transparent acrylic base, with no text on the base. The content on the computer screen is the modeling process of this figurine. Next to the computer screen is a BANDAI-style toy packaging box printed with the original artwork. The packaging features two-dimensional flat illustrations.`;

let handler = async (m, { conn, usedPrefix, command, isOwner }) => {
    var q = m.quoted ? m.quoted : m;
    var mime = (q.msg || q).mimetype || q.mediaType || '';

    if (!/image/g.test(mime) || /webp/g.test(mime)) {
        return m.reply(`🎭 *Figure/Action Style*\n\nKirim/reply gambar dengan caption *${usedPrefix + command}*\n\nVarian: *tofigure*, *tofigure2*, *tofigure3*`);
    }

    await conn.sendMessage(m.chat, { react: { text: '🕕', key: m.key } });

    try {
        const img = await q.download?.();
        if (!img) throw 'Gagal download gambar, coba kirim ulang gambarnya.';

        let buff;
        let label;
        const cmd = command.toLowerCase();

        if (cmd === 'tofigure2' || cmd === 'figurev2' || cmd === 'figure2') {
            buff = await styleByEndpoint(img, 'tofigurav3');
            label = 'Figure Style v2';
        } else if (cmd === 'tofigure3' || cmd === 'figurine3' || cmd === 'bandai3' || cmd === 'actionfigure3') {
            buff = await styleByPrompt(img, FIGURINE_PROMPT);
            label = 'Figurine/Action Figure';
        } else {
            buff = await styleByEndpoint(img, 'tofigura');
            label = 'Figure Style';
        }

        await conn.sendMessage(m.chat, { image: buff, caption: `🎭 ${label}` }, { quoted: m });
        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });
    } catch (e) {
        await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
        const { userMessage } = error.handle(e, { plugin: 'tofigure', command, sender: m.sender, chat: m.chat, isGroup: m.isGroup, isOwner });
        m.reply(userMessage);
    }
};

handler.help = ['tofigure', 'tofigure2', 'tofigure3'];
handler.command = ['tofigure', 'figure', 'figurestyle', 'tofigure2', 'figurev2', 'figure2', 'tofigure3', 'figurine3', 'bandai3', 'actionfigure3'];
handler.tags = ['ai'];
handler.premium = false;
handler.limit = true;

module.exports = handler;
