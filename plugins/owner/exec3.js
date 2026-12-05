const cp = require('child_process');
const { promisify } = require('util');
const exec = promisify(cp.exec);

let handler = async (m, { conn, text, command, usedPrefix }) => {
    if (!text) return m.reply(`Masukkan command terminal yang ingin dieksekusi!\n\nContoh:\n*${usedPrefix + command} ls -la* (untuk melihat isi folder)`);

    // Memberikan reaction proses
    await conn.sendMessage(m.chat, { react: { text: '⚙️', key: m.key } });

    try {
        // Mengeksekusi command ke sistem panel
        let { stdout, stderr } = await exec(text);
        
        // Jika ada output standar (berhasil)
        if (stdout) {
            m.reply(`${stdout}`);
        }
        
        // Jika ada pesan error dari sistem (stderr)
        if (stderr) {
            m.reply(`*⚠️ SYSTEM ERROR:*\n\n${stderr}`);
        }

        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });
    } catch (e) {
        // Jika gagal total (misal command tidak ditemukan)
        m.reply(`*❌ FATAL ERROR:*\n\n${e.message}`);
        await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
    }
};

handler.help = ['cmd <perintah>'];
handler.tags = ['owner'];
handler.command = ['cmd', 'exec', 'sh'];

// ⚠️ SANGAT PENTING: Wajib dibatasi hanya untuk Owner bot ⚠️
// Jangan pernah jadikan `false` atau pengguna biasa bisa meretas panel/servermu!
handler.owner = true; 
// handler.rowner = true; // Ganti jadi ini jika framework botmu menggunakan rowner untuk owner asli

module.exports = handler;
