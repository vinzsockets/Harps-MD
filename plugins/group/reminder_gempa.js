const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const axios = require('axios');

const CEK_MS = 60 * 60 * 1000;

function waktuGempa(res) {
    if (!res) return undefined;
    return res.waktu || res.datetime || [res.tanggal, res.jam].filter(Boolean).join(' ') || undefined;
}

async function getGempaInfo() {
    try {
        if (!global.db || !global.db.data) return;
        const neoxrKey = engine.validateApiKey(global.neoxrKey, 'NEOXR APIKEY');
        const url = `https://api.neoxr.eu/api/gempa?apikey=${neoxrKey}`;
        const response = await axios.get(url, { timeout: 20000 });
        const body = engine.ensure(response.data, { url: 'https://api.neoxr.eu/api/gempa', status: response.status }) || {};
        const raw = body.data || (body.result && body.result.result) || body.result;
        const res = Array.isArray(raw) ? raw[0] : raw;
        const pick = (...keys) => { for (const k of keys) if (res && res[k] != null && res[k] !== '') return res[k]; };

        if (!res) {
            console.log('Data gempa tidak tersedia');
            return;
        }

        const waktu = waktuGempa(res);
        if (global.db.data.lastGempaWaktu && global.db.data.lastGempaWaktu === waktu) {
            console.log('Data gempa belum berubah, tidak ada pengingat.');
            return;
        }
        global.db.data.lastGempaWaktu = waktu;

        const gempaInfo = {
            waktu,
            lintang: pick('Lintang', 'lintang'),
            bujur: pick('Bujur', 'bujur'),
            magnitude: pick('Magnitudo', 'magnitude', 'magnitudo'),
            kedalaman: pick('Kedalaman', 'kedalaman'),
            wilayah: pick('Wilayah', 'wilayah'),
            potensi: pick('Potensi', 'potensi') || '-',
            gambar: pick('image', 'map', 'shakemap', 'peta') || '-'
        };

        console.log(`Gempa baru: ${gempaInfo.waktu} | M${gempaInfo.magnitude} | ${gempaInfo.wilayah}`);

        await sendGempaReminderToGroups(gempaInfo);
    } catch (error) {
        engine.report(error, { plugin: 'reminder_gempa.js', command: 'cek-gempa' });
    }
}

async function sendGempaReminderToGroups(gempaInfo) {
    const conn = global.conn;
    if (!conn) return;
    for (const chatId of Object.keys(global.db.data.chats)) {
        const chat = global.db.data.chats[chatId];
        if (!chat || !chat.notifgempa) continue;
        const reminderMessage = `🚨 *PENGINGAT GEMPA BUMI* 🚨\n\n🕒 Waktu: ${gempaInfo.waktu}\n🌍 Wilayah: ${gempaInfo.wilayah}\n💥 Magnitudo: ${gempaInfo.magnitude}\n🌐 Lintang: ${gempaInfo.lintang}\n🌐 Bujur: ${gempaInfo.bujur}\n🔍 Kedalaman: ${gempaInfo.kedalaman}\n🌊 Potensi: ${gempaInfo.potensi}\n📷 Gambar Peta: ${gempaInfo.gambar}\n\nJaga keselamatan kalian!`;
        try {
            await conn.sendMessage(chatId, { text: reminderMessage });
        } catch (e) {
            engine.report(e, { plugin: 'reminder_gempa.js', command: 'kirim-gempa', chat: chatId, isGroup: true });
        }
        await new Promise(r => setTimeout(r, 1000));
    }
}

function startGempaReminder() {
    if (global.__harpsGempaTimer) clearInterval(global.__harpsGempaTimer);
    global.__harpsGempaTimer = setInterval(() => {
        console.log('Mengecek data gempa terbaru...');
        getGempaInfo();
    }, CEK_MS);
    if (global.__harpsGempaTimer.unref) global.__harpsGempaTimer.unref();
}

startGempaReminder();
