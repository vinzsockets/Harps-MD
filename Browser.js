require('events').EventEmitter.defaultMaxListeners = 500;
process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = '0';

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const chalk = require('chalk');

const CONFIG_PATH = path.join(__dirname, 'config.js');
const perBotStore = require('./lib/jadibot/perBotConfig');

// config.js berisi `global.<nama> = <nilai>` -- cukup di-require, nilainya langsung jadi global.
// Reload = buang cache require lalu require lagi (dipanggil watchFile di bawah).
function loadConfig() {
  delete require.cache[require.resolve(CONFIG_PATH)];
  require(CONFIG_PATH);
}

// Sisa format lama: config.json (kalau masih ada di folder) cuma dipakai untuk memindahkan key "perBot"
// (config per-nomor jadibot) ke file milik tiap bot, sekali jalan. Selain itu config.json TIDAK dipakai lagi.
(function migrateOldJsonConfig() {
  const legacy = path.join(__dirname, 'config.json');
  try {
    if (!fs.existsSync(legacy)) return;
    const data = JSON.parse(fs.readFileSync(legacy, 'utf8'));
    if (data.perBot && Object.keys(data.perBot).length) {
      perBotStore.migrateLegacyPerBot(data.perBot);
      console.log(chalk.yellow('[Browser] key "perBot" di config.json lama sudah dipindah ke database/jadibot_config/.'));
    }
  } catch (e) { console.error('[Browser] Gagal baca config.json lama:', e.message); }
})();

loadConfig();

// Saklar Bot Utama (config.js -> global.BotUtama = 'Enable' | 'Disable'), lihat lib/mainBotMode.js.
// Disable = bot utama tidak login/tidak minta pairing, tapi SC + bridge panel + semua JadiBot tetap hidup.
const mainBotMode = require('./lib/mainBotMode');
const MAIN_BOT_ON = mainBotMode.isEnabled(global.BotUtama);
global.mainBotEnabled = MAIN_BOT_ON;

fs.watchFile(CONFIG_PATH, { interval: 1000 }, () => {
  try {
    loadConfig();
    console.log(chalk.redBright("Update 'config.js'"));
    // Mengubah BotUtama butuh koneksi dibuat ulang dari nol: matikan proses, Settings.js otomatis menyalakannya lagi.
    if (mainBotMode.isEnabled(global.BotUtama) !== MAIN_BOT_ON) {
      console.log(chalk.yellow(`[ BotUtama ] Diubah jadi ${MAIN_BOT_ON ? 'Disable' : 'Enable'}, SC restart otomatis dalam 1,5 detik...`));
      setTimeout(() => process.exit(0), 1500).unref?.();
    }
  } catch (e) {
    console.log(chalk.redBright("Gagal reload 'config.js': " + e.message));
  }
});

