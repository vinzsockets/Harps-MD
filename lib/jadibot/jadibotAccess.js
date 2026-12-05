const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CONFIG_PATH = path.join(__dirname, 'jadibot.config.json');

const FILE_CONFIG = (() => {
    try {
        if (fs.existsSync(CONFIG_PATH)) return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    } catch (e) {
        console.error('[Jadibot Config] Gagal membaca config:', e.message);
    }
    return {};
})();

const DB_DEFAULT = {
    version: 1,
    bots: {},
    trials: {}
};

const DEFAULTS = {
    // Trial sekarang TANPA batas waktu (tidak ada masa aktif jam/hari) — dibatasi lewat kuota token HARIAN
    // yang reset otomatis tiap 24 jam (lihat applyTrialDailyReset). TRIAL_DURATION_HOURS masih dibaca untuk
    // kompatibilitas field lama, tapi tidak lagi dipakai untuk memutus sesi.
    TRIAL_DURATION_HOURS: Number(process.env.JADIBOT_TRIAL_HOURS || FILE_CONFIG.trial?.durationHours || 1),
    TRIAL_TOKENS: Number(process.env.JADIBOT_TRIAL_TOKENS || FILE_CONFIG.trial?.tokens || 20), // kuota token trial PER HARI
    PREMIUM_TOKENS: Number(process.env.JADIBOT_PREMIUM_TOKENS || FILE_CONFIG.premium?.tokens || 1000),
    TRIAL_ALLOWED_TAGS: Array.isArray(FILE_CONFIG.trial?.allowedTags)
        ? FILE_CONFIG.trial.allowedTags.map(String).map(x => x.toLowerCase())
        : ['group', 'search', 'downloader', 'download', 'voice', 'main'],
    PREMIUM_BLOCKED_TAGS: Array.isArray(FILE_CONFIG.premium?.blockedTags)
        ? FILE_CONFIG.premium.blockedTags.map(String).map(x => x.toLowerCase())
        : ['bug', 'github', 'game'],
    TOKEN_COST_PER_COMMAND: Number(process.env.JADIBOT_TOKEN_COST || FILE_CONFIG.token?.costPerCommand || 1)
};

DEFAULTS.TRIAL_DURATION_MS = DEFAULTS.TRIAL_DURATION_HOURS * 60 * 60 * 1000;
const TRIAL_DAILY_RESET_MS = 24 * 60 * 60 * 1000; // kuota token trial reset tiap 24 jam, bukan sekali habis

/** Reset saldo token trial ke DEFAULTS.TRIAL_TOKENS kalau sudah lewat jadwal reset harian. Mutasi `bot` in place. */
function applyTrialDailyReset(bot) {
    if (!bot || bot.type !== 'trial') return false;
    const next = bot.nextTokenReset ? Date.parse(bot.nextTokenReset) : 0;
    if (next && Date.now() < next) return false;
    bot.tokenBalance = DEFAULTS.TRIAL_TOKENS;
    bot.nextTokenReset = new Date(Date.now() + TRIAL_DAILY_RESET_MS).toISOString();
    return true;
}

