// Baca/tulis daftar Owner Bot. Bot utama (global.conn) disimpan di config.js (blok `global.owner = [...]`,
// global, seperti sebelumnya). Nomor jadibot lain disimpan di FILE TERPISAH punya bot itu sendiri
// (database/jadibot_config/<nomor>/config.json, lihat lib/jadibot/perBotConfig.js), supaya .addowner/
// .delowner yang diketik di satu bot tidak ikut nambah/hapus owner di bot tenant lain.
//
// SEBELUMNYA (bot utama): plugins/addowner.js dan plugins/delowner.js cuma push/splice
// langsung ke `global.owner` di memori, tidak pernah nulis balik ke config.js. Akibatnya owner
// yang baru ditambah gampang hilang lagi (restart, atau config.js ke-reload dari proses lain).
// Modul ini jadi satu-satunya jalur baca-tulis daftar owner bot utama supaya perubahan ikut kesimpen
// permanen ke config.js, jadi tahan restart dan tahan reload config.js dari proses lain.
const fs = require('fs')
const path = require('path')
const perBotStore = require('./jadibot/perBotConfig')

const CONFIG_PATH = path.join(__dirname, '..', 'config.js')

// Blok yang ditulis ulang: global.owner = [ '628xxx', ... ]  (isinya cuma string, tanpa kurung siku bersarang)
const OWNER_BLOCK_RE = /^global\.owner\s*=\s*\[[^\]]*\]/m  // diawali di awal baris, supaya teks di komentar tidak ikut kena

// Normalisasi nomor jadi digit polos saja. Dipakai pada SEMUA nomor yang mau disimpan supaya
// formatnya selalu sama dengan yang dicek di Harps-Dispatcher.js (isROwner), termasuk kalau JID yang
// di-tag bawa device-id multi-device (mis. "6281234567:12@s.whatsapp.net") -- bagian ":12"-nya
// dibuang dulu SEBELUM dibikin digit-only, supaya device-id itu tidak ikut "nyambung" ke nomornya
// dan bikin hasil akhirnya korup/ga pernah match lagi.
const normalize = perBotStore.normalize

// Daftar owner bot utama: dibaca dari config.js (sumber kebenaran), fallback ke global.owner di memori.
function readOwners() {
    try {
        const src = fs.readFileSync(CONFIG_PATH, 'utf8')
        const block = src.match(OWNER_BLOCK_RE)
        if (block) return [...block[0].matchAll(/(['"])(.*?)\1/g)].map(m => m[2])
    } catch (e) {
        console.error('[ownerConfig] Gagal baca config.js:', e.message)
    }
    return Array.isArray(global.owner) ? [...global.owner] : []
}

// Tulis ulang blok global.owner di config.js (bagian lain file tidak disentuh), atomic lewat file sementara.
function writeOwners(list) {
    const block = 'global.owner = [\n' + list.map(n => `    '${String(n).replace(/[^0-9]/g, '')}',`).join('\n') + '\n]'
    let src = ''
    try { src = fs.readFileSync(CONFIG_PATH, 'utf8') } catch { /* config.js belum ada: dibuat baru di bawah */ }
    src = OWNER_BLOCK_RE.test(src) ? src.replace(OWNER_BLOCK_RE, () => block) : (src.replace(/\s*$/, '\n') + block + '\n')
    const tmp = CONFIG_PATH + '.tmp'
    fs.writeFileSync(tmp, src)
    fs.renameSync(tmp, CONFIG_PATH)
}

function addOwner(num, botNumber) {
    let n = normalize(num)
    if (!n) throw 'Nomor tidak valid!'

    if (!perBotStore.isMainBotNumber(botNumber)) {
        const pb = perBotStore.readBotConfig(botNumber)
        const list = Array.isArray(pb.owner) ? pb.owner : []
        if (list.map(normalize).includes(n)) throw 'dia udah menjadi owner bot ini !'
        list.push(n)
        perBotStore.writeBotConfig(botNumber, { owner: list })
        return n
    }

    const owners = readOwners()
    if (owners.map(normalize).includes(n)) throw 'dia udah menjadi owner !'

    owners.push(n)
    writeOwners(owners)

    // Sinkronkan langsung ke memori juga biar efeknya berlaku detik itu juga,
    // tanpa nunggu fs.watchFile kebaca (ada delay bawaan di Node).
    global.owner = owners

    return n
}

function delOwner(num, botNumber) {
    let n = normalize(num)
    if (!n) throw 'Nomor tidak valid!'

    if (!perBotStore.isMainBotNumber(botNumber)) {
        const pb = perBotStore.readBotConfig(botNumber)
        const list = Array.isArray(pb.owner) ? pb.owner : []
        const idx = list.map(normalize).indexOf(n)
        if (idx === -1) throw 'dia bukan owner bot ini !'
        list.splice(idx, 1)
        perBotStore.writeBotConfig(botNumber, { owner: list })
        return n
    }

    const owners = readOwners()
    let idx = owners.map(normalize).indexOf(n)
    if (idx === -1) throw 'dia bukan owner !'

    owners.splice(idx, 1)
    writeOwners(owners)

    global.owner = owners

    return n
}

module.exports = { addOwner, delOwner, normalize, readOwners, CONFIG_PATH }
