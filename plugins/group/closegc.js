const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const groupSettings = require('../lib/groupSettings')
let moment = require('moment-timezone');

const timeZone = 'Asia/Jakarta';
const VERIFY_EVERY_MS = 10 * 60 * 1000;   // cocokkan status asli grup (metadata) minimal tiap 10 menit
const RETRY_FAIL_MS = 30 * 60 * 1000;     // kalau gagal (bot bukan admin dsb), coba lagi 30 menit kemudian

const validHour = n => Number.isInteger(n) && n >= 0 && n <= 23;

let handler = async (m, { conn, command, args, isOwner, isAdmin, isBotAdmin, usedPrefix }) => {
    if (!m.isGroup) throw 'Perintah ini hanya bisa digunakan di grup!';
    if (!(isAdmin || isOwner)) throw 'Perintah ini hanya bisa digunakan oleh admin grup!';
    if ((args[0] || '').toLowerCase() !== 'closegc') return; // bukan urusan plugin ini (aktif/mati fitur lain)

    let chat = global.db.data.chats[m.chat];
    if (!chat || typeof chat !== 'object') chat = global.db.data.chats[m.chat] = {};
    groupSettings.ensureGroupFields(chat, m.chat);

    if (command.toLowerCase() === 'aktif') {
        // terima "21|5" maupun "21 | 5"
        const raw = args.slice(1).join('');
        if (!raw) throw `Format salah! Gunakan *${usedPrefix + command} closegc jam tutup|jam buka*\nContoh: ${usedPrefix + command} closegc 21|5`;
        const [closeTime, openTime] = raw.split('|').map(v => Number(v));
        if (!validHour(closeTime) || !validHour(openTime)) throw 'Jam tutup dan buka harus berupa angka 0-23!';
        if (closeTime === openTime) throw 'Jam tutup dan jam buka tidak boleh sama!';

        chat.autoGc = { closeTime, openTime };
        delete global.__harpsCloseGcVerified?.[m.chat]; // paksa dicek ulang di tick berikutnya
        groupSettings.syncGroupsJson();

        let warn = '';
        if (!isBotAdmin) warn = '\n\n⚠️ Bot *bukan admin* di grup ini, jadi tidak bisa menutup/membuka grup. Jadikan bot admin dulu.';
        m.reply(`Auto group close/open diaktifkan. Grup akan tutup pukul ${closeTime}:00 dan buka pukul ${openTime}:00 (WIB).\n\n🗄️ Database: *on*${warn}`);
        // langsung terapkan kalau sekarang sudah masuk jam tutup
        checkGroupsStatus(conn).catch(e => engine.report(e, { plugin: 'closegc.js', command: 'autoGc' }));
    } else if (command.toLowerCase() === 'mati') {
        delete chat.autoGc;
        groupSettings.syncGroupsJson();
        m.reply('Auto group close/open dinonaktifkan.\n\n🗄️ Database: *off* (disable)');
    }
};

handler.command = /^(aktif|mati)$/i;
handler.help = ['aktif closegc jam tutup|jam buka', 'mati closegc'];
handler.tags = ['group'];
handler.admin = true;
handler.group = true;

module.exports = handler;

/** Apakah jam sekarang berada di rentang TUTUP? Mendukung lintas tengah malam (mis. 21 -> 5). */
function shouldBeClosed(hour, closeTime, openTime) {
    return closeTime < openTime
        ? (hour >= closeTime && hour < openTime)          // mis. tutup 1, buka 5
        : (hour >= closeTime || hour < openTime);         // mis. tutup 21, buka 5
}

function isBotAdminIn(conn, meta) {
    const norm = j => String(j || '').replace(/:\d+(?=@)/, '').toLowerCase();
    const u = conn.user || {};
    const ids = [u.jid, u.id, u.lid].filter(Boolean).map(norm);
    const me = (meta.participants || []).find(p =>
        [p.id, p.jid, p.phoneNumber, p.lid].filter(Boolean).some(x => ids.includes(norm(x))));
    return !!me && (me.admin === 'admin' || me.admin === 'superadmin');
}