function ensureDir(file) {
    const dir = path.dirname(file);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function createDatabase(dbPath) {
    ensureDir(dbPath);
    if (!fs.existsSync(dbPath)) {
        fs.writeFileSync(dbPath, JSON.stringify(DB_DEFAULT, null, 2));
    }
}

function readDb(dbPath) {
    createDatabase(dbPath);
    try {
        const data = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
        data.bots ||= {};
        data.trials ||= {};
        data.version ||= 1;
        return data;
    } catch {
        return JSON.parse(JSON.stringify(DB_DEFAULT));
    }
}

function writeDb(dbPath, data) {
    ensureDir(dbPath);
    const tmp = `${dbPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, dbPath);
}

function normalizeNumber(value) {
    return String(value || '').replace(/\D/g, '');
}

function makeInternalToken() {
    return crypto.randomBytes(24).toString('hex');
}

function getBot(db, number) {
    return db?.bots?.[normalizeNumber(number)] || null;
}

function upsertBot(db, number, patch) {
    const id = normalizeNumber(number);
    db.bots ||= {};
    db.bots[id] = {
        ...(db.bots[id] || {}),
        ...patch,
        id,
        number: id
    };
    return db.bots[id];
}

function isTrialUsed(db, owner) {
    return Boolean(db?.trials?.[owner]);
}

function markTrialUsed(db, owner, number) {
    db.trials ||= {};
    db.trials[owner] = {
        number: normalizeNumber(number),
        usedAt: new Date().toISOString()
    };
    return db.trials[owner];
}

function getTags(plugin) {
    if (!plugin) return [];
    return (Array.isArray(plugin.tags) ? plugin.tags : [plugin.tags])
        .filter(Boolean)
        .map(x => String(x).toLowerCase());
}

function getCommands(plugin) {
    if (!plugin) return [];
    if (Array.isArray(plugin.help)) return plugin.help.map(String).map(x => x.toLowerCase());
    if (typeof plugin.help === 'string') return [plugin.help.toLowerCase()];
    return [];
}

function commandMatches(definition, command) {
    if (!definition) return false;
    const cmd = String(command || '').toLowerCase();

    if (typeof definition === 'string') {
        return definition.toLowerCase() === cmd;
    }
    if (Array.isArray(definition)) {
        return definition.some(x => commandMatches(x, cmd));
    }
    if (definition instanceof RegExp) {
        definition.lastIndex = 0;
        return definition.test(cmd);
    }
    return false;
}

function findPlugin(command) {
    const plugins = global.plugins || {};
    for (const plugin of Object.values(plugins)) {
        if (!plugin || plugin.disabled) continue;
        // Plugin customPrefix dengan command regex kosong (mis. exec "> " dan exec2 "$ ") dipicu oleh teks,
        // bukan kata command, dan regex-nya cocok ke SEMUA kata. Lewati supaya tidak salah tangkap.
        if (plugin.customPrefix && commandMatches(plugin.command, '')) continue;

        if (commandMatches(plugin.command, command)) return plugin;

        // Be tolerant of plugins that only declare help.
        if (getCommands(plugin).includes(String(command).toLowerCase())) return plugin;
    }
    return null;
}

function extractText(message) {
    if (!message) return '';
    if (message.conversation) return message.conversation;
    if (message.extendedTextMessage?.text) return message.extendedTextMessage.text;
    if (message.imageMessage?.caption) return message.imageMessage.caption;
    if (message.videoMessage?.caption) return message.videoMessage.caption;
    if (message.documentMessage?.caption) return message.documentMessage.caption;
    if (message.buttonsResponseMessage?.selectedButtonId) return message.buttonsResponseMessage.selectedButtonId;
    if (message.listResponseMessage?.singleSelectReply?.selectedRowId) {
        return message.listResponseMessage.singleSelectReply.selectedRowId;
    }
    if (message.templateButtonReplyMessage?.selectedId) {
        return message.templateButtonReplyMessage.selectedId;
    }

    // Native Flow response. Some Baileys forks put the selected command
    // inside paramsJson. Only accept plain text-like command IDs.
    const native = message.interactiveResponseMessage?.nativeFlowResponseMessage;
    if (native?.paramsJson) {
        try {
            const obj = JSON.parse(native.paramsJson);
            return obj.id || obj.command || obj.selectedId || '';
        } catch {}
    }
    return '';
}

function getPrefixAndCommand(text) {
    const value = String(text || '').trim();
    if (!value) return null;

    // Gunakan prefix global jika tersedia, tetapi fallback ke prefix bot umum.
    const globalPrefix = global.prefix instanceof RegExp ? global.prefix : /^[!#.]/;
    const match = value.match(globalPrefix);
    if (!match) return null;

    const prefix = match[0];
    const body = value.slice(prefix.length).trim();
    if (!body) return null;

    const parts = body.split(/\s+/);
    return {
        prefix,
        command: String(parts.shift() || '').toLowerCase(),
        args: parts
    };
}

/**
 * Command yang DIBLOKIR TOTAL untuk Jadibot (trial maupun premium), apa pun tag/menunya.
 * Cara menandai: `handler.noJadibot = true` di dalam plugin. Dipakai oleh dispatcher (eksekusi),
 * guard jadibot, dan Harps Manager (filter menu), jadi satu flag cukup.
 */
function isBlockedForJadibot(plugin) {
    return Boolean(plugin && plugin.noJadibot === true);
}

function resolveAccess(type, plugin) {
    const tags = getTags(plugin);

    if (!plugin) {
        return { known: false, allowed: true, reason: null };
    }

    // Blokir total (addsewa, exec, restart, dst): menang atas semua aturan lain, termasuk jadibotSystem.
    if (isBlockedForJadibot(plugin)) {
        return {
            known: true,
            allowed: false,
            blocked: true,
            reason: 'Command ini khusus bot utama dan tidak tersedia di Jadibot.'
        };
    }

    if (plugin.jadibotSystem === true) {
        return { known: true, allowed: true, system: true };
    }

    if (type === 'trial') {
        const allowed = tags.some(tag => DEFAULTS.TRIAL_ALLOWED_TAGS.includes(tag));
        return {
            known: true,
            allowed,
            reason: allowed
                ? null
                : `Trial hanya membuka: ${DEFAULTS.TRIAL_ALLOWED_TAGS.join(', ')}.`
        };
    }

    if (type === 'prem') {
        const blocked = tags.some(tag => DEFAULTS.PREMIUM_BLOCKED_TAGS.includes(tag));
        return {
            known: true,
            allowed: !blocked,
            reason: blocked
                ? 'Fitur bug, github, dan game tidak tersedia pada Jadibot Premium.'
                : null
        };
    }

    return { known: true, allowed: false, reason: 'Tipe Jadibot tidak dikenal.' };
}

function consumeToken(db, number, amount = DEFAULTS.TOKEN_COST_PER_COMMAND) {
    const bot = getBot(db, number);
    if (!bot) return { ok: false, balance: 0 };

    const cost = Math.max(0, Number(amount) || 0);
    const balance = Number(bot.tokenBalance || 0);

    if (balance < cost) {
        return { ok: false, balance, cost };
    }

    bot.tokenBalance = balance - cost;
    bot.tokenUsed = Number(bot.tokenUsed || 0) + cost;
    bot.lastTokenUseAt = new Date().toISOString();
    return { ok: true, balance: bot.tokenBalance, cost };
}

function getJadibotInfo(number) {
    const dbPath = path.join(__dirname, '../../database/jadibot.json');
    const db = readDb(dbPath);
    return getBot(db, number);
}

async function guardJadibotMessages(conn, chatUpdate) {
    if (!conn?.jadibot || !chatUpdate?.messages?.length) {
        return { handled: false };
    }

    const type = conn.jadibot.type;
    const number = normalizeNumber(conn.jadibot.number);
    const dbPath = path.join(__dirname, '../../database/jadibot.json');

    // Dispatcher hanya memproses pesan TERAKHIR di batch, jadi guard juga cek pesan itu saja
    // (dulu semua pesan di batch dicek -> token bisa terpotong untuk pesan yang tidak dieksekusi).
    const message = chatUpdate.messages[chatUpdate.messages.length - 1];
    if (!message?.message) return { handled: false };
    if (message.key?.remoteJid === 'status@broadcast') return { handled: false };

    // Balasan yang dikirim bot sendiri lewat Baileys (id 3EB0.../BAE5...) bukan command. Pesan fromMe lain
    // (owner mengetik dari HP nomor bot) tetap command dan WAJIB kena token, kalau tidak jadi celah gratis.
    const mid = String(message.key?.id || '');
    if (message.key?.fromMe && (mid.startsWith('3EB0') || mid.startsWith('BAE5'))) return { handled: false };

    const text = extractText(message.message);
    const parsed = getPrefixAndCommand(text);
    if (!parsed) return { handled: false };

    const plugin = findPlugin(parsed.command);
    if (!plugin) return { handled: false };

    const access = resolveAccess(type, plugin);
    if (!access.allowed) {
        const jid = message.key?.remoteJid;
        if (jid) {
            await conn.sendMessage(jid, {
                text: `❌ *Akses Ditolak*\n\nCommand: ${parsed.command}\n${access.reason || 'Command tidak tersedia untuk paket ini.'}`
            }, { quoted: message }).catch(() => {});
        }
        return { handled: true, blocked: true };
    }

    // Command sistem jadibot (info/token/status) tidak memotong token.
    if (access.system || !access.known) return { handled: false };

    const db = readDb(dbPath);
    const bot = getBot(db, number);
    if (!bot || bot.status !== 'online') return { handled: false };

    // Trial: kuota 20 token, reset otomatis tiap 24 jam.
    if (applyTrialDailyReset(bot)) writeDb(dbPath, db);

    // Sinkronkan saldo runtime jika sesi dibuat sebelum DB diperbarui.
    conn.jadibot.tokenBalance = Number(bot.tokenBalance || 0);

    const result = consumeToken(db, number, DEFAULTS.TOKEN_COST_PER_COMMAND);
    if (!result.ok) {
        const jid = message.key?.remoteJid;
        if (jid) {
            const resetMsg = bot.type === 'trial'
                ? `Kuota trial: *${DEFAULTS.TRIAL_TOKENS} token/hari*, otomatis terisi ulang tiap 24 jam. Atau upgrade ke Premium.`
                : `Premium: ${DEFAULTS.PREMIUM_TOKENS} token.\nSilakan perpanjang/isi paket Jadibot.`;
            await conn.sendMessage(jid, {
                text: `❌ *Token Habis*\n\nSaldo Jadibot: *0 token*.\n${resetMsg}`
            }, { quoted: message }).catch(() => {});
        }
        return { handled: true, blocked: true, reason: 'token' };
    }

    writeDb(dbPath, db);
    conn.jadibot.tokenBalance = result.balance;
    return { handled: false, charged: true, balance: result.balance };
}

// =====================================================================
//  SESSION CORE: pairing code + QR + auto reconnect + resume
//  Dipakai bersama oleh plugin (tools-jadibot / premium-jadibot) DAN
//  jembatan panel (lib/jadibot/panelBridge.js). Satu implementasi, satu perilaku.
//  Socket WA SELALU dibuat lewat Harps-Client.makeWASocket (punya
//  getJid/decodeJid yang dibutuhkan Harps-Dispatcher), bukan raw baileys.
// =====================================================================
const SESSION_ROOT = path.join(__dirname, '../../action/JadiBotSesi');
const DB_PATH = path.join(__dirname, '../../database/jadibot.json');
const LOGIN_TIMEOUT_MS = Number(process.env.JADIBOT_LOGIN_TIMEOUT_MS || 5 * 60 * 1000);
const MAX_QR = Number(process.env.JADIBOT_MAX_QR || 6);
const MAX_RETRY = 5;
const MAX_TIMER = 2 ** 31 - 1;
const ACTIVE = ['starting', 'qr', 'pairing', 'connected'];

const SESSIONS = (global.jadibotSessions ||= new Map());
global.conns = global.conns || [];

const sleep = ms => new Promise(r => setTimeout(r, ms));
const isoOf = ms => (ms ? new Date(ms).toISOString() : null);
const msOf = v => {
    if (v == null || v === '') return null;
    const n = typeof v === 'number' ? v : Date.parse(v);
    return Number.isFinite(n) ? n : null;
};

function sessLog(s, text) {
    s.logs.push(`[${new Date().toLocaleTimeString('id-ID')}] ${text}`);
    if (s.logs.length > 150) s.logs.shift();
    console.log(`[Jadibot ${s.number}] ${text}`);
}

function emit(s, evt) {
    if (typeof s.onEvent !== 'function') return;
    try {
        const r = s.onEvent(evt, sessionView(s));
        if (r && typeof r.catch === 'function') r.catch(e => sessLog(s, `onEvent(${evt}) error: ${e.message}`));
    } catch (e) {
        sessLog(s, `onEvent(${evt}) error: ${e.message}`);
    }
}

function genPairingCode() {
    const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
    let out = '';
    for (let i = 0; i < 8; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
    return out;
}

function baileysLib() {
    // Browser.js menaruh baileys (hasil import ESM) di global.baileysObj
    if (global.baileysObj) return global.baileysObj;
    throw new Error('Baileys belum siap (global.baileysObj kosong). Jalankan lewat Browser.js / Settings.js.');
}

function hasRegisteredCreds(folder) {
    try {
        return Boolean(JSON.parse(fs.readFileSync(path.join(folder, 'creds.json'), 'utf8')).registered);
    } catch {
        return false;
    }
}

function rmFolder(folder) {
    try { fs.rmSync(folder, { recursive: true, force: true }); } catch {}
}

function patchBot(number, fn) {
    try {
        const db = readDb(DB_PATH);
        const bot = getBot(db, number);
        if (!bot) return null;
        fn(bot);
        bot.lastStatusAt = new Date().toISOString();
        upsertBot(db, number, bot);
        writeDb(DB_PATH, db);
        return bot;
    } catch (e) {
        console.error('[Jadibot DB]', e.message);
        return null;
    }
}

function sessionView(s) {
    const bot = getBot(readDb(DB_PATH), s.number);
    return {
        number: s.number,
        status: s.status,
        method: s.method,
        type: s.type,
        owner: s.owner,
        since: s.since || null,
        expiresAt: s.expiresAt || null,
        tokens: bot ? Number(bot.tokenBalance ?? 0) : (s.tokens ?? null),
        tokenUsed: bot ? Number(bot.tokenUsed || 0) : 0,
        qr: s.status === 'qr' ? s.qr : null,
        qrCount: s.qrCount,
        code: s.status === 'pairing' ? s.code : null,
        error: s.error || null,
        retry: s.retry,
        stats: s.stats || { in: 0, cmd: 0, blocked: 0, errors: 0, last: null },
        waName: s.waName || null,
        waPic: s.waPic || null
    };
}

function clearTimers(s) {
    for (const k of Object.keys(s.timers)) {
        clearTimeout(s.timers[k]);
        delete s.timers[k];
    }
}

function dropConn(sock) {
    const i = global.conns.indexOf(sock);
    if (i >= 0) global.conns.splice(i, 1);
}

function killSocket(sock) {
    if (!sock) return;
    dropConn(sock);
    try { sock.end(undefined); } catch {}
    try { sock.ws?.close(); } catch {}
}

async function stopSession(number, { logout = false, remove = false, status = 'stopped', reason = null } = {}) {
    number = normalizeNumber(number);
    const s = SESSIONS.get(number);
    if (!s) return false;
    s.stopped = true;
    clearTimers(s);
    const sock = s.sock;
    s.sock = null;
    if (sock && logout) { try { await sock.logout(); } catch {} }
    killSocket(sock);
    s.status = status;
    s.qr = s.code = null;
    if (reason) s.error = reason;
    patchBot(number, b => { b.status = status === 'stopped' ? 'stopped' : status; b.available = false; });
    if (remove) rmFolder(s.folder);
    sessLog(s, `Sesi ${status}${reason ? ': ' + reason : ''}`);
    return true;
}

async function deleteSession(number) {
    number = normalizeNumber(number);
    const s = SESSIONS.get(number);
    if (s) {
        await stopSession(number, { logout: true, remove: true });
        SESSIONS.delete(number);
    } else {
        rmFolder(path.join(SESSION_ROOT, number));
    }
    try {
        const db = readDb(DB_PATH);
        if (db.bots[number]) {
            delete db.bots[number];
            writeDb(DB_PATH, db);
        }
    } catch {}
    return true;
}

function scheduleExpiry(s) {
    clearTimeout(s.timers.expiry);
    if (s.type !== 'trial' || !s.expiresAt) return;
    const left = Math.max(1000, s.expiresAt - Date.now());
    s.timers.expiry = setTimeout(async () => {
        if (s.stopped) return;
        sessLog(s, 'Masa trial habis');
        try {
            await s.sock?.sendMessage(`${s.number}@s.whatsapp.net`, {
                text: `⚠️ Trial Jadibot ${DEFAULTS.TRIAL_DURATION_HOURS} jam telah habis. Upgrade ke Premium untuk lanjut.`
            });
        } catch {}
        emit(s, 'trial_end');
        await stopSession(s.number, { logout: true, remove: true, status: 'expired', reason: 'Masa trial habis' });
    }, Math.min(left, MAX_TIMER));
    s.timers.expiry.unref?.();
}

function failSession(s, status, reason, evt) {
    s.error = reason;
    sessLog(s, reason);
    const fresh = !s.everOpen || status === 'logged_out';
    stopSession(s.number, { remove: fresh, status, reason }).then(() => emit(s, evt || status));
}

async function requestPairing(s, sock) {
    if (s.pairingRequested || s.stopped || s.sock !== sock) return;
    s.pairingRequested = true;
    s.pairTries = (s.pairTries || 0) + 1;
    const custom = genPairingCode();
    let code;
    try {
        code = await sock.requestPairingCode(s.number, custom);
    } catch (e1) {
        sessLog(s, `Pairing (kode kustom) gagal: ${e1.message}, coba kode bawaan`);
        try {
            code = await sock.requestPairingCode(s.number);
        } catch (e2) {
            sessLog(s, `Pairing gagal: ${e2.message}`);
            if (s.pairTries >= 3) {
                failSession(s, 'error', 'Gagal mendapatkan Pairing Code. Pastikan nomor diawali kode negara, contoh 628xxx.', 'failed');
            } else {
                s.pairingRequested = false; // coba lagi di event QR berikutnya
            }
            return;
        }
    }
    if (s.stopped || s.sock !== sock) return;
    const raw = String(code || custom);
    s.code = raw.match(/.{1,4}/g)?.join('-') || raw;
    s.status = 'pairing';
    s.codeAt = Date.now();
    sessLog(s, `Pairing code: ${s.code}`);
    emit(s, 'code');
}

function attachMessages(s, sock) {
    if (sock.__jadiAttached) return; // 'open' bisa terpicu lebih dari sekali -> jangan dobel balas
    sock.__jadiAttached = true;
    s.stats = s.stats || { in: 0, cmd: 0, blocked: 0, errors: 0, last: null };

    // Error yang ditelan dispatcher (try/catch di dalamnya) dikabarkan ke sini supaya terlihat di Console bot.
    sock.jadibot.onError = e => {
        s.stats.errors++;
        s.stats.lastError = String(e?.message || e).slice(0, 200);
        sessLog(s, `Dispatcher error: ${e?.stack?.split('\n').slice(0, 2).join(' | ') || e}`);
    };

    sock.ev.on('messages.upsert', async chatUpdate => {
        try {
            const msgs = (chatUpdate?.messages || []).filter(m => m?.message && !m.key?.fromMe && m.key?.remoteJid !== 'status@broadcast');
            s.stats.in += msgs.length;
            for (const m of msgs) {
                const parsed = getPrefixAndCommand(extractText(m.message));
                if (!parsed) continue;
                s.stats.cmd++;
                s.stats.last = Date.now();
                sessLog(s, `Perintah masuk: ${parsed.prefix}${parsed.command} dari ${String(m.key.participant || m.key.remoteJid).split('@')[0]}`);
            }
            const result = await guardJadibotMessages(sock, chatUpdate);
            if (result?.handled) { s.stats.blocked++; sessLog(s, `Ditahan guard (${result.reason || 'akses'})`); return; }
            const dispatcher = require('../../Harps-Dispatcher.js');
            await dispatcher.handler.call(sock, chatUpdate);
        } catch (e) {
            s.stats.errors++;
            s.stats.lastError = String(e?.message || e).slice(0, 200);
            sessLog(s, `Handler error: ${e?.stack?.split('\n').slice(0, 2).join(' | ') || e}`);
            console.error('[Jadibot Dispatcher Error]', e?.stack || e);
        }
    });
}

function onOpen(s, sock) {
    const firstOpen = !s.everOpen;
    s.everOpen = true;
    s.retry = 0;
    s.status = 'connected';
    s.qr = s.code = null;
    s.error = null;
    s.since = Date.now();
    clearTimeout(s.timers.login);

    const db = readDb(DB_PATH);
    const old = getBot(db, s.number);
    if (old) applyTrialDailyReset(old); // kuota trial direset dulu kalau sudah lewat 24 jam sejak reset terakhir
    const iso = new Date().toISOString();

    let balance = Number(old?.tokenBalance);
    if (!Number.isFinite(balance)) balance = s.type === 'prem' ? DEFAULTS.PREMIUM_TOKENS : DEFAULTS.TRIAL_TOKENS;
    if (firstOpen && s.tokens != null) balance = Number(s.tokens);
    s.tokens = null;

    // Masa aktif (expiry) sekarang diatur di level plan oleh panel (lib/server.js), bukan per-sesi di sini.
    // Trial tidak lagi punya batas waktu — hanya kuota token harian (lihat applyTrialDailyReset di atas).
    s.expiresAt = null;
    const nextTokenReset = s.type === 'trial' ? (old?.nextTokenReset || new Date(Date.now() + TRIAL_DAILY_RESET_MS).toISOString()) : null;

    const bot = upsertBot(db, s.number, {
        ...(old || {}),
        owner: s.owner,
        type: s.type,
        status: 'online',
        available: true,
        accessToken: old?.accessToken || makeInternalToken(),
        tokenBalance: balance,
        tokenUsed: Number(old?.tokenUsed || 0),
        createdAt: old?.createdAt || iso,
        connectedAt: iso,
        expiresAt: null,
        nextTokenReset,
        sessionPath: s.folder,
        lastStatusAt: iso
    });
    if (s.markTrial && s.type === 'trial' && firstOpen) markTrialUsed(db, s.owner, s.number);
    writeDb(DB_PATH, db);

    sock.jadibot = {
        ...(sock.jadibot || {}), // pertahankan hook (onError) kalau 'open' terpicu lagi
        owner: s.owner,
        number: s.number,
        type: s.type,
        tokenBalance: bot.tokenBalance,
        accessToken: bot.accessToken,
        sessionPath: s.folder
    };

    for (const old of global.conns.filter(c => c !== sock && c.jadibot?.number === s.number)) killSocket(old);
    if (!global.conns.includes(sock)) global.conns.push(sock);

    // Deteksi otomatis profil WA (nama & foto) begitu nomor tersambung, dipakai panel untuk mengisi
    // Nama Bot kalau owner belum mengisinya sendiri. Best-effort: tidak boleh menggagalkan koneksi.
    try {
        const nm = sock.user?.name || sock.user?.verifiedName || sock.user?.notify || null;
        if (nm) s.waName = String(nm).trim().slice(0, 60);
    } catch { /* abaikan, panel tetap pakai nama manual kalau ada */ }
    try {
        const jid = sock.user?.id;
        if (jid && typeof sock.profilePictureUrl === 'function') {
            sock.profilePictureUrl(jid, 'image').then(url => { if (s.sock === sock) s.waPic = url || null; }).catch(() => { /* tidak ada foto profil / privasi ditutup, lewati */ });
        }
    } catch { /* lewati */ }

    attachMessages(s, sock);
    if (!global.conn?.user && global.mainBotEnabled !== false) sessLog(s, 'Catatan: bot utama belum login. Dispatcher sudah tidak bergantung padanya, tapi login bot utama tetap disarankan.');
    scheduleExpiry(s);
    sessLog(s, `Tersambung (${s.type}, token ${bot.tokenBalance})`);
    emit(s, firstOpen ? 'open' : 'reconnected');
}

async function onConnectionUpdate(s, sock, update) {
    if (s.sock !== sock || s.stopped) return;
    const { connection, lastDisconnect, qr } = update;
    const { DisconnectReason } = baileysLib();

    if (qr) {
        if (s.method === 'resume') {
            return failSession(s, 'logged_out', 'Sesi sudah tidak valid, silakan pairing ulang', 'logged_out');
        }
        if (s.method === 'pc') {
            if (!s.pairingRequested) {
                await sleep(2000); // beri waktu socket WA siap sebelum minta kode
                await requestPairing(s, sock);
            }
        } else {
            if (s.qrCount >= MAX_QR) {
                return failSession(s, 'expired', `QR tidak discan setelah ${MAX_QR} kali`, 'expired');
            }
            s.qr = qr;
            s.qrCount++;
            s.status = 'qr';
            sessLog(s, `QR ke-${s.qrCount}/${MAX_QR}`);
            emit(s, 'qr');
        }
    }

    if (connection === 'open') return onOpen(s, sock);

    if (connection === 'close') {
        const reason = lastDisconnect?.error?.output?.statusCode || lastDisconnect?.error?.data?.statusCode;
        dropConn(sock);
        if (s.sock === sock) s.sock = null;

        if (reason === DisconnectReason.loggedOut || reason === 401) {
            return failSession(s, 'logged_out', 'Logout dari WhatsApp, sesi dihapus', 'logged_out');
        }
        if (s.stopped) return;

        const registered = Boolean(sock.authState?.creds?.registered);
        if (registered) { s.qr = null; s.code = null; }   // kode/QR sudah dipakai (mis. 515 setelah pairing)
        s.pairingRequested = false;

        if (s.retry >= MAX_RETRY && !s.everOpen) {
            return failSession(s, 'error', `Gagal menghubungkan setelah ${MAX_RETRY} percobaan (kode ${reason || '?'})`, 'failed');
        }
        s.retry++;
        const delay = s.everOpen ? Math.min(2000 * s.retry, 20000) : 1500;
        if (s.everOpen || registered) s.status = 'starting';
        sessLog(s, `Putus (${reason || '?'}), reconnect #${s.retry} dalam ${Math.round(delay / 1000)} dtk`);
        emit(s, 'reconnect');
        setTimeout(() => {
            if (!s.stopped && !s.sock) connectSession(s).catch(e => {
                sessLog(s, `Reconnect gagal: ${e.message}`);
                if (!s.everOpen && s.retry >= MAX_RETRY) failSession(s, 'error', e.message, 'failed');
            });
        }, delay);
    }
}

