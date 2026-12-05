const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const axios = require('axios');

let handler = async (m, { conn }) => {
    const domain = "https://private.gervhosting.my.id";
    const serverId = "d182a645";
    
    const apiKey = global.panelKey;

    if (!apiKey) {
        return m.reply("❌ **Gagal:** Variabel `global.panelKey` belum diisi di file config.js Anda.\n\nSilakan buat API Key di menu *Account > API Credentials* pada panel, lalu masukkan ke config.js.");
    }

    await m.reply("🔄 Mengirim sinyal *RESTART* ke server utama panel...");

    try {
        const url = `${domain}/api/client/servers/${serverId}/power`;
        
        await axios.post(url, {
            signal: 'restart'
        }, {
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            }
        });

        m.reply("✅ Perintah eksekusi *RESTART* panel berhasil dikirim!\n\nBot dan server akan mati dalam beberapa detik, lalu menyala kembali secara otomatis.");
        
    } catch (error) {
        console.error(error);
        let errMsg = error.response?.data?.errors?.[0]?.detail || error.message;
        m.reply(`❌ **Gagal merestart panel!**\n\n*Detail Error:* ${errMsg}\n\n_Pastikan global.panelKey Anda di config.js sudah menggunakan Client API Key (berawalan ptlc_)._`);
    }
};

handler.help = ['restartpanel', 'rsp'];
handler.tags = ['owner'];
handler.command = /^(restartpanel|rsp|restartserver)$/i;
handler.rowner = true;

handler.noJadibot = true
module.exports = handler;
