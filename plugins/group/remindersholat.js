const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const axios = require('axios');
const moment = require('moment-timezone');
const groupSettings = require('../lib/groupSettings');

let prepareWAMessageMedia;
try {
    prepareWAMessageMedia = require("@vinzsocket/baileys").prepareWAMessageMedia;
} catch {
    try {
        prepareWAMessageMedia = require("vinzsocket/baileys").prepareWAMessageMedia;
    } catch {
        try {
            prepareWAMessageMedia = require("dekzymarket-cyber").prepareWAMessageMedia;
        } catch {
            try {
                prepareWAMessageMedia = require("@whiskeysockets/baileys").prepareWAMessageMedia;
            } catch {}
        }
    }
}

const timeZone = 'Asia/Jakarta';

const PRAYER_IMAGES = {
    'Subuh': 'https://raw.githubusercontent.com/VinzSocket/data/refs/heads/main/e71d482a0093ee90d7380a587264c7a2.jpg',
    'Dzuhur': 'https://raw.githubusercontent.com/VinzSocket/data/refs/heads/main/e4251499d9bfd711df86a055c677b367.jpg',
    'Ashar': 'https://raw.githubusercontent.com/VinzSocket/data/refs/heads/main/de29f6ae38dad8fa7345a4d8c7d9623d.jpg',
    'Maghrib': 'https://raw.githubusercontent.com/VinzSocket/data/refs/heads/main/aecea92ef33a7f69433d14e043cdc9df.jpg',
    'Isya': 'https://raw.githubusercontent.com/VinzSocket/data/refs/heads/main/ebfa39491a77fcb52b4ecce2c49361a6.jpg'
};

global.__harpsSholat = global.__harpsSholat || {};
const state = global.__harpsSholat;

// Bersihkan interval & timeout yang mungkin masih berjalan dari versi sebelumnya
if (state.interval) clearInterval(state.interval);
if (Array.isArray(state.timers)) {
    for (const t of state.timers) clearTimeout(t);
}
state.timers = [];
state.schedule = state.schedule || null;

/** Mengambil jadwal sholat hari ini dan memasang setTimout pengingat */
async function fetchAndSchedulePrayers() {
    try {
        const idKota = global.id_kota || 'd1f491a404d6854880943e5c3cd9ca25';
        
        const urlJadwal = `https://api.myquran.com/v3/sholat/jadwal/${idKota}/today`;
        const response = await axios.get(urlJadwal, { timeout: 15000 });

        if (!response.data.status || !response.data.data || !response.data.data.jadwal) {
            throw new Error('Data jadwal sholat Kemenag V3 tidak tersedia untuk hari ini.');
        }

        const dataApi = response.data.data;
        const jadwalHariIni = Object.values(dataApi.jadwal)[0];
        const namaLokasi = dataApi.kabko || 'Daerah Setempat';

        const times = [
            { name: 'Subuh', time: jadwalHariIni.subuh },
            { name: 'Dzuhur', time: jadwalHariIni.dzuhur },
            { name: 'Ashar', time: jadwalHariIni.ashar },
            { name: 'Maghrib', time: jadwalHariIni.maghrib },
            { name: 'Isya', time: jadwalHariIni.isya }
        ];

        state.schedule = { date: moment().tz(timeZone).format('DD-MM-YYYY'), times, lokasi: namaLokasi };
        console.log(`[Sholat] Fetch Jadwal ${state.schedule.date} (${namaLokasi}): ` + times.map(t => `${t.name} ${t.time}`).join(', '));

        setPrayerTimers(times, namaLokasi);
    } catch (error) {
        console.log(`[Sholat] Gagal menyusun jadwal sholat: ${error.message}`);
        engine.report(error, { plugin: 'remindersholat.js', command: 'fetch-schedule' });
    }
}

/** Mengkalkulasi selisih waktu dan memasang timer */
function setPrayerTimers(times, lokasi) {
    // 1. Bersihkan semua timer yang sudah ada agar tidak dobel jika di-fetch ulang
    if (Array.isArray(state.timers)) {
        for (const t of state.timers) clearTimeout(t);
    }
    state.timers = [];

    const now = moment().tz(timeZone);

    for (let prayer of times) {
        // Buat objek moment untuk waktu sholat hari ini
        const prayerTime = moment.tz(`${now.format('YYYY-MM-DD')} ${prayer.time}`, 'YYYY-MM-DD HH:mm', timeZone);
        
        // Kalkulasi selisih waktu (dalam milidetik)
        const timeDifference = prayerTime.valueOf() - now.valueOf();

        // Jika waktu sholat belum lewat (selisih > 0), pasang setTimeout
        if (timeDifference > 0) {
            const timerId = setTimeout(() => {
                sendPrayerReminderToGroups(prayer.name, prayer.time, lokasi).catch(e =>
                    engine.report(e, { plugin: 'remindersholat.js', command: 'kirim-sholat' })
                );
            }, timeDifference);
            
            state.timers.push(timerId); // Simpan ID timer untuk bisa dibersihkan nanti
            console.log(`[Sholat] Timer disetel untuk ${prayer.name} (${prayer.time}) dalam ${Math.round(timeDifference / 60000)} menit.`);
        }
    }
}

