process.env.TZ = 'Asia/Jakarta';
const fs = require('fs');
const path = require('path');
const https = require('https');
const { execSync } = require('child_process');
const {
  generateWAMessageFromContent,
  prepareWAMessageMedia,
  buildInteractiveAdditionalNodes
} = require('@vinzsocket/baileys');

// ================= KONFIGURASI REPOSITORI & TIMER =================
const GITHUB_USER = 'vinzsockets';
const GITHUB_REPO = 'Harps-MD';
const CANDIDATE_BRANCHES = ['main', 'master'];
const CONFIRM_TIMEOUT_MINUTES = 5; // Batas waktu konfirmasi 5 menit
const CONFIRM_TIMEOUT_MS = CONFIRM_TIMEOUT_MINUTES * 60 * 1000;

const LOCAL_PKG_FILE = path.join(process.cwd(), 'package.json');
const wm = '© Harps MD Updater';

// File & folder lokal yang TIDAK BOLEH tertimpa saat update
const PROTECTED_PATHS = [
  'config.js',
  'Settings.js',
  'lib/jadibot/jadibot.config.json',
  'assets',
  'tmp',
  'node_modules',
  'session',
  'sessions',
  'database.json'
];

// Sesi konfirmasi sementara per owner
const pendingUpdateSession = new Map();

function loadCore() {
  try {
    return require('../../lib/Harps-Core');
  } catch (e) {
    return {};
  }
}

// Helper HTTP GET bawaan Node.js (mendukung redirect 301/302 GitHub ZIP)
function httpGetBuffer(url, redirects = 5) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { headers: { 'User-Agent': 'HARPS-MD-Updater' }, timeout: 15000 },
      (res) => {
        if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location) {
          if (redirects <= 0) return reject(new Error('Terlalu banyak redirect dari GitHub.'));
          return resolve(httpGetBuffer(res.headers.location, redirects - 1));
        }
        if (res.statusCode !== 200) {
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => resolve(Buffer.concat(chunks)));
        res.on('error', reject);
      }
    );
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Koneksi ke GitHub timeout.'));
    });
    req.on('error', reject);
  });
}

// 1. Baca package.json lokal
function getLocalPackage() {
  if (!fs.existsSync(LOCAL_PKG_FILE)) {
    throw new Error('File package.json lokal tidak ditemukan di folder utama bot.');
  }
  return JSON.parse(fs.readFileSync(LOCAL_PKG_FILE, 'utf-8'));
}

