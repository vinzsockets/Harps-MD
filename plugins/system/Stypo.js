const { generateWAMessageFromContent, buildInteractiveAdditionalNodes } = require('@vinzsocket/baileys')

// Fungsi Levenshtein Distance untuk menghitung kemiripan string
function levenshtein(a, b) {
    if (a.length === 0) return b.length;
    if (b.length === 0) return a.length;

    const matrix = Array(b.length + 1).fill(null).map(() => Array(a.length + 1).fill(null));

    for (let i = 0; i <= a.length; i++) matrix[0][i] = i;
    for (let j = 0; j <= b.length; j++) matrix[j][0] = j;

    for (let j = 1; j <= b.length; j++) {
        for (let i = 1; i <= a.length; i++) {
            const indicator = a[i - 1] === b[j - 1] ? 0 : 1;
            matrix[j][i] = Math.min(
                matrix[j][i - 1] + 1, 
                matrix[j - 1][i] + 1, 
                matrix[j - 1][i - 1] + indicator 
            );
        }
    }
    return matrix[b.length][a.length];
}

let handler = m => m;

handler.before = async function (m, { conn }) {
    try {
        let bodyText = m.text || m.body || '';
        if (!bodyText) return;

        const prefixRegex = /^[.\/#!%^&\\+-]/;
        let match = bodyText.match(prefixRegex);
        if (!match) return;

        let prefix = match[0];
        let usedCommand = bodyText.slice(prefix.length).trim().split(' ')[0].toLowerCase();
        if (!usedCommand) return;

        let isCommandValid = false;
        let availableHelps = new Set();
        
        // Buat string acak untuk ngetes apakah sebuah regex itu wildcard (menangkap semua chat)
        const randomString = "x" + Math.random().toString(36).substring(7);

        for (let p in global.plugins) {
            let plugin = global.plugins[p];
            if (!plugin || plugin.disabled) continue;

            // 1. Kumpulkan command dari help untuk rekomendasi typo
            if (plugin.help) {
                let helps = Array.isArray(plugin.help) ? plugin.help : [plugin.help];
                helps.forEach(h => {
                    if (typeof h === 'string' && h.trim()) {
                        let cleanHelp = h.trim().split(' ')[0].toLowerCase();
                        if (cleanHelp) availableHelps.add(cleanHelp);
                    }
                });
            }

            // 2. Cek apakah command yang diketik valid (persis dengan eksekusi bot)
            if (plugin.command && !isCommandValid) {
                let isAccept = plugin.command instanceof RegExp ? 
                    plugin.command.test(usedCommand) :
                    Array.isArray(plugin.command) ? 
                        plugin.command.some(cmd => cmd instanceof RegExp ? cmd.test(usedCommand) : cmd === usedCommand) :
                        typeof plugin.command === 'string' ? plugin.command === usedCommand : false;
                
                if (isAccept) {
                    // FILTER: Jika regex ini juga menangkap string acak (wildcard/auto-responder), abaikan
                    let isWildcard = false;
                    if (plugin.command instanceof RegExp) {
                        isWildcard = plugin.command.test(randomString);
                    } else if (Array.isArray(plugin.command)) {
                        isWildcard = plugin.command.some(cmd => cmd instanceof RegExp && cmd.test(randomString));
                    }
                    
                    if (!isWildcard) {
                        isCommandValid = true;
                    }
                }
            }
        }

        // Jika command yang diketik benar-benar valid, jangan lakukan apapun (skip auto correct)
        if (isCommandValid) return;

        // 3. Jika command tidak valid, cari rekomendasi typo dari daftar help
        let bestMatch = '';
        let highestSimilarity = 0;

        for (let cmd of availableHelps) {
            let distance = levenshtein(usedCommand, cmd);
            let maxLen = Math.max(usedCommand.length, cmd.length);
            let similarity = ((1 - distance / maxLen) * 100);

            if (similarity > highestSimilarity) {
                highestSimilarity = similarity;
                bestMatch = cmd;
            }
        }

        if (highestSimilarity >= 60 && highestSimilarity < 100) {
            let textMsg = `🤔 *Command Tidak Ditemukan*\n\nSepertinya kamu salah ketik.\nApakah maksud kamu adalah command \`${prefix}${bestMatch}\` ?\n\n╭─〔 Detail Typo 〕\n│ ⌁ Input : \`${prefix}${usedCommand}\`\n│ ⌁ Maksud : \`${prefix}${bestMatch}\`\n╰ ⌁ Akurasi : ${highestSimilarity.toFixed(1)}%`;

            try {
                let actionButtons = [{
                    name: "quick_reply",
                    buttonParamsJson: JSON.stringify({
                        display_text: `${prefix}${bestMatch}`,
                        id: `${prefix}${bestMatch}`
                    })
                }];

                let msg = generateWAMessageFromContent(m.chat, {
                    viewOnceMessage: {
                        message: {
                            messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
                            interactiveMessage: {
                                contextInfo: { mentionedJid: [m.sender] },
                                body: { text: textMsg },
                                footer: { text: `© Auto Correct` },
                                nativeFlowMessage: {
                                    buttons: actionButtons
                                }
                            }
                        }
                    }
                }, { quoted: m });

                await conn.relayMessage(m.chat, msg.message, {
                    messageId: msg.key.id,
                    additionalNodes: buildInteractiveAdditionalNodes(m.chat, msg.message)
                });
            } catch (buttonError) {
                console.error("[Typo Detect] UI Button Error, fallback ke text:", buttonError.message);
                await conn.sendMessage(m.chat, { text: textMsg }, { quoted: m });
            }
            return true; 
        }
    } catch (e) {
        console.error("Typo Detector Runtime Error:", e);
    }
};

module.exports = handler;
