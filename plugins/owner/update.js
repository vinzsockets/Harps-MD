const manager = require('../lib/Harps-Manager_Enggine').getManager();
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine();
const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const fetch = require('node-fetch');
const util = require('util');
const execPromise = util.promisify(exec);
const { generateWAMessageFromContent, prepareWAMessageMedia, buildInteractiveAdditionalNodes } = require('@vinzsocket/baileys');

const GITHUB_OWNER = 'vinzsockets';
const BOT_REPO = 'Harps-MD';
const GITHUB_BRANCH = 'main';
const REPO_URL = `https://github.com/${GITHUB_OWNER}/${BOT_REPO}`;
const REPO_GIT_URL = `${REPO_URL}.git`;
const RAW_PKG_URL = `https://raw.githubusercontent.com/${GITHUB_OWNER}/${BOT_REPO}/${GITHUB_BRANCH}/package.json`;

const wm = '© Harps MD Updater';
const pendingUpdates = new Map();

function toGrayText(text) {
    return String(text)
        .split('\n')
        .map(line => (line.trim() ? `> ${line}` : '>'))
        .join('\n');
}

function formatStatusBox(title, rows, note = '') {
    let text = `╭┈┈┈┈〔 🍃 *${title}* 〕\n`;
    for (const [label, value] of rows) {
        text += `│ ↬ ${label} : ${value}\n`;
    }
    text += `╰┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈`;
    if (note) text += `\n\n${note}`;
    return toGrayText(text);
}

function autoRestartBot(delayMs = 2000) {
    setTimeout(() => {
        try {
            if (typeof process.send === 'function') {
                process.send('reset');
            }
        } catch (_) {}
        setTimeout(() => {
            process.exit(0);
        }, 500);
    }, delayMs);
}

function censorPackageName(pkgName) {
    if (!pkgName) return 'Unknown';
    if (pkgName.startsWith('@') && pkgName.includes('/')) {
        const [scope, pkg] = pkgName.split('/');
        const censorScope = scope.substring(0, 4) + 'x'.repeat(Math.max(scope.length - 4, 4));
        const censorPkg = 'x'.repeat(pkg.length || 7);
        return `${censorScope}/${censorPkg}`;
    }
    return pkgName.substring(0, 3) + 'x'.repeat(Math.max(pkgName.length - 3, 4));
}

function copyRecursiveFiltered(src, dest) {
    const ignored = new Set(['.git', 'node_modules', 'database.json', 'session', 'sessions', 'auth_info_baileys', 'package.json']);
    const entries = fs.readdirSync(src, { withFileTypes: true });

    for (const entry of entries) {
        if (ignored.has(entry.name)) continue;
        const srcPath = path.join(src, entry.name);
        const destPath = path.join(dest, entry.name);

        if (entry.isDirectory()) {
            if (!fs.existsSync(destPath)) fs.mkdirSync(destPath, { recursive: true });
            copyRecursiveFiltered(srcPath, destPath);
        } else {
            fs.copyFileSync(srcPath, destPath);
        }
    }
}

async function checkAllUpdates() {
    const pkgPath = path.join(process.cwd(), 'package.json');
    const localPkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

    const localVersion = (localPkg.version || '1.0.0').replace(/^v/i, '');
    let remoteVersion = localVersion;
    let releaseInfo = localPkg.description || 'Lightweight WhatsApp Bot';

    try {
        const resPkg = await fetch(`${RAW_PKG_URL}?t=${Date.now()}`);
        if (resPkg.ok) {
            const remotePkg = await resPkg.json();
            if (remotePkg.version) remoteVersion = remotePkg.version.replace(/^v/i, '');
            if (remotePkg.description) releaseInfo = remotePkg.description;
        }
    } catch (_) {}

    try {
        const resCommit = await fetch(`https://api.github.com/repos/${GITHUB_OWNER}/${BOT_REPO}/commits/${GITHUB_BRANCH}`);
        if (resCommit.ok) {
            const commitData = await resCommit.json();
            if (commitData?.commit?.message) {
                releaseInfo = commitData.commit.message.split('\n')[0];
            }
        }
    } catch (_) {}

    const deps = localPkg.dependencies || {};
    const baileysName = Object.keys(deps).find(pkg => pkg.toLowerCase().includes('baileys'));
    let baileysLocal = 'Tidak ada';
    let baileysLatest = 'Tidak ada';
    let censoredBaileys = '-';

    if (baileysName) {
        censoredBaileys = censorPackageName(baileysName);
        baileysLocal = deps[baileysName].replace(/[\^~v]/g, '');
        baileysLatest = baileysLocal;
        try {
            const { stdout } = await execPromise(`npm view ${baileysName} version`, { timeout: 15000 });
            if (stdout && stdout.trim()) {
                baileysLatest = stdout.trim().replace(/^v/i, '');
            }
        } catch (_) {}
    }

    return {
        localVersion,
        remoteVersion,
        releaseInfo,
        baileysName,
        censoredBaileys,
        baileysLocal,
        baileysLatest,
        hasScriptUpdate: localVersion !== remoteVersion,
        hasBaileysUpdate: baileysName ? (baileysLocal !== baileysLatest) : false
    };
}

