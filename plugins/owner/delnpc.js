const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m) => {
    try {
        if (!global.db || !global.db.data || !global.db.data.users) return m.reply('❌ Database user belum siap.');
        let total = 0;
        for (let uid in global.db.data.users) {
            let u = global.db.data.users[uid];
            if (u && (u.isNPC || uid.startsWith('npc_'))) {
                delete global.db.data.users[uid];
                total++;
            }
        }
        return m.reply(`✅ *TERHAPUS ${total.toLocaleString('id-ID')} NPC* dari database utama.`);
    } catch (e) {
        console.error('ERROR COMMAND DELNPC:', e);
        m.reply(`❌ Terjadi error: ${e.message}`);
    }
};

handler.help = ['delnpc'];
handler.tags = ['owner'];
handler.command = /^(delnpc)$/i;
handler.owner = true;

handler.noJadibot = true
module.exports = handler;
