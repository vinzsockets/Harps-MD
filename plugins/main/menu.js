process.env.TZ = 'Asia/Jakarta'
let fs = require('fs')
let path = require('path')
let moment = require('moment-timezone')

function loadCore() {
    try {
        return require('../lib/Harps-Core')
    } catch (e) {
        console.error('Gagal memuat Harps-Core (menu.js pakai filter fallback)', e.message)
        return {}
    }
}

function loadJadibotAccess() {
    try {
        return require('../lib/jadibot/jadibotAccess.js')
    } catch (e) {
        console.error('Gagal memuat jadibotAccess.js', e.message)
        return null
    }
}

const hasTag = (plugin, tag) => (Array.isArray(plugin.tags) ? plugin.tags : [plugin.tags]).includes(tag)

const isOwnerOnly = plugin => hasTag(plugin, 'owner') || plugin.owner === true || plugin.rowner === true

function fallbackMenuPlugins(conn) {
    let jadibot = conn && conn.jadibot ? conn.jadibot : null
    let jadibotAccess = loadJadibotAccess()
    return Object.values(global.plugins || {}).filter(plugin => {
        if (!plugin || plugin.disabled) return false
        if (!jadibot) return true
        if (plugin.noJadibot === true) return false
        if (!jadibotAccess) return false
        return jadibotAccess.resolveAccess(jadibot.type, plugin).allowed
    })
}

function getMenuPlugins(conn) {
    let { HarpsManager, HarpsError } = loadCore()
    try {
        if (HarpsManager && typeof HarpsManager.menuPlugins === 'function') return HarpsManager.menuPlugins(conn)
    } catch (e) {
        if (HarpsError) HarpsError.report(e, { plugin: 'menu.js', command: 'menuPlugins' })
        else console.error('HarpsManager.menuPlugins gagal, pakai fallback', e.message)
    }
    return fallbackMenuPlugins(conn)
}

const ownerName = 'Harps Menu'
const wm = `© ${ownerName}`

const { generateWAMessageFromContent, prepareWAMessageMedia, buildInteractiveAdditionalNodes } = require('@vinzsocket/baileys')

let arrayMenu = [
  'all', 'ai', 'main', 'search', 'downloader', 'database', 'rpg',
  'rpgG', 'sticker', 'canvas', 'advanced', 'xp', 'fun', 'game',
  'github', 'group', 'image', 'info', 'internet',
  'islam', 'kerang', 'maker', 'news', 'admin', 'owner', 'voice',
  'quotes', 'store', 'stalk', 'shortlink', 'tools', 'anonymous', ''
];

const allTags = {
    'all': '💠 SEMUA MENU',
    'ai': '🤖 MENU AI',
    'main': '🏠 MENU UTAMA',
    'downloader': '📥 MENU DOWNLOADER',
    'database': '🗄️ MENU DATABASE',
    'rpg': '⚔️ MENU RPG',
    'rpgG': '🛡️ MENU RPG GUILD',
    'sticker': '🖼️ MENU STICKER',
    'canvas': '🖌️MENU CANVAS',
    'advanced': '⚙️ ADVANCED',
    'xp': '📈 MENU EXP',
    'fun': '🎭 MENU FUN',
    'game': '🎮 MENU GAME',
    'github': '🐙 MENU GITHUB',
    'group': '👥 MENU GROUP',
    'image': '📸 MENU IMAGE',
    'info': 'ℹ️ MENU INFO',
    'internet': '🌐 INTERNET',
    'islam': '🕌 MENU ISLAMI',
    'kerang': '🐚 MENU KERANG',
    'maker': '🎨 MENU MAKER',
    'news': '📰 MENU NEWS',
    'admin': '👑 MENU ADMIN',
    'owner': '👨‍💻 MENU OWNER',
    'voice': '🎙️ PENGUBAH SUARA',
    'quotes': '💬 MENU QUOTES',
    'store': '🛒 MENU STORE',
    'search': '🔍MENU SEARCH',
    'stalk': '🔎 MENU STALK',
    'shortlink': '🔗 SHORT LINK',
    'tools': '🛠️ MENU TOOLS',
    'anonymous': '🕵️ ANONYMOUS CHAT',
    '': '❔ NO CATEGORY'
}