async function runScriptUpdate(editProgress) {
    const extractFolder = path.join(process.cwd(), 'System', 'Script-Downloader');

    await editProgress(formatStatusBox('Update Script', [
        ['Repo', `${GITHUB_OWNER}/${BOT_REPO}`],
        ['Branch', GITHUB_BRANCH],
        ['Status', 'Mengunduh script terbaru...']
    ]));

    if (fs.existsSync(extractFolder)) {
        fs.rmSync(extractFolder, { recursive: true, force: true });
    }
    fs.mkdirSync(extractFolder, { recursive: true });

    await execPromise(`git clone --depth 1 -b ${GITHUB_BRANCH} ${REPO_GIT_URL} .`, { cwd: extractFolder });

    await editProgress(formatStatusBox('Update Script', [
        ['Repo', `${GITHUB_OWNER}/${BOT_REPO}`],
        ['Branch', GITHUB_BRANCH],
        ['Status', 'Menerapkan file pembaruan...']
    ]));

    copyRecursiveFiltered(extractFolder, process.cwd());

    const downloadedPkgPath = path.join(extractFolder, 'package.json');
    const localPkgPath = path.join(process.cwd(), 'package.json');
    if (fs.existsSync(downloadedPkgPath) && fs.existsSync(localPkgPath)) {
        try {
            const downloadedPkg = JSON.parse(fs.readFileSync(downloadedPkgPath, 'utf8'));
            const localPkg = JSON.parse(fs.readFileSync(localPkgPath, 'utf8'));
            if (downloadedPkg.version) localPkg.version = downloadedPkg.version;
            if (downloadedPkg.description) localPkg.description = downloadedPkg.description;
            localPkg.dependencies = { ...(downloadedPkg.dependencies || {}), ...(localPkg.dependencies || {}) };
            fs.writeFileSync(localPkgPath, JSON.stringify(localPkg, null, 2));
        } catch (_) {}
    }

    fs.rmSync(extractFolder, { recursive: true, force: true });
}

async function runBaileysUpdate(baileysName, editProgress) {
    if (!baileysName) throw new Error('Package Baileys tidak ditemukan di package.json');
    const censored = censorPackageName(baileysName);

    await editProgress(formatStatusBox('Update Baileys', [
        ['Package', censored],
        ['Status', 'Menginstal versi terbaru...']
    ]));

    await execPromise(`npm install ${baileysName}@latest --save`, { timeout: 120000 });
}

async function getHeaderDocument(conn, fileName = 'System Update Harps-MD') {
    const imgPath = './assets/image/foto.jpg';
    if (!fs.existsSync(imgPath)) return { hasMediaAttachment: false };

    try {
        const mediaGambar = fs.readFileSync(imgPath);
        const media = await prepareWAMessageMedia({
            document: mediaGambar,
            fileName,
            mimetype: 'image/jpeg',
            jpegThumbnail: mediaGambar
        }, { upload: conn.waUploadToServer });

        return {
            hasMediaAttachment: true,
            documentMessage: media.documentMessage
        };
    } catch (_) {
        return { hasMediaAttachment: false };
    }
}

async function sendInteractiveCard(conn, m, { fileName, footerText, buttons, sheetParams }) {
    const headerObj = await getHeaderDocument(conn, fileName);

    const nativeFlowMessage = { buttons };
    if (sheetParams) {
        nativeFlowMessage.messageParamsJson = sheetParams;
    }

    const msg = generateWAMessageFromContent(m.chat, {
        viewOnceMessage: {
            message: {
                messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
                interactiveMessage: {
                    contextInfo: { mentionedJid: [m.sender] },
                    body: { text: '\u200b' },
                    footer: { text: `${footerText}\n\n${wm}` },
                    header: headerObj,
                    nativeFlowMessage
                }
            }
        }
    }, { quoted: m });

    await conn.relayMessage(m.chat, msg.message, {
        messageId: msg.key.id,
        additionalNodes: buildInteractiveAdditionalNodes(m.chat, msg.message)
    });
}