async function connectSession(s) {
    if (s.stopped) return null;
    const B = baileysLib();
    const { useMultiFileAuthState, makeCacheableSignalKeyStore, fetchLatestBaileysVersion, Browsers } = B;
    const pino = require('pino');
    const NodeCache = require('node-cache');
    const HarpsClient = require('../Harps-Client');

    const { state, saveCreds } = await useMultiFileAuthState(s.folder);
    let version;
    try { ({ version } = await fetchLatestBaileysVersion()); } catch {}
    if (s.stopped) return null;

    const sock = HarpsClient.makeWASocket({
        ...(version ? { version } : {}),
        auth: {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.keys, pino().child({ level: 'silent', stream: 'store' }))
        },
        printQRInTerminal: false,
        logger: pino({ level: 'silent' }),
        browser: Browsers.macOS('Safari'),
        markOnlineOnConnect: true,
        syncFullHistory: false,
        msgRetryCounterCache: new NodeCache(),
        connectTimeoutMs: 60000,
        defaultQueryTimeoutMs: 0,
        keepAliveIntervalMs: 10000
    });

    s.sock = sock;
    sock.jadibot = { owner: s.owner, number: s.number, type: s.type, tokenBalance: s.tokens, sessionPath: s.folder };
    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', update => {
        onConnectionUpdate(s, sock, update).catch(e => sessLog(s, `connection.update error: ${e.message}`));
    });
    return sock;
}

