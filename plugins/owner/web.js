// plugins/owner/web.js — Panel Web (config, gambar, file, update GitHub).
//   .web on / off / status
//   .web domain <domain> <token>   -> simpan tunnel domain sendiri (Cloudflare Tunnel)
//   .konfirm <username>, <password> -> buat/ganti akun login panel
// pluginLoader memuat plugin seolah-olah berada di plugins/ (datar), jadi coba kedua kedalaman path.
let web
try { web = require('../../lib/webPanel') } catch { web = require('../lib/webPanel') }
const { generateWAMessageFromContent, buildInteractiveAdditionalNodes } = require('@vinzsocket/baileys')

const box = (title, lines) => `┌── [ ${title} ] ──\n${lines.map(l => (l === '' ? '│' : `│ ${l}`)).join('\n')}\n└──────────────`

async function sendButtons(conn, m, body, footer, buttons) {
    const msg = generateWAMessageFromContent(m.chat, {
        viewOnceMessage: {
            message: {
                messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
                interactiveMessage: {
                    header: { hasMediaAttachment: false },
                    body: { text: body },
                    footer: { text: footer },
                    nativeFlowMessage: {
                        buttons: buttons.map(b => ({ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: b.text, id: b.id }) }))
                    }
                }
            }
        }
    }, { quoted: m })
    await conn.relayMessage(m.chat, msg.message, { messageId: msg.key.id, additionalNodes: buildInteractiveAdditionalNodes(m.chat, msg.message) })
}

function accountHint(p) {
    if (web.hasCredentials()) {
        return [`Akun login sudah ada (username: ${web.getUser()}).`, `Mau ganti? ketik:`, `${p}konfirm username, password`]
    }
    return [`Sekarang buat akun login panel, ketik:`, `${p}konfirm Alvin, Udin`, `(username, password — password min. 8 karakter)`, '', `⚠️ Kirim lewat chat pribadi, lalu hapus pesannya.`]
}

async function startMode(m, conn, mode, p) {
    if (web.isRunning()) return m.reply(box('PANEL WEB', [`Sudah aktif.`, `🔗 ${web.status().url}`]))
    if (web.isStarting()) return m.reply('⏳ Panel sedang dinyalakan, tunggu sebentar...')

    if (mode === 'domain' && !web.hasDomainConfig()) {
        return m.reply(box('TUNNEL DOMAIN SENDIRI', [
            'Belum ada domain tersimpan. Siapkan dulu:',
            '1. Cloudflare Zero Trust → Networks → Tunnels',
            '2. Create tunnel → Cloudflared → salin TOKEN',
            `3. Public hostname: domainmu → Service: HTTP · localhost:${web.port()}`,
            '',
            'Lalu kirim:',
            `${p}web domain panel.domainku.com TOKEN_TUNNEL`,
            '',
            '⚠️ Kirim lewat chat pribadi, hapus pesan setelahnya.'
        ]))
    }

    await m.reply(`⏳ Menyalakan panel (${mode === 'domain' ? 'domain sendiri' : 'tunnel acak'})...\nProses bisa sampai 1 menit${mode === 'random' ? ' (pertama kali mengunduh cloudflared)' : ''}.`)
    try {
        const url = await web.start(mode, msg => console.log('[WebPanel]', msg))
        await m.reply(box('✅ PANEL WEB AKTIF', [`🔗 ${url}`, '', ...accountHint(p), '', `Matikan: ${p}web off`]))
    } catch (e) {
        await m.reply(box('❌ GAGAL', [String(e.message || e)]))
    }
}

