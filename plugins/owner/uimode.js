/*
 * plugins/owner-richrender.js (CommonJS)
 * Plugin untuk mengubah tema Rich Render (UI Mode).
 * Mengedit config.js secara otomatis menggunakan Regex dan Hot Reload.
 */
const fs = require('fs')
const path = require('path')

let handler = async (m, { conn, text, args, command, usedPrefix }) => {
    // Path ke file config.js di direktori utama
    const configPath = path.resolve('./config.js')
    
    // Pastikan config.js ada
    if (!fs.existsSync(configPath)) return m.reply('❌ File config.js tidak ditemukan di direktori utama!')

    // Baca isi file config.js
    let configData = fs.readFileSync(configPath, 'utf8')

    if (command === 'richrender') {
        if (!text) return m.reply(`*Format salah!*\n\n*Pilihan UI:*\n1. ocean\n2. neobrutalism\n3. aurora (Default)\n\n*Contoh:*\n${usedPrefix}${command} aurora`)
        
        let theme = args[0].toLowerCase()
        let modeNumber = 3 // Default 3 (Aurora)

        // Mapping pilihan user ke angka modeui
        if (theme === 'ocean' || theme === '1') {
            modeNumber = 1
            theme = 'ocean'
        } else if (theme === 'neobrutalism' || theme === 'neo' || theme === '2') {
            modeNumber = 2
            theme = 'neobrutalism'
        } else if (theme === 'aurora' || theme === '3') {
            modeNumber = 3
            theme = 'aurora'
        } else {
            return m.reply(`❌ Tema *${theme}* tidak ditemukan!\n\nPilih salah satu:\n- ocean (1)\n- neobrutalism (2)\n- aurora (3)`)
        }

        // Regex untuk menemukan dan mengganti global.modeui = X
        const regexMode = /global\.modeui\s*=\s*\d+/g
        
        if (regexMode.test(configData)) {
            // Timpa teks lama dengan settingan yang baru
            let newConfig = configData.replace(regexMode, `global.modeui = ${modeNumber}`)
            
            // Tulis ulang config.js
            fs.writeFileSync(configPath, newConfig, 'utf8')
            
            // Terapkan langsung ke global runtime
            global.modeui = modeNumber

            m.reply(`🎨 *RICH RENDER BERHASIL!*\n\nBerhasil mengubah tema UI ke *${theme}* (Mode: ${modeNumber}).`)
        } else {
            m.reply(`❌ Gagal mengubah tema! Variabel *global.modeui* tidak ditemukan di dalam config.js.`)
        }
    }
}

handler.help = ['richrender <theme>']
handler.tags = ['owner']
handler.command = ['richrender']
handler.owner = true // Khusus Owner

module.exports = handler