/**
 * Mulai sesi jadibot.
 * opts: { number, method:'pc'|'qr'|'resume', type:'trial'|'prem', owner, tokens, expiresAt(ms|iso),
 *         noExpire, markTrial, force, onEvent(evt, view) }
 * evt: qr | code | open | reconnect | reconnected | trial_end | expired | logged_out | failed
 */
async function startSession(opts = {}) {
    const number = normalizeNumber(opts.number);
    if (!/^\d{8,15}$/.test(number)) throw new Error('Nomor tidak valid, pakai format 628xxxxxxxxxx');
    const method = ['qr', 'pc', 'resume'].includes(opts.method) ? opts.method : 'pc';
    const type = opts.type === 'trial' ? 'trial' : 'prem';

    let s = SESSIONS.get(number);
    if (s && ACTIVE.includes(s.status) && !s.stopped) {
        if (s.status === 'connected') return s;
        if (s.method === method && !opts.force) return s;
        await stopSession(number, { remove: true });
    }

    const folder = path.join(SESSION_ROOT, number);
    fs.mkdirSync(SESSION_ROOT, { recursive: true });
    createDatabase(DB_PATH);

    if (method === 'resume') {
        if (!hasRegisteredCreds(folder)) throw new Error('Sesi nomor ini belum pernah tersambung atau sudah dihapus. Lakukan pairing/QR ulang.');
    } else {
        rmFolder(folder); // login baru selalu mulai dari sesi bersih
    }

    const dbBot = getBot(readDb(DB_PATH), number);
    s = {
        number, method, type,
        owner: opts.owner || dbBot?.owner || 'admin',
        tokens: opts.tokens != null ? Number(opts.tokens) : null,
        expiresAt: msOf(opts.expiresAt) || (method === 'resume' ? msOf(dbBot?.expiresAt) : null),
        noExpire: Boolean(opts.noExpire),
        markTrial: Boolean(opts.markTrial),
        onEvent: opts.onEvent,
        status: 'starting', qr: null, qrCount: 0, code: null, error: null,
        retry: 0, since: null, logs: s ? s.logs : [], sock: null, folder,
        stopped: false, everOpen: false, pairingRequested: false, pairTries: 0, timers: {}
    };
    SESSIONS.set(number, s);
    sessLog(s, `Mulai (${method}, ${type}, owner ${s.owner})`);

    if (method !== 'resume') {
        s.timers.login = setTimeout(() => {
            if (!s.everOpen && !s.stopped) failSession(s, 'expired', `Nomor ${number} tidak terhubung dalam ${Math.round(LOGIN_TIMEOUT_MS / 60000)} menit`, 'expired');
        }, LOGIN_TIMEOUT_MS);
        s.timers.login.unref?.();
    }

    try {
        await connectSession(s);
    } catch (e) {
        s.status = 'error';
        s.error = e.message;
        sessLog(s, `Gagal start: ${e.message}`);
        clearTimers(s);
        emit(s, 'failed');
    }
    return s;
}

