const groupSettings = require('../lib/groupSettings')

let handler = async (m, { conn, args, usedPrefix, command, isAdmin, isOwner, isBotAdmin, groupMetadata }) => {
    if (!m.isGroup) return m.reply('❌ Perintah ini khusus untuk di dalam grup!');
    if (!(isAdmin || isOwner)) return m.reply('❌ Hanya Admin grup yang bisa mengatur pengingat sholat!');

    let chat = global.db.data.chats[m.chat];
    if (!chat || typeof chat !== 'object') chat = global.db.data.chats[m.chat] = {};

    // Setiap grup wajib punya id + nama di database / groups.json
    const subject = (groupMetadata && groupMetadata.subject) || '';
    groupSettings.ensureGroupFields(chat, m.chat, subject);

    const arg = (args[0] || '').toLowerCase();

    if (arg === 'on') {
        // Sudah aktif -> jangan ulang, kasih tahu saja
        if (chat.notifsholat === true) {
            groupSettings.syncGroupsJson();
            return m.reply('ℹ️ *Notifikasi Sholat sudah diaktifkan* di grup ini.\n\n🗄️ Database: *on*\nKetik *' + usedPrefix + command + ' off* untuk mematikan.');
        }
        chat.notifsholat = true;
        groupSettings.syncGroupsJson();

        // Grup tertutup (hanya admin yang boleh kirim) + bot bukan admin = pesan tidak akan terkirim
        const tertutup = !!(groupMetadata && groupMetadata.announce);
        let warn = '';
        if (tertutup && !isBotAdmin) {
            warn = '\n\n⚠️ Grup ini sedang *tertutup* dan bot *bukan admin*, jadi pengingat tidak bisa terkirim. Jadikan bot *admin* dulu.';
        }
        return m.reply(
            '✅ *Notifikasi Sholat berhasil DIAKTIFKAN* di grup ini.\n' +
            'Bot akan mengirim pengingat otomatis tepat saat waktu sholat tiba (Subuh, Dzuhur, Ashar, Maghrib, Isya).\n\n' +
            '🗄️ Database: *on*' + warn
        );
    }

    if (arg === 'off') {
        // Sudah mati -> jangan ulang, kasih tahu saja
        if (!chat.notifsholat) {
            chat.notifsholat = false;
            groupSettings.syncGroupsJson();
            return m.reply('ℹ️ *Notifikasi Sholat sudah dimatikan* di grup ini.\n\n🗄️ Database: *off* (disable)\nKetik *' + usedPrefix + command + ' on* untuk menyalakan.');
        }
        chat.notifsholat = false;
        groupSettings.syncGroupsJson();
        return m.reply(
            '❌ *Notifikasi Sholat berhasil DIMATIKAN* di grup ini.\n\n' +
            '🗄️ Database: *off* (disable)'
        );
    }

    // Tanpa argumen: status grup + jadwal hari ini (dari penjadwal otomatis di remindersholat.js)
    const on = !!chat.notifsholat;
    const st = global.__harpsSholat && typeof global.__harpsSholat.status === 'function' ? global.__harpsSholat.status() : null;
    const hariIni = st && st.schedule
        ? `\n\n🕌 *Jadwal hari ini* (${st.kota.toUpperCase()})\n` +
          st.schedule.times.map(t => `• ${t.name}: *${t.time}* WIB`).join('\n') +
          `\n_Sumber: ${st.schedule.source}_`
        : '\n\n🕌 Jadwal hari ini belum berhasil diambil — bot mencoba lagi otomatis.';
    return m.reply(
        `⚙️ *PENGATURAN JADWAL SHOLAT*\n\n` +
        `Gunakan format:\n*${usedPrefix + command} on* (Untuk Menyalakan)\n*${usedPrefix + command} off* (Untuk Mematikan)\n\n` +
        `Status saat ini: *${on ? '🟢 AKTIF' : '🔴 MATI'}*\n` +
        `🗄️ Database: *${on ? 'on' : 'off'}*` +
        hariIni +
        `\n\n_Pengingat dikirim otomatis tepat saat waktu sholat masuk, tanpa perlu ada yang chat._`
    );
};

handler.help = ['notifsholat <on/off>'];
handler.tags = ['group'];
handler.command = /^(notifsholat|jadwalsholat)$/i;

handler.admin = true;
handler.group = true;

module.exports = handler;