const baseJid = j => String(j || '').replace(/:\d+(?=@)/, '').toLowerCase();

function isBotAdminIn(conn, meta) {
    const u = conn.user || {};
    const ids = [u.jid, u.id, u.lid, conn.decodeJid && u.id ? conn.decodeJid(u.id) : null]
        .filter(Boolean).map(baseJid);
    const me = (meta.participants || []).find(p =>
        [p.id, p.jid, p.phoneNumber, p.lid].filter(Boolean).some(x => ids.includes(baseJid(x))));
    return !!me && (me.admin === 'admin' || me.admin === 'superadmin');
}

/** Mengeksekusi pengiriman pesan ke semua grup */
async function sendPrayerReminderToGroups(prayerName, prayerTime, lokasiKota) {
    const conn = global.conn;
    if (!conn || !global.db || !global.db.data) return;

    const imageUrl = PRAYER_IMAGES[prayerName] || PRAYER_IMAGES['Isya'];
    let thumbBuf = null;
    try {
        const res = await axios.get(imageUrl, { responseType: 'arraybuffer', timeout: 15000 });
        thumbBuf = Buffer.from(res.data);
    } catch (err) {
        console.log(`[Sholat] Gagal download gambar untuk ${prayerName}:`, err.message);
    }

    const bodyText = `⏰ *PENGINGAT SHOLAT*\n\n🚨 Waktu Sholat *${prayerName}* telah tiba!\nJam: *${prayerTime}* WIB\nLokasi: *${lokasiKota}* dan sekitarnya\n\n_(Berdasarkan jadwal resmi Bimas Islam Kemenag RI)_\n\nSelamat menunaikan ibadah sholat.`;

    const nativeFlow = {
        messageParamsJson: JSON.stringify({
            limited_time_offer: {
                text: `🕌 Waktu Sholat ${prayerName}`,
                url: "https://chat.whatsapp.com",
                copy_code: `Jam ${prayerTime} WIB`,
                expiration_time: Date.now() + (20 * 60 * 1000),
            }
        }),
        buttons: [
            {
                name: "cta_url",
                buttonParamsJson: JSON.stringify({
                    display_text: "Lihat Jadwal Lengkap",
                    url: "https://bimasislam.kemenag.go.id/jadwalshalat",
                    merchant_url: "https://bimasislam.kemenag.go.id/jadwalshalat"
                })
            }
        ]
    };

    const contextInfo = {
        isForwarded: true,
        forwardingScore: 99,
        participant: "0@s.whatsapp.net",
        quotedMessage: { conversation: `Pengingat Sholat - ${lokasiKota}` },
    };

    let imageMessageObj = null;
    let uploadMethod = conn.waUploadToServer || conn.upload;

    if (thumbBuf && prepareWAMessageMedia && uploadMethod) {
        try {
            const media = await prepareWAMessageMedia({ image: thumbBuf }, { upload: uploadMethod });
            imageMessageObj = media.imageMessage;
        } catch (e) {
            console.log("[Sholat] Prepare media gagal:", e.message);
        }
    }

    const targets = Object.keys(global.db.data.chats).filter(id => {
        const c = global.db.data.chats[id];
        return groupSettings.isGroupJid(id) && c && c.notifsholat === true;
    });

    for (const chatId of targets) {
        const chat = global.db.data.chats[chatId];
        let meta = null;
        try {
            meta = await conn.groupMetadata(chatId);
        } catch (e) {
            continue;
        }
        
        groupSettings.ensureGroupFields(chat, chatId, meta && meta.subject);

        const tertutup = !!(meta && meta.announce);
        const botAdmin = meta ? isBotAdminIn(conn, meta) : false;
        if (tertutup && !botAdmin) continue;

        let sent = false;

        if (imageMessageObj) {
            try {
                await conn.relayMessage(chatId, {
                    viewOnceMessage: {
                        message: {
                            messageContextInfo: {},
                            interactiveMessage: {
                                header: { hasMediaAttachment: true, imageMessage: imageMessageObj },
                                body: { text: bodyText },
                                footer: { text: "" },
                                contextInfo,
                                nativeFlowMessage: nativeFlow,
                            },
                        },
                    },
                }, {});
                sent = true;
            } catch (e) {}
        }

        if (!sent) {
            try {
                if (thumbBuf) {
                    await conn.sendMessage(chatId, { image: thumbBuf, caption: bodyText });
                } else {
                    await conn.sendMessage(chatId, { text: bodyText });
                }
            } catch (e) {}
        }
        
        // Jeda 1.5 detik per grup untuk menghindari blokir spam WA
        await new Promise(r => setTimeout(r, 1500));
    }
    groupSettings.syncGroupsJson();
}

function startDailyPrayerReminder() {
    // 1. Ambil dan pasang timer langsung saat bot dijalankan
    fetchAndSchedulePrayers();

    // 2. Refresh setiap 6 jam untuk memastikan jadwal harian terganti (Mirip dengan kodemu)
    state.interval = setInterval(() => {
        fetchAndSchedulePrayers();
    }, 6 * 60 * 60 * 1000); 
}

startDailyPrayerReminder();
