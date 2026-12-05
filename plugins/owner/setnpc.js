const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const firstNames = [
    "Firefly", "Raka", "Alif", "Arya", "Arga", "Furina", "Aksa", "Adit", "Akbar", "Axel", 
    "Bima", "Bagas", "Bara", "Banu", "Daffa", "Damar", "Dika", "Dimas", "Danu", "Dilan", 
    "Evan", "Elvan", "Ega", "Fajar", "Fikri", "Faris", "Farhan", "Galang", "Gibran", "Hafiz", 
    "Haikal", "Ilham", "Irfan", "Iqbal", "Jovan", "Jordan", "Karel", "Kevin", "Hutao", "Kai", 
    "Luthfi", "Leon", "Malik", "Naufal", "Nanda", "Niko", "Omar", "Pandu", "Pras", "Rafi", 
    "Rafa", "Rayhan", "Reyhan", "Reza", "Rangga", "Rizky", "Rio", "Saka", "Sena", "Satya", 
    "Syahrul", "Tegar", "Shiroko", "Vino", "Vian", "Yoga", "Yusuf", "Zidan", "Zaky", "Zayyan", 
    "Abi", "Abin", "Adnan", "Arel", "Bayu", "Candra", "Darel", "Dery", "Farel", "Ghani", 
    "Hilmi", "Jefri", "Kavin", "Lazu", "Miko", "Nara", "Ojan", "Pasha", "Qivan", "Rasyid", 
    "Sandi", "Taufik", "Ubay", "Varel", "Wira", "Yafi", "Zafran", "Arvin", "Alvan", "Rifan",
    "Aether","Lumine","Paimon","Amber","Kaeya","Lisa","Jean","Diluc","Venti","Razor","Bennett",
    "Noelle","Fischl","Sucrose","Mona","Barbara","Klee","Diona","Albedo","Rosaria","Eula","Mika",
    "Tartaglia","Zhongli","Xiao","Ganyu","Keqing","Ningguang","Beidou","Xiangling","Xingqiu",
    "Chongyun","Xinyan","Yanfei","Shenhe","YunJin","Yelan","Yaoyao","Baizhu","Gaming","Xianyun",
    "RaidenShogun","YaeMiko","KamisatoAyato","KamisatoAyaka","Yoimiya","Kokomi","Kazuha","Thoma",
    "Sayu","Gorou","Itto","Sara","Shinobu","Heizou","Kirara","Chiori","Wanderer","Nahida",
    "Alhaitham","Cyno","Tighnari","Nilou","Dehya","Candace","Layla","Faruzan","Kaveh","Sethos",
    "Neuvillette","Wriothesley","Navia","Lyney","Lynette","Freminet","Charlotte","Chevreuse",
    "Sigewinne","Arlecchino","Clorinde","Emilie","Dainsleif","Signora","Dottore","Capitano",
    "Columbina","Pierro","Pantalone","Pulcinella","Sandrone","Guizhong","Rukkhadevata","Egeria",
    "Deshret","Makoto","Rhinedottir","Skirk","Alice","Hoshino","Serika","Nonomi","Ayane","Hina",
    "Iori","Haruna","Aru","Mutsuki","Kayoko","Haruka","Izumi","Junko","Akari","Yuuka","Noa",
    "Koyuki","Aris","Momoi","Midori","Yuzu","Neru","Asuna","Karin","Akane","Toki","Nagisa",
    "Seia","Koharu","Hanako","Azusa","Hifumi","Tsurugi","Hasumi","Mashiro","Ichika","Mine",
    "Serina","Hanae","Fuuka","Juri","Izuna","Michiru","Tsukuyo","Wakamo","Kasumi","Megu","Kanna",
    "Fubuki","Kirino","Saori","Atsuko","Misaki","Hiyori","Miyako","Saki","Miyu","Moe","Chihiro",
    "Maki","Hare","Kotama","Himari","Eimi","Shun","Kokona","Mina","Rumi","Saya","Shizuko","Pina",
    "Kaede","Mimori","Tsubaki","Umika","Natsu","Kazusa","Reisa","Yoshimi","Airi","Minori","Nodoka",
    "Shigure","Miku","Rin","Ayumu","Momoka","Sora","Plana","Arona","BlackSuit","Maestro",
    "Caelus","Stelle","March7th","DanHeng","Himeko","Welt","Kafka","SilverWolf","Blade","JingYuan",
    "Bailu","Tingyun","Sushang","Qingque","FuXuan","Luocha","Yukong","Jingliu","ImbibitorLunae",
    "Huohuo","Hanya","Xueyi","RuanMei","DrRatio","BlackSwan","Sparkle","Misha","Acheron",
    "Aventurine","Gallagher","Robin","Boothill","Jade","Topaz","Numby","Cocolia","Phantylia",
    "Gepard","Serval","Pela","Lynx","Natasha","Clara","Svarog","Hook","Sampo","Luka","Arlan",
    "Asta","Herta","Guinaifen","Sunday","Kiana","Mei","BronyaZaychik","Theresa","MurataHimeko",
    "FuHua","YaeSakura","Kallen","Rita","Durandal","SeeleVollerei","Rozaliya","Liliya","Elysia",
    "Eden","Aponia","Mobius","Vill-V","Kalpas","Su","Sakura","Kosma","Griseo","Pardofelis"
];

