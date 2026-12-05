const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, args = [], usedPrefix, command, isAdmin, isOwner }) => {
    try {
        if (!m.isGroup) return m.reply("❌ Fitur ini hanya dapat digunakan dalam grup.");
        if (!(isAdmin || isOwner)) return m.reply("❌ Maaf, fitur ini hanya dapat digunakan oleh admin grup.");
        
        let chat = global.db?.data?.chats?.[m.chat];
        if (!chat) {
            if (global.db && global.db.data && global.db.data.chats) {
                global.db.data.chats[m.chat] = {};
                chat = global.db.data.chats[m.chat];
            } else {
                return m.reply("❌ Sistem Database belum termuat sempurna. Coba lagi dalam beberapa detik.");
            }
        }
        
        if (!args[0]) {
            return m.reply(`Silakan gunakan:\n*${usedPrefix + command} on*\n*${usedPrefix + command} off*\n*${usedPrefix + command} <angka>* (contoh: ${usedPrefix + command} 3)`);
        }
        
        let act = args[0].toLowerCase();
        
        if (act === "on") {
            chat.antitagsw = true;
            chat.antitagswLimit = chat.antitagswLimit || 1; 
            return m.reply(`✅ *Anti Tag Status WhatsApp* berhasil diaktifkan.\nKuota tag harian: *${chat.antitagswLimit} kali / hari*. Jika melebihi kuota, pesan otomatis dihapus.`);
        } else if (act === "off") {
            chat.antitagsw = false;
            return m.reply("❌ *Anti Tag Status WhatsApp* dinonaktifkan dalam grup ini.");
        } else if (!isNaN(act)) {
            let limit = parseInt(act);
            if (limit < 1) return m.reply("Batas minimum kuota adalah 1.");
            
            chat.antitagsw = true;
            chat.antitagswLimit = limit;
            return m.reply(`✅ *Anti Tag Status WhatsApp* diaktifkan!\nSetiap member diperbolehkan nge-tag grup di SW sebanyak *${limit} kali / hari*. Jika melebihi batas, pesan otomatis dihapus.`);
        } else {
            return m.reply(`Mohon pilih opsi yang valid: *on / off / angka* (contoh: ${usedPrefix + command} 3)`);
        }
    } catch (e) {
        console.error(e);
        return m.reply(`❌ Terjadi error pada command:\n${e.message}`);
    }
}

handler.before = async (m, { conn, isAdmin, isBotAdmin }) => {
    try {
        if (!m.isGroup) return false;
        
        let chat = global.db?.data?.chats?.[m.chat];
        if (!chat || !chat.antitagsw) return false;
        
        const isTaggingInStatus = (
            m.mtype === 'groupStatusMentionMessage' || 
            (m.quoted && m.quoted.mtype === 'groupStatusMentionMessage') ||
            (m.message && m.message.groupStatusMentionMessage) ||
            (m.message && m.message.protocolMessage && m.message.protocolMessage.type === 25) ||
            (m.messageStubType && (m.messageStubType === 179 || m.messageStubType === 147)) 
        );
        
        if (!isTaggingInStatus) return false; 
        
        let user = global.db?.data?.users?.[m.sender];
        if (!user) {
            if (global.db && global.db.data && global.db.data.users) {
                global.db.data.users[m.sender] = {};
                user = global.db.data.users[m.sender];
            } else {
                return false;
            }
        }
        
        if (typeof isBotAdmin === 'undefined' || typeof isAdmin === 'undefined') {
            let groupMetadata = await conn.groupMetadata(m.chat).catch(() => ({ participants: [] }));
            let participants = groupMetadata.participants || [];
            let botId = conn.user.id.split(':')[0] + '@s.whatsapp.net';
            
            isBotAdmin = participants.some(p => p.id === botId && (p.admin === 'admin' || p.admin === 'superadmin'));
            isAdmin = participants.some(p => p.id === m.sender && (p.admin === 'admin' || p.admin === 'superadmin'));
        }
        
        let today = new Date().toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' });
        if (user.tagswDate !== today) {
            user.tagswCount = 0;
            user.tagswDate = today;
        }
        
        user.tagswCount = (user.tagswCount || 0) + 1;
        let limit = chat.antitagswLimit || 1;
        
        if (user.tagswCount <= limit) return false; 
        
        if (isBotAdmin) {
            await conn.sendMessage(m.chat, { delete: m.key }).catch(() => {});
        }
       
        let warningMessage = isAdmin 
            ? `⚠️ Grup ini terdeteksi ditandai dalam Status WhatsApp.\n\n@${m.sender.split("@")[0]}, kamu sudah mencapai batas maksimal tag grup hari ini (Limit: ${limit}x).\n_Karena kamu Admin, pesanmu hanya dihapus tanpa sanksi lanjutan._`
            : `⚠️ @${m.sender.split("@")[0]}, kamu telah melewati batas tag SW hari ini (*Limit: ${limit}x / Hari*).\n\nPesan otomatis dihapus. Harap patuhi aturan grup agar tidak dikeluarkan.`;
            
        await conn.sendMessage(m.chat, { text: warningMessage, mentions: [m.sender] }).catch(() => {});
        
        return true;
    } catch (e) {
        console.error("Error di handler.before antitagsw:", e);
        return false; 
    }
}

handler.help = ['antitagsw <on/off/angka>'];
handler.tags = ['group'];

handler.command = /^(antitagsw)$/i;

handler.group = true;

module.exports = handler;