/** Tunggu sampai predicate(view) true / sesi berakhir / timeout. */
async function waitSession(number, predicate, ms = 25000) {
    number = normalizeNumber(number);
    const end = Date.now() + ms;
    while (Date.now() < end) {
        const s = SESSIONS.get(number);
        if (!s) return null;
        const v = sessionView(s);
        if (predicate(v) || !ACTIVE.includes(v.status)) return v;
        await sleep(300);
    }
    const s = SESSIONS.get(number);
    return s ? sessionView(s) : null;
}

function getSession(number) {
    return SESSIONS.get(normalizeNumber(number)) || null;
}

function listSessions() {
    const out = new Map();
    for (const s of SESSIONS.values()) out.set(s.number, sessionView(s));
    try {
        for (const [n, b] of Object.entries(readDb(DB_PATH).bots || {})) {
            if (out.has(n)) continue;
            out.set(n, {
                number: n, status: b.status === 'online' ? 'stopped' : (b.status || 'stopped'), method: null,
                type: b.type, owner: b.owner, since: null, expiresAt: msOf(b.expiresAt),
                tokens: Number(b.tokenBalance ?? 0), tokenUsed: Number(b.tokenUsed || 0),
                qr: null, qrCount: 0, code: null, error: null, retry: 0
            });
        }
    } catch {}
    return [...out.values()];
}