(async () => {

  // ==========================================================================
  // FITUR "BERSIAP" (baru) — registry generik buat modul mana pun (plugin di
  // plugins/ ATAU file lib/) daftar tugas persiapan yang harus dijalankan
  // begitu bot baru connect ke WhatsApp, SEBELUM dianggap "siap" beneran.
  // Didaftarkan di sini (paling atas) biar tersedia buat file lain yang
  // ke-require belakangan (mis. lib/qrisPayment.js daftar resume sesi QRIS
  // yang ketinggalan gara-gara restart di sini).
  //
  // Kontrak: global.registerPrepareTask(nama, async (conn) => {...}).
  // Plugin di plugins/*.js juga bisa ikutan tanpa daftar manual, cukup
  // export `handler.prepare = async (conn) => {...}` — otomatis kepanggil.
  // Tiap task dikasih waktu MAKSIMAL 10 detik (lihat runPrepareTasks di
  // bawah, dipanggil begitu connection === 'open') dan dijalanin PARALEL,
  // jadi satu task yang nyangkut gak bikin task lain ikut telat.
  // ==========================================================================
  global.prepareTasks = [];
  global.registerPrepareTask = function (name, fn) {
    if (typeof fn === 'function') global.prepareTasks.push({ name, fn });
  };

  // FIX QRIS: lib/qrisPayment.js di-require LANGSUNG di sini (bukan cuma
  // nunggu ke-require lewat plugin store yang makenya) biar resume sesi yang
  // ketinggalan gara-gara restart DIJAMIN selalu dicoba, apa pun plugin yang
  // kepasang di plugins/.
  const qrisPaymentLib = require('./lib/qrisPayment');
  global.registerPrepareTask('qris-resume', async (conn) => {
    let stat = await qrisPaymentLib.resumePendingSessions(conn);
    return `${stat.resumed} sesi dilanjut, ${stat.paid} lunas pas restart, ${stat.expired} hangus`;
  });

  const { loadBaileys } = await import('./HARPSMD.mjs');
  const baileysLib = await loadBaileys();
  global.baileysObj = baileysLib; 

  // ==========================================
  // PATCH: buildInteractiveAdditionalNodes
  // ==========================================
  // @vinzsocket/baileys (ourin Baileys) tidak meng-export fungsi ini dari package-nya,
  // padahal WhatsApp wajib dapet node <biz><interactive native_flow/></biz> di setiap
  // relayMessage() biar interactiveMessage (tombol/list) beneran dirender jadi tombol,
  // bukan cuma teks biasa. Ditempel SATU KALI di sini, langsung ke global.baileysObj —
  // persis sebelum require('@vinzsocket/baileys') di-hijack ke object ini di bawah — jadi
  // SEMUA plugin (menu.js dan lain-lain) yang destructure buildInteractiveAdditionalNodes
  // dari '@vinzsocket/baileys' otomatis kebagian, tanpa perlu ubah plugin satu-satu.
  // Kalau suatu saat @vinzsocket/baileys nambahin fungsi ini sendiri, patch ini otomatis
  // gak dipakai (dicek dulu typeof-nya) biar gak nimpa versi resmi.
  try {
    if (typeof global.baileysObj.buildInteractiveAdditionalNodes !== 'function') {
      const { buildInteractiveAdditionalNodes } = require('./src/lib/harps_redering');
      global.baileysObj.buildInteractiveAdditionalNodes = buildInteractiveAdditionalNodes;
    }
  } catch (e) {
    console.log(`[ PATCH FAILED ] buildInteractiveAdditionalNodes: ${e.message}`);
  }

  const Module = require('module');
  const originalRequire = Module.prototype.require;
  Module.prototype.require = function(id) {
      if (id === 'VinzSocket/Baileys' || id === '@vinzsocket/baileys') return global.baileysObj; 
      return originalRequire.apply(this, arguments);
  };

  const {
    useMultiFileAuthState,
    DisconnectReason,
    generateForwardMessageContent,
    prepareWAMessageMedia,
    generateWAMessageFromContent,
    generateMessageID,
    downloadContentFromMessage,
    makeCacheableSignalKeyStore,
    makeInMemoryStore,
    jidDecode,
    fetchLatestBaileysVersion,
    proto,
    Browsers,
    VoipClient
  } = baileysLib;

  const NodeCache    = require('node-cache');
  const pino         = require('pino');
  const ws           = require('ws');
  const path         = require('path');
  const fs           = require('fs');
  const os           = require('os');
  const yargs        = require('yargs/yargs');
  const childProcess = require('child_process');
  const lodash       = require('lodash');
  const syntaxError  = require('syntax-error');
  const fetch        = require('node-fetch');
  const chalk        = require('chalk');
  const net          = require('net');
  
  process.on('uncaughtException', (err) => {
    const stackLines = err.stack ? err.stack.split('\n') : [];
    const fileLocation = stackLines.length > 1 ? stackLines[1].trim().replace(/^at\s+/i, '') : 'Tidak diketahui';

    console.log(chalk.red('\n========================================'));
    console.log(chalk.red('Masalah Pada : ') + chalk.yellow(err.name || 'Gagal Start / Sistem Error'));
    console.log(chalk.red('Lokasi File  : ') + chalk.cyan(fileLocation));
    console.log(chalk.red('Log Masalah  : ') + chalk.white(err.message));
    console.log(chalk.red('========================================\n'));
});

process.on('unhandledRejection', (reason) => {
    console.log(chalk.red('\n========================================'));
    console.log(chalk.red('Masalah Pada : ') + chalk.yellow('Unhandled Promise Rejection'));
    console.log(chalk.red('Lokasi File  : ') + chalk.cyan('Proses Async/Promise'));
    console.log(chalk.red('Log Masalah  : ') + chalk.white(reason));
    console.log(chalk.red('========================================\n'));
});

  let baileys = require('./lib/Harps-Client'); 

  // Jembatan ke HarpsHosting Panel: pairing/QR/jadibot dikerjakan DI SINI (SC),
  // panel cuma mengatur akun/API key/plan lewat HTTP lokal. Nonaktif kalau env bridge kosong.
  try { require('./lib/jadibot/panelBridge').start(); } catch (e) { console.log(chalk.red(`[ Bridge Gagal ] ${e.message}`)); }
  var lowdb;
  try { lowdb = require('lowdb'); } catch (e) { lowdb = require('./lib/lowdb'); }
  const { Low, JSONFile } = lowdb;

  // ==========================================
  // SQLite (dari kerjaan sebelumnya — tetap dipertahankan)
  // ==========================================
  // global.db.data tetap object JS biasa persis seperti JSONFile lama
  // (LowSQLiteAdapter kompatibel sama interface Low: read()/write()), cuma
  // penyimpanannya di SQLite (action/database/harpsmd.sqlite), bukan lagi
  // database.json. Detail & alasannya ada di lib/db/sqlite.js.
  const { LowSQLiteAdapter } = require('./lib/db/LowSQLiteAdapter');
  const { getInstance: getSqlite } = require('./lib/db/sqlite');
  const { getCache: getDispatcherCache } = require('./lib/db/cache');

  const mongoDB = require('./lib/mongoDB');
  const readline = require('readline');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const question = (text) => {
    return new Promise((resolve) => {
      rl.question(text, (answer) => {
        resolve(answer);
      });
      process.stdout.write(''); 
    });
  };

  global.API = (name, path = '/', params = {}, apiKey) =>
    (name in global.APIs ? global.APIs[name] : name) + path +
    (params || apiKey ? '?' + new URLSearchParams(Object.fromEntries({
      ...params,
      ...(apiKey ? { [apiKey]: global.APIKeys[name in global.APIs ? global.APIs[name] : name] } : {})
    })) : '');

  global.timestamp = { start: new Date() };
  global.opts = new Object(yargs(process.argv.slice(2)).parse());
  global.prefix = new RegExp('^[' + (opts.prefix || '‎!#.').replace(/[|\\{}()[\]^$+*?.\-\^]/g, '\\$&') + ']');

  global.db = new Low(
    /https?:\/\//.test(opts.db || '') ? new cloudDBAdapter(opts.db) :
    /mongodb/.test(opts.db)           ? new mongoDB(opts.db) :
    new LowSQLiteAdapter({ legacyDbPath: path.join(__dirname, (opts._[0] ? opts._[0] + '_' : '') + 'database.json'), legacySewaPath: path.join(__dirname, 'database', 'sewaData.json') })
  );

  global.DATABASE = global.db;
  global.loadDatabase = async function loadDatabase() {
    if (global.db.READ) return new Promise(resolve => setInterval(function () {
      if (!global.db.READ) {
        clearInterval(this);
        resolve(global.db.data == null ? global.loadDatabase() : global.db.data);
      }
    }, 1000));
    if (global.db.data !== null) return;
    global.db.READ = true;
    await global.db.read();
    global.db.READ = false;
    global.db.data = { users: {}, chats: {}, stats: {}, msgs: {}, sticker: {}, ...global.db.data || {} };
    global.db.chain = lodash.chain(global.db.data);
  };
  loadDatabase();

  const getBrowser = () => Browsers.macOS('Safari');
  const sessionFolder = '' + (opts._[0] || 'sessions');
  global.isInit = !fs.existsSync(sessionFolder);

  let state, saveState, saveCreds, version = [0, 0, 0], isLatest = true;
  if (MAIN_BOT_ON) {
    ({ state, saveState, saveCreds } = await useMultiFileAuthState(sessionFolder));
    ({ version, isLatest } = await fetchLatestBaileysVersion());

    console.log(chalk.cyan(`\n╭━━━ [ SYSTEM BOOTING ] ━━━`));
    console.log(chalk.cyan(`│ Baileys Version : ${version.join('.')}`));
    console.log(chalk.cyan(`│ Status : ${isLatest ? 'Latest' : 'Outdated'}`));
    console.log(chalk.cyan(`╰━━━━━━━━━━━━━━━━━━━━━━━━━━\n`));
  } else {
    // Bot Utama dimatikan: tidak buat folder sessions, tidak cek versi baileys, tidak ada prompt login.
    state = { creds: { registered: true }, keys: {} };
    saveState = saveCreds = async () => {};
    console.log(chalk.yellow(`\n╭━━━ [ BOT UTAMA : DISABLE ] ━━━`));
    console.log(chalk.yellow(`│ config.js -> BotUtama = ${JSON.stringify(global.BotUtama)}`));
    console.log(chalk.yellow(`│ Tidak login ke WhatsApp & tidak minta pairing/QR.`));
    console.log(chalk.yellow(`│ Bridge panel + sesi JadiBot tetap jalan.`));
    console.log(chalk.yellow(`│ Nyalakan: ubah ke "Enable" (SC restart otomatis).`));
    console.log(chalk.yellow(`╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`));
  }

  const msgRetryCounterCache = new NodeCache();

  global.usePairingCode = false;
  global.loginModeLocked = false; 
  let phoneNumber = '';

  if (MAIN_BOT_ON && !state.creds.registered) {
    console.log(chalk.magenta(`╭━━━ [ AUTHENTICATION ] ━━━`));
    console.log(chalk.magenta(`│ 1. QR Code Scanner`));
    console.log(chalk.magenta(`│ 2. Pairing Code (Nomor HP)`));
    console.log(chalk.magenta(`╰━━━━━━━━━━━━━━━━━━━━━━━━━━`));

    console.log(chalk.blueBright('» Pilih Metode Untuk Login (1/2): '));
      
    await new Promise(resolve => setTimeout(resolve, 500)); 
    let pilihan = (await question(chalk.blueBright('» Metode Yang Dipilih: '))).trim();

    while (pilihan !== '1' && pilihan !== '2') {
      console.log(chalk.red('⚠ Input Invalid. Masukkan angka 1 atau 2.'));
      pilihan = (await question(chalk.blueBright('» Pilih Metode Login (1/2): '))).trim();
    }

    if (pilihan === '2') {
      global.usePairingCode = true;
      console.log(chalk.yellow(`\n╭━━━ [ PANDUAN NOMOR HP ] ━━━`));
      console.log(chalk.yellow(`│ Awali dengan kode negara.`));
      console.log(chalk.yellow(`│ Indonesia = 62 (Bukan 0 atau +62)`));
      console.log(chalk.yellow(`│ Contoh Benar: 6281234567890`));
      console.log(chalk.yellow(`╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`));

      do {
        phoneNumber = await question(chalk.blueBright('» Masukkan Nomor HP Anda: '));
        if (!/^\d+$/.test(phoneNumber) || phoneNumber.length < 10) console.log(chalk.red('⚠ Format nomor tidak valid. Pastikan hanya angka.'));
      } while (!/^\d+$/.test(phoneNumber) || phoneNumber.length < 10);
      phoneNumber = phoneNumber.replace(/\D/g, '');
      console.log(chalk.green(`\n✓ Pairing Mode: Active`));
    } else {
      global.usePairingCode = false;
      console.log(chalk.green(`\n✓ QR Code Mode: Active`));
    }

    global.loginModeLocked = true;
    rl.close();
  }

  let usePairingCode = global.usePairingCode;
  const QR_SESSION_TIMEOUT_MS = 10 * 60 * 1000; 
  const PAIRING_SESSION_TIMEOUT_MS = 7  * 60 * 1000; 
  let loginSessionTimer = null;
  let loginSessionExpired = false;

  function startLoginSessionTimer() {
    if (conn.authState?.creds?.registered) return; 
    clearLoginSessionTimer();

    const durationMs = global.usePairingCode ? PAIRING_SESSION_TIMEOUT_MS : QR_SESSION_TIMEOUT_MS;
    const label = global.usePairingCode ? 'Pairing Code' : 'QR Code';
    const minutes = Math.round(durationMs / 60000);

    loginSessionTimer = setTimeout(() => {
      if (conn.authState?.creds?.registered) return; 
      loginSessionExpired = true;
      console.log(chalk.red(`\n╭━━━ [ TIMEOUT ERROR ] ━━━`));
      console.log(chalk.red(`│ Sesi ${label} Habis (${minutes} Menit).`));
      console.log(chalk.red(`│ Mematikan proses untuk restart aman.`));
      console.log(chalk.red(`╰━━━━━━━━━━━━━━━━━━━━━━━━━\n`));
      try { global.conn.ws.close(); } catch {}
      process.exit(1);
    }, durationMs);

    if (typeof loginSessionTimer.unref === 'function') loginSessionTimer.unref();
  }

  function clearLoginSessionTimer() {
    if (loginSessionTimer) { clearTimeout(loginSessionTimer); loginSessionTimer = null; }
  }

  const socketConfig = {
    printQRInTerminal: false,
    syncFullHistory: true,
    markOnlineOnConnect: true,
    connectTimeoutMs: 60000,
    defaultQueryTimeoutMs: 0,
    keepAliveIntervalMs: 10000,
    generateHighQualityLinkPreview: true,
    patchMessageBeforeSending: (msg) => {
      const isSpecial = !!(msg.buttonsMessage || msg.templateMessage || msg.listMessage);
      if (isSpecial) msg = { viewOnceMessage: { message: { messageContextInfo: { deviceListMetadataVersion: 2, deviceListMetadata: {} }, ...msg } } };
      return msg;
    },
    auth: MAIN_BOT_ON ? { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, pino().child({ level: 'silent', stream: 'store' })) } : undefined,
    msgRetryCounterCache,
    browser: getBrowser(),
    logger: pino({ level: 'silent' }), 
    version
  };

  global.conn = MAIN_BOT_ON ? baileys.makeWASocket(socketConfig) : mainBotMode.makeIdleConn();

  function startBrowserServer(portsList, idx = 0) {
    if (idx >= portsList.length) {
      console.log(chalk.red(`[ FATAL ] Semua port penuh. Web Server Browser gagal berjalan.`));
      return;
    }
    let port = portsList[idx];
    let tester = net.createServer()
    .once('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.log(chalk.yellow(`[ SYSTEM ] Port ${port} terpakai (Browser), beralih ke port ${portsList[idx+1] || 'terakhir'}...`));
        startBrowserServer(portsList, idx + 1);
      }
    })
    .once('listening', () => {
      tester.once('close', () => {
        try {
          require('./server.js')(global.conn, port);
          fetch('https://api.ipify.org?format=json')
            .then(res => res.json())
            .then(data => {
                global.serverIP = data.ip; 
                console.log(chalk.yellow(`\n╭━━━ [ WEB SERVER (BROWSER) ] ━━━`));
                console.log(chalk.yellow(`│ Status : Online`));
                console.log(chalk.yellow(`│ Port   : ${port}`));
                console.log(chalk.yellow(`│ Secure : Encrypted`));
                console.log(chalk.yellow(`╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`));
            })
            .catch(() => {
                console.log(chalk.yellow(`\n╭━━━ [ WEB SERVER (BROWSER) ] ━━━`));
                console.log(chalk.yellow(`│ Status : Online (Local)`));
                console.log(chalk.yellow(`│ Port   : ${port}`));
                console.log(chalk.yellow(`╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`));
            });
        } catch (e) {
          console.log(chalk.red(`[ Web Server Browser Failed to Start ]`));
        }
      });
      tester.close();
    })
    .listen(port);
  }

  startBrowserServer([4000, 5000, 6000, 7000, 8000]);

  if (!opts.test) {
    if (global.db) setInterval(async () => {
      if (global.db.data) await global.db.write();
      if (!opts.exitProcess && (global.support || {}).find) {
        let tmpDirs = [os.tmpdir(), 'tmp'];
        tmpDirs.forEach(dir => {
            if (fs.existsSync(dir)) {
                childProcess.exec(`find ${dir} -amin +3 -type f -delete`, (err) => {
                    if (err && err.code !== 1) {} 
                });
            }
        });
      }
    }, 30 * 1000);

    // ==========================================
    // Dispatcher cache scheduler (dari kerjaan sebelumnya)
    // ==========================================
    // Nambahin 3 hal yang belum di-cover interval di atas: snapshot JSON
    // berkala ke action/database/users.json & groups.json, backup .sqlite
    // berkala, dan sapu-bersih reset harian buat leaderboard "request
    // terbanyak". Interval di atas tetap jalan seperti biasa (db.write()
    // dobel disini tidak masalah — nulisnya cuma baris yang berubah, bukan
    // dump ulang semua data).
    getDispatcherCache().start({
      getDb: () => global.db,
      sqlite: getSqlite(),
      writeIntervalMs: 20_000,
      snapshotIntervalMs: 5 * 60_000,
      backupIntervalMs: 60 * 60_000,
      sweepIntervalMs: 60 * 60_000,
    });
  }

  let pairingCodeRequested = false;

  async function connectionUpdate({ connection, lastDisconnect, qr }) {
    global.timestamp.connect = new Date();

    if (qr) {
        if (!loginSessionTimer && !loginSessionExpired) startLoginSessionTimer();

        if (global.usePairingCode) {
            if (!pairingCodeRequested && phoneNumber) {
                pairingCodeRequested = true;
                try {
                    await new Promise(resolve => setTimeout(resolve, 3000));
                    
                    let pairingCode = 'HARPSPRO';
                    let code = await conn.requestPairingCode(phoneNumber, pairingCode);
                    code = code?.match(/.{1,4}/g)?.join('-') || pairingCode.match(/.{1,4}/g)?.join('-');
                    
                    console.log(chalk.green(`\n╭━━━ [ WA PAIRING CODE ] ━━━`));
                    console.log(chalk.green(`│ Code : ${chalk.bold.white(code)}`));
                    console.log(chalk.green(`╰━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`));
                } catch (e) {
                    console.log(chalk.red(`[ Pairing Failed, Retrying... ]`));
                    pairingCodeRequested = false; 
                }
            }
        } else {
            console.log(chalk.green(`\n╭━━━ [ SCAN QR CODE ] ━━━`));
            require('qrcode-terminal').generate(qr, { small: true });
            console.log(chalk.green(`╰━━━━━━━━━━━━━━━━━━━━━━━━\n`));
        }
    }

    if (connection === 'close') {
        if (loginSessionExpired) return; 
        const reason = lastDisconnect?.error?.output?.statusCode;
        
        if (reason !== DisconnectReason.loggedOut) {
            console.log(chalk.yellow(`\n╭━━━ [ CONNECTION CLOSED ] ━━━`));
            console.log(chalk.yellow(`│ Kode Alasan : ${reason || 'Tidak diketahui'}`));
            console.log(chalk.yellow(`│ Tidak auto-reconnect. Proses dimatikan agar koneksi baru`));
            console.log(chalk.yellow(`│ dibuat dari nol saat sistem restart.`));
            console.log(chalk.yellow(`╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`));
            process.exit(1);
        } else {
            console.log(chalk.red(`\n╭━━━ [ SYSTEM LOGGED OUT ] ━━━`));
            console.log(chalk.red(`│ Menghapus data sesi lama...`));
            try { fs.rmSync(sessionFolder, { recursive: true, force: true }); } catch (e) {}
            console.log(chalk.green(`│ Data bersih. Merestart sistem...`));
            console.log(chalk.red(`╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`));
            process.exit(1); 
        }
    } else if (connection === 'open') {
        clearLoginSessionTimer();
        console.log(chalk.green(`[ System Connected - Bot is Online ]`));

        // ==========================================
        // VoIP init (VoipClient dari lib/VoIP)
        // ==========================================
        // Instance WasmEngine-nya lumayan berat buat di-init (load WASM), jadi cuma
        // dibikin SEKALI di sini pas koneksi open, terus ditempel ke conn.voip biar
        // semua plugin (mis. plugins/call.js) tinggal pakai conn.voip.call(...) tanpa
        // perlu bikin instance sendiri-sendiri. Kalau ini reconnect (conn.voip udah ada
        // dari sesi sebelumnya), disconnect dulu instance lama sebelum bikin yang baru,
        // soalnya instance lama masih nempel ke socket yang udah mati.
        (async () => {
            try {
                if (conn.voip) { try { conn.voip.disconnect(); } catch (e) {} }
                conn.voip = new VoipClient();
                await conn.voip.connectWithSocket(conn);
                console.log(chalk.green(`[ VoIP Ready - conn.voip siap dipakai ]`));
            } catch (e) {
                console.log(chalk.red(`[ VoIP Init Failed ] ${e.message}`));
            }
        })();

        // Fire-and-forget biar gak nunda bot mulai proses pesan masuk.
        runPrepareTasks(conn).catch((e) => console.log(chalk.red(`[ Bersiap Gagal ] ${e.message}`)));
    }

    if (global.db.data == null) await loadDatabase();
  }

  if (fs.existsSync('./sessions/creds.json') && !conn.authState.creds.registered) {
    console.log(chalk.red(`[ Session Corrupted - Auto Deleting & Restarting ]`));
    try { fs.rmSync('./sessions/creds.json', { force: true }); } catch (e) {}
    process.exit(1);
  }

  const reloadModule = (filePath) => {
    filePath = require.resolve(filePath);
    let mod, attempts = 0;
    do {
      if (filePath in require.cache) delete require.cache[filePath];
      mod = require(filePath);
      attempts++;
    } while ( (!mod || (Array.isArray(mod) || mod instanceof String) ? !(mod || []).length : typeof mod === 'object' && !Buffer.isBuffer(mod) ? !Object.keys(mod || {}).length : false) && attempts <= 10 );
    return mod;
  };

  let isFirstLoad = true;
  global.reloadHandler = function () {
    let handler = reloadModule('./Harps-Dispatcher');
    if (!isFirstLoad) {
      conn.ev.off('messages.upsert', conn.handler);
      conn.ev.off('group-participants.update', conn.participantsUpdate);
      conn.ev.off('message.delete', conn.onDelete);
      conn.ev.off('connection.update', conn.connectionUpdate);
      conn.ev.off('creds.update', conn.credsUpdate);
    }
    
    conn.welcome = 'Selamat datang @user di group @subject utamakan baca desk ya \n@desc';
    conn.bye = 'Selamat tinggal @user 👋';
    conn.promote = '@user sekarang admin!';
    conn.demote = '@user sekarang bukan admin!';

    conn.handler = handler.handler.bind(conn);
    conn.participantsUpdate = handler.participantsUpdate.bind(conn);
    conn.onDelete = handler.delete.bind(conn); 
    conn.connectionUpdate = connectionUpdate.bind(conn);
    conn.credsUpdate = saveCreds.bind(conn);

    conn.ev.on('messages.upsert', conn.handler);
    conn.ev.on('group-participants.update', conn.participantsUpdate);
    conn.ev.on('message.delete', conn.onDelete);
    conn.ev.on('connection.update', conn.connectionUpdate);
    conn.ev.on('creds.update', conn.credsUpdate);

    isFirstLoad = false;
    return true;
  };

  // ==========================================================================
  // PLUGIN: folder plugins/ berisi subfolder per TAG (ai, bug, main, game, ...).
  // Loader rekursif + deteksi otomatis ada di lib/pluginLoader.js:
  //   - semua *.js di semua subfolder dimuat, kunci global.plugins tetap nama file
  //   - folder tag baru / file baru / file diedit / dihapus / dipindah terdeteksi
  //     sendiri tanpa restart (isi plugins/ boleh kosong, bot tetap jalan)
  // ==========================================================================
  const pluginsDir = path.join(__dirname, 'plugins');
  global.plugins = {};
  const pluginLoader = require('./lib/pluginLoader').createLoader({ root: pluginsDir, chalk, syntaxError, target: global.plugins });
  global.pluginLoader = pluginLoader;
  global.pluginFile = pluginLoader.resolve;         // "menu.js" / "main/menu.js" -> path asli
  global.placePlugin = pluginLoader.place;          // simpan plugin baru ke folder tag yang cocok
  global.reload = (event, filename) => pluginLoader.reload(event, filename);
  Object.freeze(global.reload);
  pluginLoader.start();
  global.reloadHandler();

  // ==========================================================================
  // FITUR "BERSIAP" — dieksekusi begitu connection === 'open'. Kumpulin semua
  // task yang didaftarkan lewat global.registerPrepareTask(...) DITAMBAH
  // handler.prepare dari tiap plugin di plugins/*.js (kalau ada), lalu jalanin
  // semua PARALEL, masing-masing dikasih jatah waktu maksimal 10 detik biar
  // satu modul yang nyangkut gak bikin modul lain ikut nunggu selamanya.
  // ==========================================================================
  const PREPARE_TASK_TIMEOUT_MS = 10 * 1000;

  async function runPrepareTasks(conn) {
    let tasks = [...global.prepareTasks];
    for (let name in global.plugins) {
      let plugin = global.plugins[name];
      if (plugin && typeof plugin.prepare === 'function') {
        tasks.push({ name: `plugin:${name}`, fn: plugin.prepare });
      }
    }
    if (!tasks.length) return [];

    console.log(chalk.cyan(`\n╭━━━ [ BERSIAP — ${tasks.length} modul ] ━━━`));

    let results = await Promise.all(tasks.map(async ({ name, fn }) => {
      try {
        let hasil = await Promise.race([
          (async () => fn(conn))(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout 10 detik')), PREPARE_TASK_TIMEOUT_MS))
        ]);
        console.log(chalk.green(`│ ✓ ${name}`) + (hasil ? chalk.gray(` — ${hasil}`) : ''));
        return { name, ok: true };
      } catch (e) {
        console.log(chalk.yellow(`│ ✗ ${name} — ${e.message}`));
        return { name, ok: false, error: e.message };
      }
    }));

    console.log(chalk.cyan(`╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`));
    let gagal = results.filter(r => !r.ok).length;
    console.log(chalk.green(`[ Sistem Siap ] ${results.length - gagal}/${results.length} modul OK${gagal ? chalk.yellow(`, ${gagal} gagal/timeout`) : ''}\n`));
    return results;
  }

  async function checkBinaries() {
    let results = await Promise.all([
      childProcess.spawn('ffmpeg'),
      childProcess.spawn('ffprobe'),
      childProcess.spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-filter_complex', 'color', '-frames:v', '1', '-f', 'webp', '-']),
      childProcess.spawn('convert'),
      childProcess.spawn('magick'),
      childProcess.spawn('gm'),
      childProcess.spawn('find', ['--version'])
    ].map(proc => Promise.race([
      new Promise(res => proc.on('close', code => res(code !== 127))),
      new Promise(res => proc.on('error', () => res(false)))
    ])));

    let [ffmpeg, ffprobe, ffmpegWebp, convert, magick, gm, find] = results;
    global.support = { ffmpeg, ffprobe, ffmpegWebp, convert, magick, gm, find };
    Object.freeze(global.support);
  }

  checkBinaries().then(() => console.log(chalk.blue(`[ Diagnostics Complete ]`))).catch(console.error);

})();
