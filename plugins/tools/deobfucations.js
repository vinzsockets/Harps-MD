/*
 * plugins/tools-deobfuscate.js (CommonJS)
 * Plugin Deobfuscator JS & Text Cleaner
 * Fix: Safe Hex/Unicode unescape, Packer Unpacker, String.fromCharCode & Base64 Decoder.
 */
const fs = require('fs')

// 1. Safe Hex & Unicode Unescape (Tanpa merusak tanda kutip & backslash sintaks JS)
function safeUnescape(str) {
    if (!str) return str
    
    // Unescape Hex \xHH
    str = str.replace(/\\x([0-9a-fA-F]{2})/g, (match, hex) => {
        let code = parseInt(hex, 16)
        if (code === 0x5c) return '\\\\' // Keep backslash
        if (code === 0x27) return "\\'"  // Keep single quote
        if (code === 0x22) return '\\"'  // Keep double quote
        if (code === 0x0a) return '\\n'
        if (code === 0x0d) return '\\r'
        if (code >= 32 && code <= 126) {
            return String.fromCharCode(code)
        }
        return match
    })

    // Unescape Unicode \uHHHH
    str = str.replace(/\\u([0-9a-fA-F]{4})/g, (match, hex) => {
        let code = parseInt(hex, 16)
        if (code === 0x5c) return '\\\\'
        if (code === 0x27) return "\\'"
        if (code === 0x22) return '\\"'
        if (code === 0x0a) return '\\n'
        if (code === 0x0d) return '\\r'
        if (code >= 32 && code <= 126) {
            return String.fromCharCode(code)
        }
        return match
    })

    return str
}

// 2. Unpack Dean Edwards Packer: eval(function(p,a,c,k,e,d)...)
function unpackPacker(str) {
    if (!str) return str
    let packerRegex = /eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*d\s*\)[\s\S]+?\.split\s*\('\|'\)\s*\)\s*\)/g
    return str.replace(packerRegex, (match) => {
        try {
            let unpackedFunc = match.replace(/^eval/, '')
            let unpacked = Function('return ' + unpackedFunc)()
            return unpacked
        } catch (e) {
            return match
        }
    })
}

// 3. Decode String.fromCharCode(...)
function decodeFromCharCode(str) {
    if (!str) return str
    return str.replace(/String\s*\.\s*fromCharCode\s*\(\s*([0-9\s,xXa-fA-F]+)\s*\)/g, (match, rawArgs) => {
        try {
            let nums = rawArgs.split(',').map(n => parseInt(n.trim()))
            let decoded = String.fromCharCode(...nums)
            return JSON.stringify(decoded)
        } catch (e) {
            return match
        }
    })
}

// 4. Decode Buffer.from("...", "base64") / atob(...)
function decodeBase64(str) {
    if (!str) return str
    let b64Regex = /Buffer\s*\.\s*from\s*\(\s*['"`]([A-Za-z0-9+/=]+)['"`]\s*,\s*['"`]base64['"`]\s*\)\s*\.\s*toString\s*\(\s*['"`](utf-?8)?['"`]\s*\)/g
    return str.replace(b64Regex, (match, b64Text) => {
        try {
            return JSON.stringify(Buffer.from(b64Text, 'base64').toString('utf8'))
        } catch (e) {
            return match
        }
    })
}

let handler = async (m, { conn, text, usedPrefix, command }) => {
    let q = m.quoted ? m.quoted : m
    let mime = (q.msg || q).mimetype || ''

    let code = ''

    // Ambil dari file jika user upload/reply file document/text
    if (/document/.test(mime) || /text|javascript/.test(mime)) {
        await m.reply('_*Membaca file script...*_')
        try {
            let buffer = await q.download()
            code = buffer.toString('utf8')
        } catch (err) {
            return m.reply('❌ Gagal mengunduh file.')
        }
    } else {
        // Ambil dari teks langsung / reply pesan teks
        code = m.quoted ? (m.quoted.text || m.quoted.caption) : text
    }

    if (!code) {
        return m.reply(`*Cara Penggunaan:*\n1. Kirim/reply file .js / .txt dengan caption *${usedPrefix}${command}*\n2. Reply teks kode obfuscate dengan *${usedPrefix}${command}*`)
    }

    try {
        await m.reply('_*Mendecode & membersihkan kode...*_')

        let result = code

        // Jalankan multi-pass decoding
        result = unpackPacker(result)
        result = safeUnescape(result)
        result = decodeFromCharCode(result)
        result = decodeBase64(result)

        if (result === code) {
            return m.reply('❌ Tidak ditemukan obfuscation (Hex/Unicode/Packer/FromCharCode/Base64) yang bisa di-decode dari kode ini.')
        }

        // Jika hasilnya sangat panjang, kirim sebagai file dokumen .js
        if (result.length > 2000) {
            let fileName = 'Decoded_Script.js'
            await conn.sendMessage(m.chat, {
                document: Buffer.from(result, 'utf8'),
                fileName: fileName,
                mimetype: 'application/javascript',
                caption: '✅ *BERHASIL DECODE FILE!*\n\nHasil decode dikirim berupa file `.js` agar sintaks kode tetap rapi dan tidak memotong chat.'
            }, { quoted: m })
        } else {
            m.reply(`✅ *BERHASIL DECODE!*\n\n\`\`\`javascript\n${result}\n\`\`\``)
        }

    } catch (e) {
        console.error('[Deobfuscate Error]', e)
        m.reply(`❌ Gagal men-decode: ${e.message}`)
    }
}

handler.help = ['deobfuscate', 'decodejs']
handler.tags = ['tools']
handler.command = /^(deobfuscate|decodejs|deobfus|deobf)$/i
handler.limit = true

module.exports = handler
