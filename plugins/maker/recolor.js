const Jimp = require('jimp');
const { 
    generateWAMessageFromContent, 
    prepareWAMessageMedia, 
    buildInteractiveAdditionalNodes,
    downloadContentFromMessage 
} = require('@vinzsocket/baileys'); 
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const os = require('os');

// PERUBAHAN: Memanggil package ffmpeg-static
const ffmpegPath = require('ffmpeg-static'); 

const getRandom = (ext) => `${Math.floor(Math.random() * 10000)}${ext}`;

const execPromise = (cmd) => new Promise((resolve, reject) => {
    exec(cmd, (err, stdout, stderr) => err ? reject(err) : resolve(stdout));
});

let handler = async (m, { conn, usedPrefix, command, args }) => {
    let q = m.quoted ? m.quoted : m;
    
    // 1. Ekstrak Media
    let qm = m.msg?.contextInfo?.quotedMessage || m.quoted?.message || m.quoted || {};
    
    let mediaObj = 
        qm?.videoMessage || qm?.imageMessage || 
        qm?.viewOnceMessage?.message?.videoMessage || qm?.viewOnceMessage?.message?.imageMessage || 
        qm?.viewOnceMessage?.message?.interactiveMessage?.header?.videoMessage || 
        qm?.viewOnceMessage?.message?.interactiveMessage?.header?.imageMessage || 
        qm?.viewOnceMessageV2?.message?.videoMessage || qm?.viewOnceMessageV2?.message?.imageMessage || 
        qm?.viewOnceMessageV2?.message?.interactiveMessage?.header?.videoMessage || 
        qm?.viewOnceMessageV2?.message?.interactiveMessage?.header?.imageMessage || 
        qm?.interactiveMessage?.header?.videoMessage || qm?.interactiveMessage?.header?.imageMessage || 
        m.msg?.videoMessage || m.msg?.imageMessage || 
        m.msg || m;

    let mime = mediaObj?.mimetype || '';
    let isVideo = mime.startsWith('video/');
    let isImage = mime.startsWith('image/');

    if (!isImage && !isVideo) {
        return m.reply(`Kirim/balas gambar atau video (Max 30s) dengan caption/teks *${usedPrefix + command}*`);
    }

    if (isVideo && mediaObj.seconds > 30) {
        return m.reply('❌ Durasi video kepanjangan! Maksimal 30 detik.');
    }

    const getMediaBuffer = async () => {
        try {
            if (q && typeof q.download === 'function') {
                let buff = await q.download();
                if (buff) return buff;
            }
        } catch (err) { }

        let mediaType = isVideo ? 'video' : 'image';
        const stream = await downloadContentFromMessage(mediaObj, mediaType);
        let buffer = Buffer.from([]);
        for await (const chunk of stream) {
            buffer = Buffer.concat([buffer, chunk]);
        }
        return buffer;
    };

    // 2. Tombol Pilihan Opsi
    if (!args[0]) {
        let mediaBuffer = await getMediaBuffer();
        let media = await prepareWAMessageMedia(
            isVideo ? { video: mediaBuffer } : { image: mediaBuffer }, 
            { upload: conn.waUploadToServer }
        );
        
        let filterRows = [
            { title: "1. Grayscale", description: "Hitam putih klasik", id: `${usedPrefix + command} greyscale` },
            { title: "2. Sepia", description: "Efek foto jadul kuning", id: `${usedPrefix + command} sepia` },
            { title: "3. Invert", description: "Warna negatif/terbalik", id: `${usedPrefix + command} invert` },
            { title: "4. Blur", description: "Efek buram/sensor", id: `${usedPrefix + command} blur` },
            { title: "5. Posterize", description: "Efek poster kartun 8-bit", id: `${usedPrefix + command} posterize` },
            { title: "6. Vintage", description: "Efek retro / iPhone lawas", id: `${usedPrefix + command} vintage` },
            { title: "7. Brightness", description: "Terangkan gambar/video", id: `${usedPrefix + command} brightness` },
            { title: "8. Darken", description: "Gelapkan gambar/video", id: `${usedPrefix + command} darken` },
            { title: "9. Contrast", description: "Kontras tinggi (Tajam)", id: `${usedPrefix + command} contrast` },
            { title: "10. Saturate", description: "Warna lebih ngejreng/hidup", id: `${usedPrefix + command} saturate` },
            { title: "11. Desaturate", description: "Warna pudar (hampir hitam putih)", id: `${usedPrefix + command} desaturate` },
            { title: "12. Warm", description: "Nuansa hangat (Kemerahan/Kuning)", id: `${usedPrefix + command} warm` },
            { title: "13. Cool", description: "Nuansa dingin (Kebiruan)", id: `${usedPrefix + command} cool` },
            { title: "14. Pixelate", description: "Efek kotak-kotak piksel", id: `${usedPrefix + command} pixelate` },
            { title: "15. Red Tint", description: "Filter dominan Merah", id: `${usedPrefix + command} red` },
            { title: "16. Green Tint", description: "Filter dominan Hijau", id: `${usedPrefix + command} green` },
            { title: "17. Blue Tint", description: "Filter dominan Biru", id: `${usedPrefix + command} blue` },
            { title: "18. Flip Horizontal", description: "Cermin Kiri-Kanan (Mirror)", id: `${usedPrefix + command} fliph` },
            { title: "19. Flip Vertical", description: "Putar Atas-Bawah", id: `${usedPrefix + command} flipv` },
            { title: "20. Normalize", description: "Otomatis meratakan warna gelap-terang", id: `${usedPrefix + command} normalize` }
        ];

        let msgInteractive = generateWAMessageFromContent(m.chat, {
            viewOnceMessage: {
                message: {
                    messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
                    interactiveMessage: {
                        contextInfo: { mentionedJid: [m.sender] },
                        body: { text: "🎨 *PILIH 20 FILTER MEDIA*\nSilakan klik tombol di bawah untuk memodifikasi Gambar/Video." },
                        footer: { text: "Harps MD - HD Filter" },
                        header: {
                            hasMediaAttachment: true,
                            ...(isVideo ? { videoMessage: media.videoMessage } : { imageMessage: media.imageMessage })
                        },
                        nativeFlowMessage: {
                            buttons: [{
                                name: "single_select",
                                buttonParamsJson: JSON.stringify({
                                    title: "Pilih Filter 🎨",
                                    sections: [{
                                        title: "Daftar 20 Filter",
                                        rows: filterRows
                                    }]
                                })
                            }]
                        }
                    }
                }
            }
        }, { quoted: m });

        await conn.relayMessage(m.chat, msgInteractive.message, {
            messageId: msgInteractive.key.id,
            additionalNodes: buildInteractiveAdditionalNodes(m.chat, msgInteractive.message)
        });
        return;
    }

    // 3. Proses Eksekusi Gambar/Video
    let filter = args[0].toLowerCase();
    await conn.sendMessage(m.chat, { react: { text: '🔄', key: m.key } });

    let finalBuffer;

    try {
        let mediaBuffer = await getMediaBuffer();

        if (isImage) {
            let img = await Jimp.read(mediaBuffer);
            switch (filter) {
                case 'greyscale': img.greyscale(); break;
                case 'sepia': img.sepia(); break;
                case 'invert': img.invert(); break;
                case 'blur': img.blur(5); break;
                case 'posterize': img.posterize(5); break;
                case 'vintage': 
                    img.color([{ apply: 'red', params: [10] }, { apply: 'green', params: [5] }, { apply: 'desaturate', params: [15] }]).contrast(0.1); 
                    break;
                case 'brightness': img.brightness(0.2); break;
                case 'darken': img.brightness(-0.2); break;
                case 'contrast': img.contrast(0.3); break;
                case 'saturate': img.color([{ apply: 'saturate', params: [30] }]); break;
                case 'desaturate': img.color([{ apply: 'desaturate', params: [40] }]); break;
                case 'warm': img.color([{ apply: 'mix', params: ['#FFC107', 20] }]); break;
                case 'cool': img.color([{ apply: 'mix', params: ['#03A9F4', 20] }]); break;
                case 'pixelate': img.pixelate(10); break;
                case 'red': img.color([{ apply: 'red', params: [50] }]); break;
                case 'green': img.color([{ apply: 'green', params: [50] }]); break;
                case 'blue': img.color([{ apply: 'blue', params: [50] }]); break;
                case 'fliph': img.flip(true, false); break;
                case 'flipv': img.flip(false, true); break;
                case 'normalize': img.normalize(); break;
                default:
                    await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
                    return m.reply(`Filter *${filter}* tidak tersedia!`);
            }
            
            finalBuffer = await img.quality(100).getBufferAsync(Jimp.MIME_JPEG);
            
        } else if (isVideo) {
            let tmpIn = path.join(os.tmpdir(), getRandom('.mp4'));
            let tmpOut = path.join(os.tmpdir(), getRandom('.mp4'));
            
            fs.writeFileSync(tmpIn, mediaBuffer);
            
            let vf = ''; 
            switch (filter) {
                case 'greyscale': vf = 'hue=s=0'; break;
                case 'sepia': vf = 'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131'; break;
                case 'invert': vf = 'negate'; break;
                case 'blur': vf = 'boxblur=5:1'; break;
                case 'posterize': vf = 'posterize=5'; break;
                case 'vintage': vf = 'curves=vintage'; break;
                case 'brightness': vf = 'eq=brightness=0.2'; break;
                case 'darken': vf = 'eq=brightness=-0.2'; break;
                case 'contrast': vf = 'eq=contrast=1.5'; break;
                case 'saturate': vf = 'eq=saturation=2.0'; break;
                case 'desaturate': vf = 'eq=saturation=0.3'; break;
                case 'warm': vf = 'colorbalance=rs=.3:bs=-.3'; break;
                case 'cool': vf = 'colorbalance=rs=-.3:bs=.3'; break;
                case 'pixelate': vf = 'scale=iw/10:ih/10,scale=10*iw:10*ih:flags=neighbor'; break;
                case 'red': vf = 'colorchannelmixer=1:0:0:0:0:0:0:0:0:0:0:0'; break; // Fixed red matrix
                case 'green': vf = 'colorchannelmixer=0:0:0:0:0:1:0:0:0:0:0:0'; break;
                case 'blue': vf = 'colorchannelmixer=0:0:0:0:0:0:0:0:0:0:1:0'; break;
                case 'fliph': vf = 'hflip'; break;
                case 'flipv': vf = 'vflip'; break;
                case 'normalize': vf = 'normalize'; break;
                default:
                    fs.unlinkSync(tmpIn);
                    await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
                    return m.reply(`Filter *${filter}* tidak tersedia!`);
            }

            // PERUBAHAN: Memakai variabel ffmpegPath dengan tanda kutip ganda untuk mencegah error spasi di directory path
            await execPromise(`"${ffmpegPath}" -i "${tmpIn}" -vf "${vf}" -c:v libx264 -preset ultrafast -crf 18 -c:a copy "${tmpOut}"`);
            
            finalBuffer = fs.readFileSync(tmpOut);
            
            fs.unlinkSync(tmpIn);
            fs.unlinkSync(tmpOut);
        }

        // 4. KIRIM SEBAGAI GAMBAR/VIDEO NORMAL
        let captionText = `✅ *Berhasil menerapkan filter:* ${filter}`;

        if (isVideo) {
            await conn.sendMessage(m.chat, { video: finalBuffer, caption: captionText }, { quoted: m });
        } else {
            await conn.sendMessage(m.chat, { image: finalBuffer, caption: captionText }, { quoted: m });
        }
        
        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });

    } catch (e) {
        console.error(e);
        await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
        m.reply(`Terjadi kesalahan sistem saat mewarnai media.\n\n*Log:* ${e.message}`);
    }
};

handler.help = ['recolor'];
handler.tags = ['image', 'video'];
handler.command = /^(recolor|filter)$/i;
handler.limit = true;

module.exports = handler;
