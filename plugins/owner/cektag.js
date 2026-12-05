const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, usedPrefix: _p }) => {
    let allPlugins = Object.entries(global.plugins).filter(([_, plugin]) => plugin && !plugin.disabled);

    let multiTag = [];
    let dupTag = [];

    for (let [file, plugin] of allPlugins) {
        let rawTags = Array.isArray(plugin.tags) ? plugin.tags : [plugin.tags];
        rawTags = rawTags.filter(Boolean);
        let uniqueTags = [...new Set(rawTags)];

        let fileName = file.split('/').pop();
        let helpArr = Array.isArray(plugin.help) ? plugin.help : [plugin.help];
        let cmdList = helpArr.filter(Boolean).map(h => ('customPrefix' in plugin) ? h : _p + h).join(', ') || fileName;

        if (uniqueTags.length !== rawTags.length) {
            dupTag.push({ file: fileName, cmd: cmdList, tags: rawTags });
        }
        if (uniqueTags.length > 1) {
            multiTag.push({ file: fileName, cmd: cmdList, tags: uniqueTags });
        }
    }

    let teks = `📋 *CEK HANDLER.TAGS GANDA*\n\n`;

    teks += `*🔀 Multi-Kategori* _(1 command, tampil di beberapa menu)_\n`;
    if (multiTag.length === 0) {
        teks += `Tidak ada.\n`;
    } else {
        for (let p of multiTag) {
            teks += `• *${p.cmd}*\n  📂 ${p.file}\n  🏷️ [${p.tags.join(', ')}]\n`;
        }
    }

    teks += `\n*⚠️ Tag Duplikat* _(kemungkinan typo, tag sama ditulis 2x)_\n`;
    if (dupTag.length === 0) {
        teks += `Tidak ada.\n`;
    } else {
        for (let p of dupTag) {
            teks += `• *${p.cmd}*\n  📂 ${p.file}\n  🏷️ [${p.tags.join(', ')}]\n`;
        }
    }

    teks += `\nTotal plugin dicek: ${allPlugins.length}\nMulti-kategori: ${multiTag.length} | Duplikat: ${dupTag.length}`;

    await conn.reply(m.chat, teks.trim(), m);
};

handler.help = ['cektag'];
handler.tags = ['owner'];
handler.command = /^(cektag|checktag|cekmultitag)$/i;
handler.owner = true;

module.exports = handler;