// 2. Baca package.json global dari GitHub
async function getGlobalPackage() {
  let lastError = null;

  for (const branch of CANDIDATE_BRANCHES) {
    const rawUrl = `https://raw.githubusercontent.com/${GITHUB_USER}/${GITHUB_REPO}/${branch}/package.json?t=${Date.now()}`;
    try {
      const buf = await httpGetBuffer(rawUrl);
      const data = JSON.parse(buf.toString('utf-8'));
      return { data, branch };
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(`Gagal membaca package.json global (${lastError ? lastError.message : 'Unknown error'})`);
}

// 3. Bandingkan versi semver (return 1 jika remote > local, 0 jika sama, -1 jika lebih lama)
function compareVersion(localVer, remoteVer) {
  const a = String(localVer || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const b = String(remoteVer || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(a.length, b.length);

  for (let i = 0; i < len; i++) {
    const numA = a[i] || 0;
    const numB = b[i] || 0;
    if (numB > numA) return 1;
    if (numB < numA) return -1;
  }
  return 0;
}

// 4. Salin file update secara rekursif tanpa menimpa konfigurasi & database lokal
function copyRecursiveFiltered(srcDir, destDir, rootDir = srcDir) {
  if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });

  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    const relPath = path.relative(rootDir, srcPath).replace(/\\/g, '/');

    const isProtected = PROTECTED_PATHS.some(
      (p) => relPath === p || relPath.startsWith(`${p}/`)
    );
    const isDatabaseFile = /\.(db|sqlite|sqlite3)$/i.test(entry.name);

    if (isProtected || isDatabaseFile) continue;

    if (entry.isDirectory()) {
      copyRecursiveFiltered(srcPath, destPath, rootDir);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

// 5. Unduh & pasang pembaruan dari GitHub
async function applyGithubUpdate(branch, localPkg, remotePkg) {
  const tmpDir = path.join(process.cwd(), 'tmp', `update_${Date.now()}`);
  const backupDir = path.join(process.cwd(), 'tmp', 'backup_config');
  const zipFile = path.join(tmpDir, 'Harps-MD.zip');
  const zipUrl = `https://github.com/${GITHUB_USER}/${GITHUB_REPO}/archive/refs/heads/${branch}.zip`;

  fs.mkdirSync(tmpDir, { recursive: true });
  fs.mkdirSync(backupDir, { recursive: true });

  for (const file of ['config.js', 'Settings.js', 'package.json']) {
    const src = path.join(process.cwd(), file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(backupDir, file));
    }
  }

  const zipBuffer = await httpGetBuffer(zipUrl);
  fs.writeFileSync(zipFile, zipBuffer);

  execSync(`unzip -oq "${zipFile}" -d "${tmpDir}"`);

  const extractedFolder = fs
    .readdirSync(tmpDir, { withFileTypes: true })
    .find((d) => d.isDirectory());

  if (!extractedFolder) {
    throw new Error('Folder hasil ekstrak GitHub tidak ditemukan.');
  }

  const sourceRoot = path.join(tmpDir, extractedFolder.name);
  copyRecursiveFiltered(sourceRoot, process.cwd(), sourceRoot);

  const oldDeps = JSON.stringify(localPkg.dependencies || {});
  const newDeps = JSON.stringify(remotePkg.dependencies || {});
  const depsChanged = oldDeps !== newDeps;

  fs.rmSync(tmpDir, { recursive: true, force: true });

  return { depsChanged };
}

// 6. Kirim pesan interaktif dengan tombol ala menu.js
async function sendUpdateInteractive(conn, m, usedPrefix, warningText) {
  let actionButtons = [
    {
      name: 'quick_reply',
      buttonParamsJson: JSON.stringify({
        display_text: '✅ Update Sekarang',
        id: `${usedPrefix}update sekarang`
      })
    },
    {
      name: 'quick_reply',
      buttonParamsJson: JSON.stringify({
        display_text: '⏸️ Update Nanti',
        id: `${usedPrefix}update nanti`
      })
    },
    {
      name: 'cta_url',
      buttonParamsJson: JSON.stringify({
        display_text: '🐙 Cek Repo GitHub',
        url: `https://github.com/${GITHUB_USER}/${GITHUB_REPO}`
      })
    }
  ];

  let sheetParams = JSON.stringify({
    bottom_sheet: {
      in_thread_buttons_limit: 2,
      divider_indices: [1, 2],
      list_title: 'Konfirmasi Pembaruan'
    },
    tap_target_configuration: {
      title: 'Harps MD Updater',
      button_index: 0
    }
  });

  // Gunakan gambar thumbnail sama seperti menu.js jika tersedia
  let headerPayload = { hasMediaAttachment: false };
  let bodyText = warningText;
  let footerText = wm;

  const candidateImages = ['./assets/image/SystemCek.png', './assets/image/foto.jpg'];
  const foundImagePath = candidateImages.find((img) => fs.existsSync(img));

  if (foundImagePath) {
    try {
      const mediaGambar = fs.readFileSync(foundImagePath);
      const media = await prepareWAMessageMedia(
        {
          document: mediaGambar,
          fileName: 'System Update Harps MD',
          mimetype: foundImagePath.endsWith('.png') ? 'image/png' : 'image/jpeg',
          jpegThumbnail: mediaGambar
        },
        { upload: conn.waUploadToServer }
      );
      headerPayload = {
        hasMediaAttachment: true,
        documentMessage: media.documentMessage
      };
      bodyText = '​';
      footerText = `${warningText}\n\n${wm}`;
    } catch (_) {
      // Tetap lanjut tanpa media jika gagal upload thumbnail
    }
  }

  let msg = generateWAMessageFromContent(
    m.chat,
    {
      viewOnceMessage: {
        message: {
          messageContextInfo: {
            deviceListMetadata: {},
            deviceListMetadataVersion: 2
          },
          interactiveMessage: {
            contextInfo: { mentionedJid: [m.sender] },
            body: { text: bodyText },
            footer: { text: footerText },
            header: headerPayload,
            nativeFlowMessage: {
              messageParamsJson: sheetParams,
              buttons: actionButtons
            }
          }
        }
      }
    },
    { quoted: m }
  );

  await conn.relayMessage(m.chat, msg.message, {
    messageId: msg.key.id,
    additionalNodes: buildInteractiveAdditionalNodes(m.chat, msg.message)
  });
}

// ================= HANDLER UTAMA (COMMONJS) =================
let handler = async (m, { conn, usedPrefix, args = [], command, text, isOwner }) => {
  try {
    const sender = m.sender;
    const subArg = (text || args[0] || '').trim().toLowerCase();
    const cmdLower = (command || '').toLowerCase();

    // Pilihan: Update Nanti (via tombol atau ketik manual)
    if (cmdLower === 'updatenanti' || subArg === 'nanti') {
      const session = pendingUpdateSession.get(sender);
      if (!session) {
        return m.reply(`Tidak ada pembaruan yang sedang menunggu konfirmasi. Ketik *${usedPrefix}update* untuk mengecek versi.`);
      }
      clearTimeout(session.timer);
      pendingUpdateSession.delete(sender);
      return m.reply('⏸️ *Update ditunda.*\nBot tetap menggunakan versi saat ini. Ketik *.update* kapan saja jika ingin memperbarui.');
    }

    // Pilihan: Update Sekarang (via tombol atau ketik manual)
    if (cmdLower === 'updatenow' || subArg === 'sekarang') {
      const session = pendingUpdateSession.get(sender);
      if (!session) {
        return m.reply(`⚠️ Sesi konfirmasi sudah habis (lewat ${CONFIRM_TIMEOUT_MINUTES} menit) atau belum mengecek versi.\nSilakan ketik *${usedPrefix}update* ulang.`);
      }

      clearTimeout(session.timer);
      pendingUpdateSession.delete(sender);

      await m.reply(
        `⏳ *Mengunduh pembaruan dari ${GITHUB_USER}/${GITHUB_REPO} (v${session.remotePkg.version})...*\n` +
        `File \`config.js\`, \`Settings.js\`, aset, dan database aman tidak akan tertimpa.`
      );

      const { depsChanged } = await applyGithubUpdate(
        session.branch,
        session.localPkg,
        session.remotePkg
      );

      let extraNote = `Ketik *${usedPrefix}restart* agar bot memuat skrip versi terbaru.`;
      if (depsChanged) {
        extraNote = `⚠️ Terdapat perubahan pada \`dependencies\` di \`package.json\`. Silakan restart server dari panel Pterodactyl agar \`npm install\` berjalan otomatis.`;
      }

      return m.reply(
        `✅ *PEMBARUAN SELESAI!*\n\n` +
        `• *Versi Lama:* v${session.localPkg.version}\n` +
        `• *Versi Sekarang:* v${session.remotePkg.version}\n` +
        `• *Sumber:* github.com/${GITHUB_USER}/${GITHUB_REPO} (${session.branch})\n\n` +
        `${extraNote}`
      );
    }

    // Langkah Awal: Owner ketik .update -> Baca package.json lokal vs global
    await m.reply('🔍 *Membaca versi package.json lokal dan global...*');

    const localPkg = getLocalPackage();
    const { data: remotePkg, branch } = await getGlobalPackage();

    const localVer = localPkg.version || '0.0.0';
    const remoteVer = remotePkg.version || '0.0.0';
    const diff = compareVersion(localVer, remoteVer);

    if (diff <= 0) {
      return m.reply(
        `✅ *Versi Bot Sudah Paling Baru*\n\n` +
        `• *Versi Lokal (package.json):* v${localVer}\n` +
        `• *Versi Global (GitHub):* v${remoteVer}\n` +
        `• *Branch:* ${branch}\n\n` +
        `Tidak ada pembaruan baru di repositori.`
      );
    }

    // Hapus timer lama jika owner mengetik .update berulang kali
    if (pendingUpdateSession.has(sender)) {
      clearTimeout(pendingUpdateSession.get(sender).timer);
    }

    // Timer otomatis membatalkan dan mengirim pesan setelah 5 menit tidak dibalas
    const timer = setTimeout(async () => {
      if (pendingUpdateSession.has(sender)) {
        pendingUpdateSession.delete(sender);
        try {
          await conn.sendMessage(
            m.chat,
            {
              text:
                `⌛ *Waktu konfirmasi habis (${CONFIRM_TIMEOUT_MINUTES} menit).*\n` +
                `Chat tidak dibalas, proses pembaruan ke *v${remoteVer}* otomatis dibatalkan.`
            },
            { quoted: m }
          );
        } catch (_) {}
      }
    }, CONFIRM_TIMEOUT_MS);

    pendingUpdateSession.set(sender, {
      localPkg,
      remotePkg,
      branch,
      timer
    });

    const changelogText = remotePkg.changelog || remotePkg.description || 'Pembaruan sistem & fitur';

    const warningMessage =
      `╭┈┈┈┈〔 🍃 *System Update* 〕\n` +
      `│ ↬ Versi Lokal  : v${localVer}\n` +
      `│ ↬ Versi Global : v${remoteVer}\n` +
      `│ ↬ Branch       : ${branch}\n` +
      `│ ↬ Batas Waktu  : ${CONFIRM_TIMEOUT_MINUTES} Menit\n` +
      `╰┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈\n\n` +
      `📝 *Info Rilis:* ${changelogText}\n\n` +
      `⚠️ *PERINGATAN:*\n` +
      `_Mungkin versi terbaru ini tidak stabil, masih memiliki bug, atau mengubah fitur yang sudah berjalan normal. Tentu keputusan ada di tanganmu jika menyesal di hari nanti._\n\n` +
      `Silakan tekan tombol di bawah atau balas *update sekarang* / *update nanti* dalam *${CONFIRM_TIMEOUT_MINUTES} menit*:`;

    try {
      await sendUpdateInteractive(conn, m, usedPrefix, warningMessage);
    } catch (btnErr) {
      // Fallback teks biasa jika perangkat tidak mendukung tombol interaktif
      await m.reply(warningMessage);
    }
  } catch (e) {
    let { HarpsError } = loadCore();
    if (HarpsError) {
      const { userMessage } = HarpsError.handle(e, {
        plugin: 'update.js',
        command,
        sender: m.sender,
        chat: m.chat,
        isGroup: m.isGroup,
        isOwner
      });
      return m.reply(userMessage);
    }
    console.error(e);
    return m.reply(`❌ *Gagal memproses update:*\n${e.message}`);
  }
};

// Listener balasan teks langsung tanpa prefix ("update sekarang" / "update nanti")
handler.before = async function (m, { conn, isOwner }) {
  if (!isOwner || !m.text) return false;
  if (!pendingUpdateSession.has(m.sender)) return false;

  const replyText = m.text.trim().toLowerCase();
  if (replyText === 'update sekarang') {
    await handler(m, { conn, usedPrefix: '.', args: ['sekarang'], command: 'update', text: 'sekarang', isOwner });
    return true;
  }
  if (replyText === 'update nanti') {
    await handler(m, { conn, usedPrefix: '.', args: ['nanti'], command: 'update', text: 'nanti', isOwner });
    return true;
  }
  return false;
};

handler.help = ['update'];
handler.tags = ['owner'];
handler.command = /^(updatee|updatenow|updatenanti)$/i;
handler.owner = true;

module.exports = handler;
