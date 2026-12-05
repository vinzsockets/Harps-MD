const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m) => {
    try {
        if (!global.db || !global.db.data) return m.reply('❌ Database belum siap.');
        global.db.data.lastNpcTick = 0;
        global.db.data.lastNpcHourlyTick = 0;
        return m.reply(`🔄 *SISTEM NPC DI-RESET TOTAL*\nSeluruh timer siklus kegiatan NPC dikembalikan ke titik nol.`);
    } catch (e) {
        console.error('ERROR COMMAND RESETNPC:', e);
        m.reply(`❌ Terjadi error: ${e.message}`);
    }
};

handler.help = ['resetnpc'];
handler.tags = ['owner'];
handler.command = /^(resetnpc)$/i;
handler.owner = true;

handler.noJadibot = true
module.exports = handler;