let handler = async (m, { conn, args, text, usedPrefix, command }) => {
    const p = usedPrefix || '.'

    // ---------------------------------------------------------------- .konfirm user, pass
    if (/^konfirm$/i.test(command)) {
        const i = (text || '').indexOf(',')
        if (i < 1) return m.reply(box('KONFIRM', [`Format: ${p}konfirm username, password`, `Contoh: ${p}konfirm Alvin, Udin12345`, '', 'Password minimal 8 karakter.']))
        const user = text.slice(0, i).trim()
        const pass = text.slice(i + 1).trim()
        if (m.isGroup) return m.reply('⚠️ Jangan kirim password di grup! Kirim lewat chat pribadi ke bot. Segera hapus pesan tadi & ganti password-nya.')
        try { web.setCredentials(user, pass) } catch (e) { return m.reply('❌ ' + e.message) }
        const st = web.status()
        return m.reply(box('✅ AKUN PANEL TERSIMPAN', [
            `Username : ${user}`,
            `Password : (tersimpan terenkripsi)`,
            '',
            st.running ? `🔗 Login di: ${st.url}` : `Panel belum menyala — ketik ${p}web on`,
            '',
            '🧹 Hapus pesan yang berisi password tadi.'
        ]))
    }

    // ---------------------------------------------------------------- .web ...
    const sub = (args[0] || '').toLowerCase()

    if (sub === 'on') {
        if (web.isRunning()) return m.reply(box('PANEL WEB', ['Sudah aktif.', `🔗 ${web.status().url}`]))
        const body = box('PANEL WEB', ['Pilih jenis tunnel:', '', '🌐 Domain Sendiri — pakai domain Cloudflare milikmu (URL tetap)', '🎲 Random — URL acak otomatis, tanpa setup (berubah tiap nyala)'])
        try {
            return await sendButtons(conn, m, body, '© HARPS BOT MD', [
                { text: '🌐 Domain Sendiri', id: `${p}web tunnel domain` },
                { text: '🎲 Tunnel Random', id: `${p}web tunnel random` }
            ])
        } catch (e) {
            return m.reply(body + `\n\nKetik:\n${p}web tunnel domain\n${p}web tunnel random`)
        }
    }

    if (sub === 'tunnel') {
        const mode = (args[1] || '').toLowerCase()
        if (mode !== 'domain' && mode !== 'random') return m.reply(`Ketik ${p}web on untuk memilih tunnel.`)
        return startMode(m, conn, mode, p)
    }

    if (sub === 'domain') {
        if (m.isGroup) return m.reply('⚠️ Token tunnel itu rahasia. Kirim lewat chat pribadi (dan segera hapus pesan di grup tadi).')
        if (!args[1] || !args[2]) return m.reply(`Format: ${p}web domain panel.domainku.com TOKEN_TUNNEL`)
        if (web.isRunning() || web.isStarting()) return m.reply(`Matikan dulu panel: ${p}web off`)
        try {
            const d = web.saveDomain(args[1], args.slice(2).join(''))
            await m.reply(`✅ Domain tersimpan: ${d}\n🧹 Hapus pesan yang berisi token tadi.`)
        } catch (e) { return m.reply('❌ ' + e.message) }
        return startMode(m, conn, 'domain', p)
    }

    if (sub === 'off') {
        if (!web.isRunning() && !web.isStarting()) return m.reply('Panel web memang sedang mati.')
        await web.stop()
        return m.reply(box('PANEL WEB', ['🔴 Panel dimatikan, tunnel ditutup, semua sesi login dihapus.']))
    }

    if (sub === 'status' || !sub) {
        const st = web.status()
        return m.reply(box('PANEL WEB', [
            `Status : ${st.running ? '🟢 Aktif' : '🔴 Mati'}`,
            ...(st.running ? [`Mode   : ${st.mode === 'domain' ? 'Domain sendiri' : 'Tunnel random'}`, `URL    : ${st.url}`] : []),
            `Akun   : ${web.hasCredentials() ? web.getUser() : '(belum dibuat)'}`,
            `Domain : ${web.getDomain() || '(belum disimpan)'}`,
            '',
            `${p}web on  ·  ${p}web off`,
            `${p}web domain <domain> <token>`,
            `${p}konfirm <user>, <password>`
        ]))
    }

    return m.reply(`Perintah tidak dikenal. Ketik ${p}web`)
}

// Setelah bot (re)start, nyalakan lagi otomatis kalau terakhir pakai domain sendiri (URL-nya tetap).
handler.prepare = async (conn) => {
    try {
        if (web.attachConn) web.attachConn(conn)
        const was = web.wasEnabled()
        if (!was.enabled || was.mode !== 'domain' || !web.hasDomainConfig() || web.isRunning() || web.isStarting()) return
        web.start('domain', msg => console.log('[WebPanel]', msg)).then(url => {
            const jid = String(global.numberowner || (global.owner || [])[0] || '').replace(/[^0-9]/g, '')
            if (jid) conn.sendMessage(jid + '@s.whatsapp.net', { text: box('PANEL WEB AKTIF LAGI', [`🔗 ${url}`]) }).catch(() => {})
        }).catch(e => console.log('[WebPanel] Gagal auto-start:', e.message))
    } catch (e) { console.log('[WebPanel] prepare error:', e.message) }
}

handler.help = ['web on', 'web off', 'web domain <domain> <token>', 'konfirm <user>, <password>']
handler.tags = ['owner']
handler.command = /^(web|konfirm)$/i

handler.rowner = true
handler.noJadibot = true

module.exports = handler
