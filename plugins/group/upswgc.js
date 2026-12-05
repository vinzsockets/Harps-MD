const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const crypto = require("crypto");
const { prepareWAMessageMedia, generateWAMessageFromContent, buildInteractiveAdditionalNodes } = require('@vinzsocket/baileys');

const PENDING_TTL_MS = 10 * 60 * 1000;
const pendingSWGC = global.pendingSWGC || (global.pendingSWGC = new Map());
const TARGET_MARKER = 'SWGC_TARGET::';

function cleanExpiredPending() {
    const now = Date.now();
    for (const [sender, data] of pendingSWGC) {
        if (now - data.time > PENDING_TTL_MS) pendingSWGC.delete(sender);
    }
}

const handler = async (m, { conn, text, command, usedPrefix, isOwner, isAdmin }) => {

    if (command === 'delswgc' || command === 'hapusswgc') {
        if (!m.quoted) return m.reply("❌ Balas (tag) status grup milik bot yang ingin dihapus.");

        try {
            let statusId = m.msg?.contextInfo?.stanzaId || m.quoted.id;
            if (!statusId) return m.reply("❌ Gagal mendapatkan ID pesan status.");

            let key = { remoteJid: m.chat, fromMe: true, id: statusId };

            await conn.sendMessage(m.chat, { delete: key });
            return await conn.sendMessage(m.chat, { react: { text: "🗑️", key: m.key } });
        } catch (e) {
            console.error(e);
            return m.reply("❌ Gagal menghapus status. Pastikan Anda me-reply status asli buatan bot.");
        }
    }

    cleanExpiredPending();

    if (isOwner && text && text.startsWith(TARGET_MARKER)) {
        let targetJid = text.slice(TARGET_MARKER.length).trim();
        let pending = pendingSWGC.get(m.sender);

        if (!pending) {
            return m.reply(`❌ Status yang mau dipasang sudah kadaluarsa/tidak ditemukan.\n\nSilakan ulangi: ${usedPrefix}swgc <teks/media>`);
        }
        if (!targetJid.endsWith('@g.us')) return m.reply("❌ Grup tujuan tidak valid.");

        pendingSWGC.delete(m.sender);

        try {
            const messageSecret = crypto.randomBytes(32);
            const statusMsg = generateWAMessageFromContent(
                targetJid,
                {
                    groupStatusMessageV2: { message: pending.content },
                    messageContextInfo: { messageSecret }
                },
                { userJid: conn.user.id }
            );
            await conn.relayMessage(targetJid, statusMsg.message, { messageId: statusMsg.key.id });
            await conn.sendMessage(m.chat, { react: { text: "✅", key: m.key } });
        } catch (err) {
            console.error(err);
            m.reply("❌ Terjadi kesalahan saat memasang status ke grup terpilih.");
        }
        return;
    }

    if (!m.isGroup && !isOwner) {
        return m.reply("❌ Fitur membuat status (swgc) hanya bisa digunakan di dalam chat grup.");
    }

    if (!isOwner && !isAdmin) {
        return m.reply("❌ Hanya Admin Grup yang bisa membuat status grup.");
    }

    let q = m.quoted ? m.quoted : m;
    let mime = (q.msg || q).mimetype || '';

    let caption = text ? text.trim() : (q.text || q.caption || "");
    let explicitTargetJid = null;

    if (caption.includes("|") && isOwner) {
        const [newTarget, ...rest] = caption.split("|");
        explicitTargetJid = newTarget.trim();
        caption = rest.join("|").trim();
    }

    if (!caption && !mime) {
        return m.reply(`*Cara Pakai:*\n${usedPrefix}swgc <teks>\n\n*Fitur Media:*\nKirim/balas Gambar/Video/Audio dengan caption ${usedPrefix}swgc\n\n*Fitur Hapus:*\nBalas pesan status bot dengan ${usedPrefix}delswgc`);
    }

    try {
        let mentions = [];
        if (caption) {
            let matches = caption.match(/@(\d+)/g);
            if (matches) mentions = matches.map(v => v.replace('@', '') + '@s.whatsapp.net');
        }

        let content = {};

        if (mime) {
            let media = await q.download?.();
            if (!media && typeof conn.downloadMediaMessage === 'function') {
                media = await conn.downloadMediaMessage(q);
            }
            if (!media) return m.reply("❌ Gagal mengunduh media. Coba kirim ulang medianya.");

            if (/image/.test(mime)) {
                let mediaMsg = await prepareWAMessageMedia({ image: media }, { upload: conn.waUploadToServer });
                content = mediaMsg;
                content.imageMessage.caption = caption;
                if (mentions.length) content.imageMessage.contextInfo = { mentionedJid: mentions };
            }
            else if (/video/.test(mime)) {
                let mediaMsg = await prepareWAMessageMedia({ video: media }, { upload: conn.waUploadToServer });
                content = mediaMsg;
                content.videoMessage.caption = caption;
                if (mentions.length) content.videoMessage.contextInfo = { mentionedJid: mentions };
            }
            else if (/audio/.test(mime)) {
                let mediaMsg = await prepareWAMessageMedia({ audio: media, ptt: true }, { upload: conn.waUploadToServer });
                content = mediaMsg;
                if (mentions.length) content.audioMessage.contextInfo = { mentionedJid: mentions };
            }
        } else {
            const colors = [0xFFC24B51, 0xFF4A4242, 0xFF2B5B56, 0xFF654C4C, 0xFF54375A];
            content = {
                extendedTextMessage: {
                    text: caption,
                    backgroundArgb: colors[Math.floor(Math.random() * colors.length)],
                    textArgb: 0xFFFFFFFF,
                    contextInfo: mentions.length ? { mentionedJid: mentions } : {}
                }
            };
        }

        if (isOwner && !explicitTargetJid) {
            pendingSWGC.set(m.sender, { content, time: Date.now() });

            let dbChats = global.db.data.chats || {};
            let groupJids = Object.keys(dbChats).filter(jid => jid.endsWith('@g.us'));

            if (groupJids.length === 0) {
                pendingSWGC.delete(m.sender);
                return m.reply(`❌ Belum ada grup yang tercatat di database.\n\nGunakan format manual: ${usedPrefix}swgc grupId|teks`);
            }

            let rows = [];
            for (let jid of groupJids) {
                let groupName = jid.split('@')[0];
                try {
                    let meta = await conn.groupMetadata(jid);
                    if (meta?.subject) groupName = meta.subject;
                } catch (e) {
                }
                rows.push({
                    title: groupName,
                    description: `ID: ${jid}`,
                    id: `${usedPrefix}swgc ${TARGET_MARKER}${jid}`
                });
            }
            rows = rows.slice(0, 200);

            let listButton = [{
                name: "single_select",
                buttonParamsJson: JSON.stringify({
                    title: "🏘️ PILIH GRUP",
                    sections: [{
                        title: `Terdaftar ${rows.length} Grup`,
                        highlight_label: "Owner Only",
                        rows: rows
                    }]
                })
            }];

            let listMsg = generateWAMessageFromContent(m.chat, {
                viewOnceMessage: {
                    message: {
                        messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
                        interactiveMessage: {
                            contextInfo: { mentionedJid: [m.sender] },
                            body: { text: "👑 *PILIH GRUP TUJUAN SWGC*\n\nStatus sudah disiapkan. Tap salah satu grup di bawah untuk memasangnya." },
                            footer: { text: "© SWGC Group Selector" },
                            nativeFlowMessage: { buttons: listButton }
                        }
                    }
                }
            }, { quoted: m });

            await conn.relayMessage(m.chat, listMsg.message, {
                messageId: listMsg.key.id,
                additionalNodes: buildInteractiveAdditionalNodes(m.chat, listMsg.message)
            });
            return;
        }

        let targetJid = explicitTargetJid || m.chat;

        const messageSecret = crypto.randomBytes(32);
        const statusMsg = generateWAMessageFromContent(
            targetJid,
            {
                groupStatusMessageV2: { message: content },
                messageContextInfo: { messageSecret }
            },
            { userJid: conn.user.id }
        );

        await conn.relayMessage(targetJid, statusMsg.message, { messageId: statusMsg.key.id });
        await conn.sendMessage(m.chat, { react: { text: "✅", key: m.key } });

    } catch (err) {
        console.error(err);
        m.reply("❌ Terjadi kesalahan saat memproses status. Pastikan jaringan bot stabil.");
    }
};

handler.help = handler.command = ["upswgc", "swgc", "delswgc", "hapusswgc"];
handler.tags = ["group"];

module.exports = handler;
