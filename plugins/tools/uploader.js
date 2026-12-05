const { generateWAMessageFromContent, buildInteractiveAdditionalNodes } = require('@vinzsocket/baileys');
const { uploadFile, uploadWith, listUploaders, getFileExt } = require('../lib/uploadFile');

// ==========================================
// SESI SEMENTARA (nyimpen buffer sambil nunggu user pilih provider)
// ==========================================
const uploaderSessions = {};

const setSession = (sender, data) => {
    if (uploaderSessions[sender]?.timeout) clearTimeout(uploaderSessions[sender].timeout);
    uploaderSessions[sender] = {
        ...data,
        busy: false,
        timeout: setTimeout(() => {
            delete uploaderSessions[sender];
        }, 5 * 60 * 1000) // Sesi hangus dalam 5 Menit
    };
};

const clearSession = (sender) => {
    if (uploaderSessions[sender]?.timeout) clearTimeout(uploaderSessions[sender].timeout);
    delete uploaderSessions[sender];
};

// ==========================================
// HELPER REACTION & FORMAT UKURAN
// ==========================================
const react = async (conn, m, emoji) => {
    try { await conn.sendMessage(m.chat, { react: { text: emoji, key: m.key } }); } catch (e) {}
};

const fmtSize = (bytes) => {
    if (!bytes) return '0 KB';
    if (bytes > 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${(bytes / 1024).toFixed(2)} KB`;
};

let handler = async (m, { conn, usedPrefix, command, args }) => {
    let cmd = command.toLowerCase();

    // ==========================================
    // EKSEKUSI UPLOAD KE PROVIDER YANG DIPILIH
    // ==========================================
    if (cmd === 'prosesupload') {
        let providerKey = (args[0] || '').toLowerCase();
        let session = uploaderSessions[m.sender];

        if (!session) {
            await react(conn, m, '❌');
            return m.reply('⏳ Sesi upload sudah habis. Silakan kirim ulang media lalu pilih provider.');
        }

        if (session.busy) {
            return m.reply('⏳ Upload sebelumnya masih berjalan, tunggu sebentar ya.');
        }

        // "auto" = uploadFile (coba semua server berurutan), selain itu = server yang dipilih
        let isAuto = providerKey === 'auto';
        let provider = isAuto
            ? { name: 'Otomatis' }
            : listUploaders(session.fileName).find(u => u.name.toLowerCase() === providerKey);

        if (!provider) {
            await react(conn, m, '❌');
            return m.reply('❌ Provider tidak dikenali atau tidak cocok untuk tipe file ini.');
        }

        session.busy = true;
        await react(conn, m, '⏳');
        try {
            let res = isAuto
                ? await uploadFile(session.buffer, session.fileName)
                : await uploadWith(provider.name, session.buffer, session.fileName);

            if (!res || !res.url) throw new Error('URL tidak ditemukan pada respons provider');

            clearSession(m.sender);
            await react(conn, m, '✅');

            let teks = `乂 *U P L O A D  S U K S E S*\n\n` +
                `◦ *Provider:* ${res.host || provider.name}\n` +
                `◦ *Ukuran:* ${fmtSize(session.buffer.length)}\n` +
                `◦ *Masa simpan:* ${res.expires || '-'}\n` +
                `◦ *Link:* ${res.url}`;

            await conn.sendMessage(m.chat, { text: teks }, { quoted: m });
        } catch (e) {
            session.busy = false;
            await react(conn, m, '❌');
            m.reply(
                `🚩 Gagal mengunggah ke *${provider.name}*!\n` +
                `_Alasan: ${e.message || 'Server sedang bermasalah'}_\n\n` +
                `Silakan pilih provider lain dari daftar sebelumnya, atau kirim ulang medianya.`
            );
        }
        return;
    }

    // ==========================================
    // TAMPILAN MENU PILIH PROVIDER (NATIVE FLOW)
    // ==========================================
    if (/^(upload|tourl)$/i.test(cmd)) {
        let q = m.quoted ? m.quoted : m;
        let mediaMsg = (q.msg || q);
        let mime = mediaMsg.mimetype || '';

        if (!mime) {
            return m.reply(`❌ Kirim atau balas media (gambar/video/dokumen) dengan perintah *${usedPrefix + command}*`);
        }

        await react(conn, m, '⏳');

        let media;
        try {
            media = await q.download();
        } catch (e) {
            await react(conn, m, '❌');
            return m.reply('❌ Gagal mengunduh media.');
        }

        if (!media || !media.length) {
            await react(conn, m, '❌');
            return m.reply('❌ Media tidak valid atau kosong.');
        }

        // Nama file lengkap dengan ekstensi (dipakai uploadFile buat deteksi gambar / non-gambar)
        let rawName = mediaMsg.fileName || '';
        let fileName = /\.[a-z0-9]+$/i.test(rawName)
            ? rawName
            : `${rawName || 'file'}.${await getFileExt(media)}`;

        setSession(m.sender, { buffer: media, mimetype: mime, fileName });

        // Daftar provider yang cocok untuk file ini (khusus-gambar otomatis disembunyikan untuk video/dokumen)
        let list = listUploaders(fileName);
        let toRow = (u) => ({
            title: u.name,
            description: u.expires + (u.imageOnly ? ' • khusus gambar' : ''),
            id: `${usedPrefix}prosesupload ${u.name}`
        });

        let sections = [
            {
                title: '⚡ Otomatis',
                rows: [{
                    title: 'Otomatis (coba semua server)',
                    description: 'Fallback berurutan sampai ada yang berhasil',
                    id: `${usedPrefix}prosesupload auto`
                }]
            },
            {
                title: '♾️ Permanen',
                rows: list.filter(u => /^permanen$/i.test(u.expires)).map(toRow)
            },
            {
                title: '⏳ Sementara / Lainnya',
                rows: list.filter(u => !/^permanen$/i.test(u.expires)).map(toRow)
            }
        ].filter(s => s.rows.length);

        let capt = `乂  *U P L O A D E R  M E D I A*\n\n` +
            `◦ *File:* ${fileName}\n` +
            `◦ *Ukuran:* ${fmtSize(media.length)}\n` +
            `◦ *Tipe:* ${mime}\n\n` +
            `_Pilih provider tujuan upload di bawah ini:_`;

        let msg = generateWAMessageFromContent(m.chat, {
            viewOnceMessage: { message: {
                messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
                interactiveMessage: {
                    contextInfo: { mentionedJid: [m.sender] },
                    body: { text: capt },
                    footer: { text: '© HARPS BOT MD' },
                    header: { hasMediaAttachment: false },
                    nativeFlowMessage: {
                        buttons: [{
                            name: 'single_select',
                            buttonParamsJson: JSON.stringify({
                                title: '📤 BUKA LIST UPLOADER',
                                sections
                            })
                        }]
                    }
                }
            }}
        }, { quoted: m });

        await conn.relayMessage(m.chat, msg.message, {
            messageId: msg.key.id,
            additionalNodes: buildInteractiveAdditionalNodes(m.chat, msg.message)
        });

        await react(conn, m, '✅');
        return;
    }
};

handler.help = ['upload', 'tourl'];
handler.tags = ['tools'];
handler.command = /^(upload|tourl|prosesupload)$/i;

module.exports = handler;