const defaultMenu = {
    before: `
╭┈┈┈┈┈┈┈┈ 𖢲 🍃 *Harps MD*
│ a calm & smart whatsapp
│ assistant
╰┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈

« 🍃 helping you solve tasks effortlessly
  🍃 keep it chill - don't spam or call bots 🚫 »

╭┈┈┈┈〔 🍃 *Info Bot* 〕
│ ↬ Bot Name : Harps MD v%version
│ ↬ Total Fitur : %totalf
│ ↬ Total Sewa : %totalGroups Group
│ ↬ Uptime : %uptime
╰┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈

╭┈┈┈┈〔 🍃 *Catatan* 〕
│ ↬ Ⓟ = Khusus Premium
│ ↬ Ⓛ = Memakai Limit
│ ↬ Ⓐ = Khusus admin
│ ↬ Ⓞ = Khusus owner
╰┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈
`.trimStart(),
    header: '╭┈┈┈┈〔 🍃 *%category* 〕',
    body: '│ ↬ %cmd %islimit %isPremium',
    footer: '╰┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈'
}

let handler = async (m, { conn, usedPrefix: _p, args = [], command, isOwner }) => {
    try {
        let packageData = JSON.parse(await fs.promises.readFile(path.join(__dirname, '../package.json')).catch(_ => '{}'))
        let version = packageData.version || '1.0.0'

        let { exp, limit, level, role } = global.db.data.users[m.sender] || {}
        let name = `@${m.sender.split('@')[0]}`
        let rawTeks = String(args[0] || '')
        let teks = Object.keys(allTags).find(k => k && k.toLowerCase() === rawTeks.toLowerCase()) || rawTeks

        let d = new Date(new Date + 3600000)
        let locale = 'id'
        let date = d.toLocaleDateString(locale, {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        })

        let time = d.toLocaleTimeString(locale, {
            hour: 'numeric',
            minute: 'numeric',
            second: 'numeric'
        }).replace(/:/g, '.')

        let _uptime = process.uptime() * 1000
        let uptime = clockString(_uptime)

        let isJadibot = !!conn.jadibot
        let jadibotType = conn.jadibot?.type
        let canSeeOwner = !isJadibot || !!isOwner

        let blockedOwnerCount = isJadibot
            ? Object.values(global.plugins || {})
                .filter(p => p && !p.disabled && p.noJadibot === true && hasTag(p, 'owner'))
                .reduce((acc, p) => acc + (Array.isArray(p.help) ? p.help : [p.help]).filter(Boolean).length, 0)
            : 0

        let help = getMenuPlugins(conn).filter(plugin => {
            if (!canSeeOwner && isOwnerOnly(plugin)) return false
            return true
        }).map(plugin => {
            return {
                help: (Array.isArray(plugin.help) ? plugin.help : [plugin.help]).filter(Boolean),
                tags: Array.isArray(plugin.tags) ? plugin.tags : [plugin.tags],
                prefix: 'customPrefix' in plugin,
                limit: plugin.limit,
                premium: plugin.premium,
                enabled: !plugin.disabled,
            }
        })

        let totalf = help.reduce((acc, curr) => acc + (curr.help ? curr.help.length : 0), 0);

        let totalGroups = Object.keys(conn.chats || {}).filter(jid => jid.endsWith('@g.us')).length || 0;

        let mediaGambar;
        try {
            mediaGambar = fs.readFileSync('./assets/image/foto.jpg');
        } catch (err) {
            return m.reply('❌ Kesalahan: File gambar tidak ditemukan di folder `./assets/image/foto.jpg`. Pastikan file gambarnya ada agar menu bisa dimuat!');
        }

        let media = await prepareWAMessageMedia({
            document: mediaGambar,
            fileName: 'Menu Fitur',
            mimetype: 'image/jpeg',
            jpegThumbnail: mediaGambar
        }, { upload: conn.waUploadToServer });

        let sheetParams = JSON.stringify({
            bottom_sheet: {
                in_thread_buttons_limit: 1,
                divider_indices: [1, 2, 3, 4]
            },
            tap_target_configuration: {
                title: "Harps MD",
                button_index: 0
            }
        });

        if (!teks) {
            let replace = { '%': '%', p: _p, uptime, name, date, time, version, totalf, totalGroups }
            let textData = defaultMenu.before.replace(new RegExp(`%(${Object.keys(replace).sort((a, b) => b.length - a.length).join('|')})`, 'g'), (_, name) => '' + replace[name])

            let menuUtamaRows = [
                { title: "Semua Fitur", description: "Menampilkan seluruh teks menu tanpa kategori", id: `${_p}menu all` }
            ];

            if (help.some(m => m.tags && m.tags.includes('store'))) {
                menuUtamaRows.push({ title: "Store Menu", description: "Menampilkan daftar menu store", id: `${_p}menu store` });
            }
            if (help.some(m => m.tags && m.tags.includes('owner'))) {
                menuUtamaRows.push({ title: "Menu Owner", description: "Menampilkan khusus menu owner", id: `${_p}menu owner` });
            }

            let kategoriLainRows = [];
            for (let tag of arrayMenu) {
                if (tag && tag !== 'all' && tag !== 'store' && tag !== 'owner' && tag !== '' && allTags[tag]) {
                    let hasCommand = help.some(menu => menu.tags && menu.tags.includes(tag) && menu.help.length);

                    if (hasCommand) {
                        let cleanTitle = allTags[tag].replace(/[^a-zA-Z\s]/g, '').trim();
                        kategoriLainRows.push({
                            title: cleanTitle,
                            description: `Menampilkan daftar ${cleanTitle}`,
                            id: `${_p}menu ${tag}`
                        });
                    }
                }
            }

            let menuSections = [
                { title: "Menu Utama", rows: menuUtamaRows }
            ];

            if (kategoriLainRows.length > 0) {
                menuSections.push({ title: "Kategori Menu Lain", rows: kategoriLainRows });
            }

            let actionButtons = [
                {
                    name: "single_select",
                    buttonParamsJson: JSON.stringify({
                        title: "Buka Menu",
                        sections: menuSections
                    })
                },
                {
                    name: "cta_url",
                    buttonParamsJson: JSON.stringify({
                        display_text: `Vinz information & yapping`,
                        url: "https://whatsapp.com/channel/0029Vaeovqk1noyyUalf9z16"
                    })
                },
                {
                    name: "quick_reply",
                    buttonParamsJson: JSON.stringify({
                        display_text: "Script 😡",
                        id: `${_p}script`
                    })
                }
            ];

            let msg = generateWAMessageFromContent(m.chat, {
                viewOnceMessage: {
                    message: {
                        messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
                        interactiveMessage: {
                            contextInfo: { mentionedJid: [m.sender] },
                            body: { text: '​' },
                            footer: { text: textData + `\n\n${wm}` },
                            header: {
                                hasMediaAttachment: true,
                                documentMessage: media.documentMessage
                            },
                            nativeFlowMessage: {
                                messageParamsJson: sheetParams,
                                buttons: actionButtons
                            }
                        }
                    }
                }
            }, { quoted: m });

            await conn.relayMessage(m.chat, msg.message, {
                messageId: msg.key.id,
                additionalNodes: buildInteractiveAdditionalNodes(m.chat, msg.message)
            });
            return;
        }

        if (!allTags[teks]) {
            return m.reply(`Menu "${teks}" tidak tersedia.\nSilakan ketik ${_p}menu untuk melihat daftar menu.`)
        }

        if (teks === 'owner' && !canSeeOwner) {
            return m.reply('❌ Menu Owner hanya bisa dibuka oleh owner bot ini.')
        }

        let menuCategory = defaultMenu.before + '\n\n'
        let commandRows = [];

        if (teks === 'all') {
            for (let tag of arrayMenu) {
                if (tag !== 'all' && allTags[tag]) {
                    let categoryCommands = help.filter(menu => menu.tags && menu.tags.includes(tag) && menu.help.length)

                    if (categoryCommands.length > 0) {
                        let cleanTag = allTags[tag].replace(/[^a-zA-Z\s]/g, '').trim();
                        menuCategory += defaultMenu.header.replace(/%category/g, cleanTag + ' Menu') + '\n'
                        for (let menu of categoryCommands) {
                            for (let helpCmd of menu.help) {
                                menuCategory += defaultMenu.body
                                    .replace(/%cmd/g, menu.prefix ? helpCmd : _p + helpCmd)
                                    .replace(/%islimit/g, menu.limit ? 'Ⓛ' : '')
                                    .replace(/%isPremium/g, menu.premium ? 'Ⓟ' : '') + '\n'
                            }
                        }
                        menuCategory += defaultMenu.footer + '\n\n'
                    }
                }
            }
        } else {
            let categoryCommands = help.filter(menu => menu.tags && menu.tags.includes(teks) && menu.help.length)

            if (categoryCommands.length === 0) {
                let cleanName = allTags[teks].replace(/[^a-zA-Z\s]/g, '').trim()
                if (teks === 'owner' && isJadibot) {
                    return m.reply(`❌ Tidak ada command owner yang tersedia di Jadibot${jadibotType ? ' ' + jadibotType : ''}.\n\nCommand owner bertanda *noJadibot* khusus bot utama, dan paket Trial tidak membuka menu owner.`)
                }
                return m.reply(`❌ Kategori menu "${cleanName}" tidak tersedia atau dikunci untuk sesi bot ini.`);
            }

            let cleanTag = allTags[teks].replace(/[^a-zA-Z\s]/g, '').trim();
            menuCategory += defaultMenu.header.replace(/%category/g, cleanTag + ' Menu') + '\n'

            for (let menu of categoryCommands) {
                for (let helpCmd of menu.help) {
                    menuCategory += defaultMenu.body
                        .replace(/%cmd/g, menu.prefix ? helpCmd : _p + helpCmd)
                        .replace(/%islimit/g, menu.limit ? 'Ⓛ' : '')
                        .replace(/%isPremium/g, menu.premium ? 'Ⓟ' : '') + '\n'

                    commandRows.push({
                        title: `${menu.prefix ? helpCmd : _p + helpCmd}`,
                        description: `Eksekusi command ${helpCmd}`,
                        id: `${menu.prefix ? helpCmd : _p + helpCmd}`
                    });
                }
            }
            menuCategory += defaultMenu.footer + '\n'

            if (teks === 'owner' && isJadibot && blockedOwnerCount > 0) {
                menuCategory += `\nℹ️ ${blockedOwnerCount} command owner khusus bot utama tidak ditampilkan di Jadibot.\n`
            }
        }

        let replace = { '%': '%', p: _p, uptime, name, date, time, version, totalf, totalGroups }
        let textCategory = menuCategory.replace(new RegExp(`%(${Object.keys(replace).sort((a, b) => b.length - a.length).join('|')})`, 'g'), (_, name) => '' + replace[name])

        let subMenuButtons = [];

        if (teks !== 'all' && commandRows.length > 0) {
            subMenuButtons.push({
                name: "single_select",
                buttonParamsJson: JSON.stringify({
                    title: `⚡ PILIH COMMAND`,
                    sections: [{
                        title: `Daftar Command ${allTags[teks].replace(/[^a-zA-Z\s]/g, '').trim()}`,
                        rows: commandRows.slice(0, 200)
                    }]
                })
            });
        }

        subMenuButtons.push(
            {
                name: "cta_url",
                buttonParamsJson: JSON.stringify({
                    display_text: `Vinz information & yapping`,
                    url: "https://whatsapp.com/channel/0029Vaeovqk1noyyUalf9z16"
                })
            },
            {
                name: "quick_reply",
                buttonParamsJson: JSON.stringify({
                    display_text: "Script 😡",
                    id: `${_p}script`
                })
            },
            {
                name: "quick_reply",
                buttonParamsJson: JSON.stringify({
                    display_text: "Kembali 🔙",
                    id: `${_p}menu`
                })
            }
        );

        let msg = generateWAMessageFromContent(m.chat, {
            viewOnceMessage: {
                message: {
                    messageContextInfo: {
                        deviceListMetadata: {},
                        deviceListMetadataVersion: 2
                    },
                    interactiveMessage: {
                        contextInfo: { mentionedJid: [m.sender] },
                        body: { text: '​' },
                        footer: { text: textCategory + `\n\n${wm}` },
                        header: {
                            hasMediaAttachment: true,
                            documentMessage: media.documentMessage
                        },
                        nativeFlowMessage: {
                            messageParamsJson: sheetParams,
                            buttons: subMenuButtons
                        }
                    }
                }
            }
        }, { quoted: m })

        await conn.relayMessage(m.chat, msg.message, {
            messageId: msg.key.id,
            additionalNodes: buildInteractiveAdditionalNodes(m.chat, msg.message)
        });

    } catch (e) {
        let { HarpsError } = loadCore()
        if (HarpsError) {
            const { userMessage } = HarpsError.handle(e, {
                plugin: 'menu.js',
                command,
                sender: m.sender,
                chat: m.chat,
                isGroup: m.isGroup,
                isOwner
            })
            return m.reply(userMessage)
        }
        console.error(e)
        conn.reply(m.chat, `❌ Terjadi error pada menu.\n\n*Detail Error:* ${e.message}`, m)
    }
}

handler.help = ['menu']
handler.tags = ['main']
handler.command = /^(menu|help)$/i
handler.exp = 3

module.exports = handler

function clockString(ms) {
    if (isNaN(ms)) return '--'
    let h = Math.floor(ms / 3600000)
    let m = Math.floor(ms / 60000) % 60
    let s = Math.floor(ms / 1000) % 60
    return [h, m, s].map(v => v.toString().padStart(2, 0)).join(':')
}