global.__harpsCloseGcVerified = global.__harpsCloseGcVerified || {};
global.__harpsCloseGcFailAt = global.__harpsCloseGcFailAt || {};

const checkGroupsStatus = async (conn) => {
    const currentHour = moment().tz(timeZone).hour();
    const verified = global.__harpsCloseGcVerified;
    const failAt = global.__harpsCloseGcFailAt;
    let changed = false;

    for (const chatId of Object.keys(global.db.data.chats)) {
        const chat = global.db.data.chats[chatId];
        if (!groupSettings.isGroupJid(chatId) || !chat || !chat.autoGc) continue;

        const { closeTime, openTime } = chat.autoGc;
        if (!validHour(closeTime) || !validHour(openTime)) continue;

        const wantClosed = shouldBeClosed(currentHour, closeTime, openTime);
        const wantStatus = wantClosed ? 'closed' : 'opened';

        // Kalau status di database sudah sesuai dan baru saja diverifikasi, lewati (hemat request).
        const recentlyVerified = verified[chatId] && (Date.now() - verified[chatId]) < VERIFY_EVERY_MS;
        if (chat.groupStatus === wantStatus && recentlyVerified) continue;
        if (failAt[chatId] && (Date.now() - failAt[chatId]) < RETRY_FAIL_MS) continue;

        try {
            const meta = await conn.groupMetadata(chatId);
            groupSettings.ensureGroupFields(chat, chatId, meta && meta.subject);
            verified[chatId] = Date.now();

            const actuallyClosed = !!(meta && meta.announce);
            if (actuallyClosed === wantClosed) {
                // Sudah sesuai di WhatsApp -> cukup selaraskan database
                if (chat.groupStatus !== wantStatus) { chat.groupStatus = wantStatus; changed = true; }
                continue;
            }

            if (!isBotAdminIn(conn, meta)) {
                failAt[chatId] = Date.now();
                console.log(`[closegc] Lewati "${chat.name || chatId}": bot bukan admin, tidak bisa ${wantClosed ? 'menutup' : 'membuka'} grup.`);
                continue;
            }

            await conn.groupSettingUpdate(chatId, wantClosed ? 'announcement' : 'not_announcement');
            chat.groupStatus = wantStatus;
            changed = true;
            delete failAt[chatId];

            const text = wantClosed
                ? `( OTOMATIS ) 𝖦𝖱𝖮𝖴𝖯 𝖢𝖫𝖮𝖲𝖤, 𝖣𝖠𝖭 𝖠𝖪𝖠𝖭 𝖣𝖨𝖡𝖴𝖪𝖠 𝖩𝖠𝖬 ${openTime}:00 𝖶𝖨𝖡`
                : `( OTOMATIS ) 𝖦𝖱𝖮𝖴𝖯 𝖮𝖯𝖤𝖭, 𝖣𝖠𝖭 𝖠𝖪𝖠𝖭 𝖣𝖨𝖳𝖴𝖳𝖴𝖯 𝖩𝖠𝖬 ${closeTime}:00 𝖶𝖨𝖡`;
            await conn.sendMessage(chatId, { text });
        } catch (error) {
            failAt[chatId] = Date.now();
            console.error(`[closegc] Gagal ${wantClosed ? 'menutup' : 'membuka'} grup ${chatId}:`, error.message || error);
        }
    }

    if (changed) groupSettings.syncGroupsJson();
};

const interval = 60000;
if (global.__harpsCloseGcTimer) clearInterval(global.__harpsCloseGcTimer)
global.__harpsCloseGcTimer = setInterval(() => {
    const c = global.conn
    if (!c || !global.db || !global.db.data || !global.db.data.chats) return
    checkGroupsStatus(c).catch(e => engine.report(e, { plugin: 'closegc.js', command: 'autoGc' }))
}, interval);
if (global.__harpsCloseGcTimer.unref) global.__harpsCloseGcTimer.unref()
