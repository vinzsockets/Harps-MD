const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const fs = require('fs');
const path = require('path');

let handler = async (m, { conn, usedPrefix }) => {
    
    let loadingCaption = '⏳ _Scanning sistem root dan memori plugin..._\n_Mohon tunggu sebentar..._';
    await conn.sendMessage(m.chat, { 
        document: fs.readFileSync('./image/foto.jpg'),
        fileName: 'HARPS MD.jpg', 
        mimetype: 'image/jpeg', 
        caption: loadingCaption,
        contextInfo: {
            isForwarded: true,
            forwardingScore: 999,
            forwardedNewsletterMessageInfo: {
                newsletterJid: global.idChannel || "120363427915199733@newsletter", 
                newsletterName: "Vinz MD", 
                serverMessageId: -1
            }
        }
    }, { quoted: m });

    let pluginDir = path.join(__dirname, '../plugins'); 
    let files = fs.readdirSync(pluginDir).filter(v => v.endsWith('.js'));
    let healthyFeaturesCount = 0;

    for (let file of files) {
        let fullPath = path.join(pluginDir, file);
        try {
            let plugin = require(fullPath);
            
            let isFunction = typeof plugin === 'function';
            let isPassivePlugin = typeof plugin === 'object' && plugin !== null && 
                                  (typeof plugin.before === 'function' || 
                                   typeof plugin.all === 'function' || 
                                   typeof plugin.after === 'function' ||
                                   typeof plugin.handler === 'function' ||
                                   plugin.command);
            let isBackgroundProcess = file.startsWith('_');

            if (isFunction || isPassivePlugin || isBackgroundProcess) {
                if (plugin.help) {
                    healthyFeaturesCount += Array.isArray(plugin.help) ? plugin.help.length : 1;
                } else if (plugin.command) {
                    healthyFeaturesCount += Array.isArray(plugin.command) ? plugin.command.length : 1;
                }
            }
        } catch (e) {
            continue;
        }
    }

    let bodyText = `╭─〔 🍃 〕 Harps MD\n│ ↬ ${healthyFeaturesCount}+ fitur siap pakai\n│ ↬ menu stiker, maker, fun, tools\n│ ↬ auto downloader\n│ ↬ smart auto AI with sessions\n│ ↬ rapih & bersih — cocok untuk pemula\n│ ↬ selalu diupdate — teknologi terbaru\n│ ↬ menu button simple & struktur rapi\n│ ↬ anti over-limit & anti bad session\n│ ↬ Banyak script di-enc (Versi Gratis)\n│ ↬ Price : Rp 0 / GRATIS\n╰───────────────〔 🍃 〕`

    await conn.sendMessage(m.chat, { 
        document: fs.readFileSync('./image/foto.jpg'),
        fileName: 'HARPS MD.jpg', 
        mimetype: 'image/jpeg', 
        caption: bodyText,
        contextInfo: {
            isForwarded: true,
            forwardingScore: 999,
            forwardedNewsletterMessageInfo: {
                newsletterJid: global.idChannel || "120363427915199733@newsletter", 
                newsletterName: "Vinz MD", 
                serverMessageId: -1
            }
        }
    }, { quoted: m });
};

handler.help = ['scanplugin'];
handler.tags = ['info'];
handler.command = /^(scanplugin|checkplugin)$/i;

module.exports = handler;