async function sendConfirmationCard(conn, m, usedPrefix, targetType, info) {
    const isBaileys = targetType === 'baileys';
    const versiLokal = isBaileys ? `v${info.baileysLocal}` : `v${info.localVersion}`;
    const versiGlobal = isBaileys ? `v${info.baileysLatest}` : `v${info.remoteVersion}`;
    const infoRilis = isBaileys
        ? `Pembaruan library Baileys (${info.censoredBaileys})`
        : info.releaseInfo;

    const baileysLine = (!isBaileys && info.hasBaileysUpdate)
        ? `│ ↳ Baileys      : v${info.baileysLocal} ➔ v${info.baileysLatest}\n`
        : '';

    pendingUpdates.set(m.sender, {
        type: targetType,
        expiresAt: Date.now() + 5 * 60 * 1000,
        usedPrefix
    });

    const footerText =
        `╭┈┈┈┈〔 🍃 *System Update* 〕\n` +
        `│ ↳ Versi Lokal  : ${versiLokal}\n` +
        `│ ↳ Versi Global : ${versiGlobal}\n` +
        baileysLine +
        `│ ↳ Branch       : ${GITHUB_BRANCH}\n` +
        `│ ↳ Batas Waktu  : 5 Menit\n` +
        `╰┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
        `──────────\n\n` +
        `📝 Info Rilis: ${infoRilis}\n\n` +
        `⚠️ PERINGATAN:\n` +
        `Mungkin versi terbaru ini tidak stabil, masih memiliki bug, atau mengubah fitur yang sudah berjalan normal. Tentu keputusan ada di tanganmu jika menyesal di hari nanti.\n\n` +
        `Silakan tekan tombol di bawah atau balas update sekarang / update nanti dalam 5 menit:`;

    const sheetParams = JSON.stringify({
        bottom_sheet: {
            in_thread_buttons_limit: 1,
            list_title: "Konfirmasi Pembaruan",
            button_title: "Lihat semua opsi",
            divider_indices: [1, 2]
        },
        tap_target_configuration: {
            title: "Harps MD",
            button_index: 0
        }
    });

    const buttons = [
        {
            name: "quick_reply",
            buttonParamsJson: JSON.stringify({
                display_text: "✅ Update Sekarang",
                id: `${usedPrefix}update sekarang`
            })
        },
        {
            name: "quick_reply",
            buttonParamsJson: JSON.stringify({
                display_text: "⏸️ Update Nanti",
                id: `${usedPrefix}update nanti`
            })
        },
        {
            name: "cta_url",
            buttonParamsJson: JSON.stringify({
                display_text: "🐙 Cek Repo GitHub",
                url: REPO_URL,
                merchant_url: REPO_URL
            })
        }
    ];

    await sendInteractiveCard(conn, m, {
        fileName: 'System Update Harps-MD',
        footerText,
        buttons,
        sheetParams
    });
}

let handler = async (m, { conn, args, usedPrefix }) => {
    let msgKey;
    const editProgress = async (newText) => {
        if (msgKey) await conn.sendMessage(m.chat, { text: newText, edit: msgKey }).catch(() => null);
    };

    const action = (args[0] || '').toLowerCase();

    // 1. Klik "Update Baileys"
    if (action === 'baileys' || action === 'npm') {
        const info = await checkAllUpdates();
        if (!info.baileysName) {
            return m.reply(toGrayText('❌ Library Baileys tidak ditemukan di dalam package.json.'));
        }
        return await sendConfirmationCard(conn, m, usedPrefix, 'baileys', info);
    }

    // 2. Klik "Update Script"
    if (action === 'script' || action === 'core') {
        const info = await checkAllUpdates();
        return await sendConfirmationCard(conn, m, usedPrefix, 'script', info);
    }

    // 3. Eksekusi "Update Sekarang" + Otomatis Restart
    if (action === 'sekarang') {
        const session = pendingUpdates.get(m.sender);
        const targetType = session?.type || 'script';
        pendingUpdates.delete(m.sender);

        const labelTarget = targetType === 'baileys' ? 'Baileys' : 'Script Harps-MD';
        let initMsg = await conn.sendMessage(m.chat, {
            text: formatStatusBox('System Update', [
                ['Target', labelTarget],
                ['Status', 'Memulai pembaruan...']
            ])
        }, { quoted: m });
        msgKey = initMsg.key;

        try {
            const info = await checkAllUpdates();

            if (targetType === 'baileys') {
                await runBaileysUpdate(info.baileysName, editProgress);
                const newInfo = await checkAllUpdates();
                await editProgress(formatStatusBox(
                    'Update Selesai',
                    [
                        ['Package', info.censoredBaileys],
                        ['Versi', `v${info.baileysLocal} ➔ v${newInfo.baileysLocal}`],
                        ['Status', 'Berhasil diperbarui ✅']
                    ],
                    '🔄 Bot sedang otomatis restart dalam 2 detik...'
                ));
                return autoRestartBot(2000);
            } else {
                await runScriptUpdate(editProgress);
                await editProgress(formatStatusBox(
                    'Update Selesai',
                    [
                        ['Target', 'Script Harps-MD'],
                        ['Versi', `v${info.localVersion} ➔ v${info.remoteVersion}`],
                        ['Status', 'Berhasil diperbarui ✅']
                    ],
                    '🔄 Bot sedang otomatis restart dalam 2 detik...'
                ));
                return autoRestartBot(2000);
            }
        } catch (e) {
            return await editProgress(formatStatusBox('Update Gagal', [
                ['Target', labelTarget],
                ['Error', e.message]
            ]));
        }
    }

    // 4. Klik "Update Nanti"
    if (action === 'nanti') {
        pendingUpdates.delete(m.sender);
        return m.reply(toGrayText('⏸️ Pembaruan ditunda. Ketik .update kapan saja jika ingin memperbarui bot.'));
    }

    // 5. Tampilan Utama (.update) -> 2 Button: Update Baileys & Update Script
    const info = await checkAllUpdates();
    const statusScript = info.hasScriptUpdate ? 'Ada Update 🆕' : 'Terbaru ✅';
    const statusBaileys = info.hasBaileysUpdate ? 'Ada Update 🆕' : 'Terbaru ✅';

    const footerText =
        `╭┈┈┈┈〔 🍃 *System Update* 〕\n` +
        `│ ↳ Script Lokal   : v${info.localVersion}\n` +
        `│ ↳ Script Global  : v${info.remoteVersion} (${statusScript})\n` +
        `│ ↳ Baileys Lokal  : v${info.baileysLocal}\n` +
        `│ ↳ Baileys Global : v${info.baileysLatest} (${statusBaileys})\n` +
        `│ ↳ Branch         : ${GITHUB_BRANCH}\n` +
        `╰┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n` +
        `──────────\n\n` +
        `📝 Info Rilis: ${info.releaseInfo}\n\n` +
        `Silakan pilih komponen yang ingin diperbarui di bawah ini:`;

    const buttons = [
        {
            name: "quick_reply",
            buttonParamsJson: JSON.stringify({
                display_text: "📦 Update Baileys",
                id: `${usedPrefix}update baileys`
            })
        },
        {
            name: "quick_reply",
            buttonParamsJson: JSON.stringify({
                display_text: "📥 Update Script",
                id: `${usedPrefix}update script`
            })
        }
    ];

    await sendInteractiveCard(conn, m, {
        fileName: 'System Update',
        footerText,
        buttons
    });
};

handler.before = async function (m, { conn }) {
    if (!m.text || m.isBaileys) return;
    const session = pendingUpdates.get(m.sender);
    if (!session) return;

    if (Date.now() > session.expiresAt) {
        pendingUpdates.delete(m.sender);
        return;
    }

    const txt = m.text.trim().toLowerCase();
    if (txt === 'update sekarang') {
        await handler(m, { conn, args: ['sekarang'], usedPrefix: session.usedPrefix, command: 'update' });
        return true;
    }
    if (txt === 'update nanti') {
        await handler(m, { conn, args: ['nanti'], usedPrefix: session.usedPrefix, command: 'update' });
        return true;
    }
};

handler.help = ['update', 'cekupdate'];
handler.tags = ['owner'];
handler.command = /^(update|updatee|gitpull|cekupdate)$/i;
handler.rowner = true;
handler.noJadibot = true;

module.exports = handler;