// type/tokens saja: masa aktif (expiresAt) sekarang milik panel (per plan user), bukan SC.
function setSessionPlan(number, { type, tokens } = {}) {
    number = normalizeNumber(number);
    const s = SESSIONS.get(number);
    const t = type === 'trial' ? 'trial' : 'prem';
    const bot = patchBot(number, b => {
        b.type = t;
        if (tokens != null) b.tokenBalance = Number(tokens);
        b.expiresAt = null;
        if (t === 'trial' && !b.nextTokenReset) b.nextTokenReset = new Date(Date.now() + TRIAL_DAILY_RESET_MS).toISOString();
    });
    if (s) {
        s.type = t;
        s.expiresAt = null;
        if (s.sock?.jadibot) {
            s.sock.jadibot.type = t;
            if (bot) s.sock.jadibot.tokenBalance = bot.tokenBalance;
        }
    }
    return Boolean(bot || s);
}

/** Sambungkan ulang semua sesi yang terakhir 'online' (dipanggil saat proses bot start). */
async function resumeSessions({ gapMs = 1500 } = {}) {
    createDatabase(DB_PATH);
    const db = readDb(DB_PATH);
    const result = { resumed: [], skipped: [] };
    for (const [number, bot] of Object.entries(db.bots)) {
        if (bot.status !== 'online' || SESSIONS.has(number)) continue;
        const folder = path.join(SESSION_ROOT, number);
        const exp = msOf(bot.expiresAt);
        if (bot.type === 'trial' && exp && exp < Date.now()) {
            patchBot(number, b => { b.status = 'expired'; b.available = false; });
            rmFolder(folder);
            result.skipped.push(`${number} (trial habis)`);
            continue;
        }
        if (!hasRegisteredCreds(folder)) {
            patchBot(number, b => { b.status = 'logged_out'; b.available = false; });
            result.skipped.push(`${number} (sesi hilang)`);
            continue;
        }
        try {
            await startSession({ number, method: 'resume', type: bot.type, owner: bot.owner, expiresAt: exp });
            result.resumed.push(number);
        } catch (e) {
            result.skipped.push(`${number} (${e.message})`);
        }
        await sleep(gapMs);
    }
    return result;
}

module.exports = {
    DEFAULTS,
    CONFIG_PATH,
    createDatabase,
    readDb,
    writeDb,
    getBot,
    upsertBot,
    markTrialUsed,
    isTrialUsed,
    makeInternalToken,
    normalizeNumber,
    getTags,
    getCommands,
    findPlugin,
    extractText,
    getPrefixAndCommand,
    resolveAccess,
    isBlockedForJadibot,
    consumeToken,
    applyTrialDailyReset,
    getJadibotInfo,
    guardJadibotMessages,
    // session core
    SESSION_ROOT,
    DB_PATH,
    SESSIONS,
    ACTIVE,
    genPairingCode,
    hasRegisteredCreds,
    sessionView,
    startSession,
    stopSession,
    deleteSession,
    waitSession,
    getSession,
    listSessions,
    setSessionPlan,
    resumeSessions
};