const lastNames = [
    "Pratama", "Kusuma", "Gunawan", "Hidayat", "Wijaya", "Saputra", "Nugroho", "Wibowo", 
    "Setiawan", "Santoso", "Siregar", "Lubis", "Hutagalung", "Sinaga", "Batubara", "Tarihoran", 
    "Pangestu", "Latuconsina", "Mahendra", "Baskoro", "Mahardika", "Firmansyah", "Purnama", 
    "Ramadhan", "Haryanto", "Suryono", "Widianto", "Putra", "Syahputra", "Baskara",
    "Kaslana", "Raiden", "Zaychik", "Kamisato", "Kujo", "Joestar", "Zeppeli", "Brando", 
    "Emiya", "Tohsaka", "Matou", "Kotomine", "Uzumaki", "Uchiha", "Hatake", "Ackerman", 
    "Yeager", "Gojo", "Fushiguro", "Itadori", "Zenin", "Kugisaki", "Kirigaya", "Yuuki", 
    "Takanashi", "Hoshimachi", "Shirakami", "Oozora", "Houshou", "Tsunomaki", "Tokoyami", 
    "Ragnvindr", "Alberich", "Gunnhildr", "Lawrence", "Megistus", "Von Einzbern", 
    "Targaryen", "Stark", "Lannister", "Snow", "von Lycaon", "Doe", "Zhu", "Von", "Dela",
    "Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis", 
    "Rodriguez", "Martinez", "Hernandez", "Lopez", "Gonzalez", "Wilson", "Anderson"
];

function getRandomName() { 
    let first = firstNames[Math.floor(Math.random() * firstNames.length)];
    if (Math.random() > 0.25) {
        let last = lastNames[Math.floor(Math.random() * lastNames.length)];
        return `[NPC] ${first} ${last}`;
    }
    return `[NPC] ${first}`; 
}

let handler = async (m, { conn, args, usedPrefix }) => {
    try {
        if (!global.db || !global.db.data || !global.db.data.users) return m.reply('❌ Database user belum siap.');
        if (!global.rpgJobs) return m.reply('❌ Data pekerjaan belum terbaca! Cek rpg-pekerjaan.js dan RESTART BOT.');

            let jumlah = parseInt(args[0]);
        
            if (isNaN(jumlah) || jumlah < 1 || jumlah > 25000) { 
                return m.reply(`⚠️ Format: *${usedPrefix}setnpc <jumlah>*\n_Maks: 5.000 NPC per eksekusi untuk mencegah lag/crash._`);
            }

            m.reply(`⏳ Meng-generate ${jumlah} NPC Eksekutif ke database utama...`);

            const jobsKeys = Object.keys(global.rpgJobs);
            const kelasBawah = jobsKeys.filter(j => global.rpgJobs[j].level <= 20);
            const kelasMenengah = jobsKeys.filter(j => global.rpgJobs[j].level > 20 && global.rpgJobs[j].level <= 40);
            const kelasAtas = jobsKeys.filter(j => global.rpgJobs[j].level > 40);

            let countBawah = 0, countMenengah = 0, countAtas = 0;

            for (let i = 0; i < jumlah; i++) {
                let npcId = `npc_${Date.now()}_${Math.floor(Math.random() * 100000)}@s.whatsapp.net`;
                let r = Math.random();
                let kasta, jobListTarget, baseLevel, baseMoney;

                if (r < 0.60) {
                    kasta = 'Bawah'; jobListTarget = kelasBawah; baseLevel = Math.floor(Math.random() * 15) + 1; baseMoney = Math.floor(Math.random() * 500000); countBawah++;
                } else if (r < 0.90) {
                    kasta = 'Menengah'; jobListTarget = kelasMenengah; baseLevel = Math.floor(Math.random() * 20) + 21; baseMoney = Math.floor(Math.random() * 5000000) + 1000000; countMenengah++;
                } else {
                    kasta = 'Atas'; jobListTarget = kelasAtas; baseLevel = Math.floor(Math.random() * 60) + 41; baseMoney = Math.floor(Math.random() * 50000000) + 10000000; countAtas++;
                }

                if (jobListTarget.length === 0) jobListTarget = jobsKeys; 

                let profesi = jobListTarget[Math.floor(Math.random() * jobListTarget.length)];
                let targetHargaRumah = Math.floor(Math.random() * (657000000 - 355000000 + 1)) + 355000000;

                global.db.data.users[npcId] = {
                    name: getRandomName(),
                    kasta: kasta,
                    job: profesi,
                    level: baseLevel,
                    money: baseMoney,
                    bank: 0, 
                    emas: 0,
                    diamond: 0,
                    exp: 0,
                    pekerjaansatu: 0, 
                    punyaRumah: false,
                    hargaRumah: targetHargaRumah, 
                    lastPajakRumah: Date.now(),
                    perusahaan: [], 
                    isNPC: true
                };
            }

            let txt = `✅ *SUKSES MEMBUAT ${jumlah.toLocaleString('id-ID')} POPULASI NPC*\n\n`
                + `📊 *Demografi:*\n`
                + `• Atas: ${countAtas.toLocaleString('id-ID')}\n`
                + `• Menengah: ${countMenengah.toLocaleString('id-ID')}\n`
                + `• Bawah: ${countBawah.toLocaleString('id-ID')}\n\n`
                + `_Sistem NPC telah Aktif di background._`;
        
            return m.reply(txt);
    } catch (e) {
        console.error('ERROR COMMAND SETNPC:', e);
        m.reply(`❌ Terjadi error: ${e.message}`);
    }
};

handler.help = ['setnpc <jumlah>'];
handler.tags = ['owner'];
handler.command = /^(setnpc)$/i;
handler.owner = true;

handler.noJadibot = true
module.exports = handler;
