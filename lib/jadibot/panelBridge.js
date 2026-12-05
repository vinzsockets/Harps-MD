'use strict';
// =====================================================================
//  Jembatan HarpsHosting Panel  <->  SC bot (Harps-MD)
//
//  Pembagian tugas:
//    SC bot  : SEMUA urusan WhatsApp (pairing code, QR, koneksi, reconnect,
//              dispatcher, token). Memakai Harps-Client + jadibotAccess.
//    Panel   : akun, API key, plan, IP, tampilan. Panel TIDAK memuat baileys,
//              ia hanya memanggil jembatan ini lewat HTTP lokal.
//
//  Aktif hanya kalau env HARPS_BRIDGE_PORT dan HARPS_BRIDGE_KEY ada
//  (diisi otomatis oleh panel saat menjalankan SC). Hanya mendengarkan
//  127.0.0.1, dan setiap request wajib header x-harps-key.
// =====================================================================
const http = require('http');
const crypto = require('crypto');
const JA = require('./jadibotAccess');

const MAX_BODY = 64 * 1024;
let server = null;

const safeEq = (a, b) => {
    const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
};

function readBody(req) {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks = [];
        req.on('data', c => {
            size += c.length;
            if (size > MAX_BODY) { reject(Object.assign(new Error('Body terlalu besar'), { status: 413 })); req.destroy(); return; }
            chunks.push(c);
        });
        req.on('end', () => {
            if (!chunks.length) return resolve({});
            try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
            catch { reject(Object.assign(new Error('JSON tidak valid'), { status: 400 })); }
        });
        req.on('error', reject);
    });
}

function mainSocket() {
    const c = global.conn;
    if (c && c.user && c.ws && (c.ws.isOpen === undefined || c.ws.isOpen)) return c;
    return null;
}

function pickSender(prefer) {
    const main = mainSocket();
    if (!prefer && main) return main;
    const live = (global.conns || []).filter(c => c.jadibot && c.user);
    return (prefer && live.find(c => c.jadibot.number === String(prefer))) || main || live[0] || null;
}

async function route(method, url, body) {
    const parts = url.pathname.split('/').filter(Boolean);
    const [a, b, c] = parts;

    if (method === 'GET' && a === 'health') {
        const main = mainSocket();
        return {
            version: 1,
            main: { enabled: global.mainBotEnabled !== false, connected: Boolean(main), number: main?.user?.id ? String(main.user.id).split(':')[0].split('@')[0] : null },
            sessions: JA.listSessions().length,
            online: JA.listSessions().filter(x => x.status === 'connected').length,
            node: process.version,
            pid: process.pid,
            uptime: Math.round(process.uptime()),
            rss: process.memoryUsage().rss
        };
    }

    if (method === 'GET' && a === 'info') {
        const D = JA.DEFAULTS;
        return {
            defaults: {
                TRIAL_TOKENS: D.TRIAL_TOKENS,
                PREMIUM_TOKENS: D.PREMIUM_TOKENS,
                TRIAL_HOURS: D.TRIAL_DURATION_HOURS,
                COST: D.TOKEN_COST_PER_COMMAND,
                TRIAL_TAGS: D.TRIAL_ALLOWED_TAGS,
                PREMIUM_BLOCKED: D.PREMIUM_BLOCKED_TAGS
            }
        };
    }

    if (method === 'GET' && a === 'sessions') return { sessions: JA.listSessions() };

    if (a === 'session') {
        if (method === 'POST' && b === 'start') {
            const waitFor = body.method === 'qr' ? v => Boolean(v.qr) : body.method === 'resume' ? v => v.status === 'connected' : v => Boolean(v.code);
            const s = await JA.startSession({
                number: body.number,
                method: body.method,
                type: body.type,
                owner: body.owner,
                tokens: body.tokens,
                expiresAt: body.expiresAt,
                noExpire: body.noExpire,
                force: body.force
            });
            const wait = Math.min(Math.max(Number(body.wait) || 0, 0), 45) * 1000;
            const view = wait ? await JA.waitSession(s.number, waitFor, wait) : JA.sessionView(s);
            return { session: view || JA.sessionView(s) };
        }

        const number = String(b || '').replace(/\D/g, '');
        if (!number) throw Object.assign(new Error('Nomor kosong'), { status: 400 });

        if (method === 'GET' && !c) {
            const s = JA.getSession(number);
            if (s) return { session: JA.sessionView(s) };
            const row = JA.listSessions().find(x => x.number === number);
            if (!row) throw Object.assign(new Error('Sesi tidak ditemukan'), { status: 404 });
            return { session: row };
        }
        if (method === 'GET' && c === 'logs') {
            const s = JA.getSession(number);
            return { logs: s ? s.logs : [] };
        }
        if (method === 'POST' && c === 'stop') return { done: await JA.stopSession(number, { remove: Boolean(body.remove), logout: Boolean(body.remove), status: body.status || 'stopped' }) };
        if (method === 'POST' && c === 'delete') return { done: await JA.deleteSession(number) };
        if (method === 'POST' && c === 'plan') return { done: JA.setSessionPlan(number, body) };
    }

    // ---- Config per-bot & Welcome/Bye (dipakai panel utama untuk mengatur bot di SERVER LAIN lewat daemon) ----
    // Logikanya SAMA dengan yang dipakai panel untuk server lokal (server.js + lib/scWelcome.js); panel yang
    // memvalidasi input (nomor, daftar owner, dst), di sini hanya baca/tulis lewat modul milik SC sendiri.
    if (a === 'botconfig' && b) {
        const PB = require('./perBotConfig');
        const number = String(b).replace(/\D/g, '');
        if (!number) throw Object.assign(new Error('Nomor kosong'), { status: 400 });
        if (method === 'GET') return { config: PB.readBotConfig(number) };
        if (method === 'POST' && c === 'reset') {
            PB.deleteBotConfig(number);
            try { require('./groupConfig').deleteBot(number); } catch { /* belum ada config welcome/bye */ }
            return { done: true };
        }
        if (method === 'POST') return { config: PB.writeBotConfig(number, body.patch && typeof body.patch === 'object' ? body.patch : {}) };
    }
    if (a === 'welcome') {
        const GS = require('./groupConfig');
        const num = String(body.number || url.searchParams.get('number') || '').replace(/\D/g, '');
        const scope = num || 'global';
        if (method === 'GET' && !b) return { entries: GS.listEntries(scope) };
        if (method === 'POST' && !b) {
            const idGroup = String(body['Id-Group'] || '').trim();
            if (!idGroup) throw Object.assign(new Error('Id-Group wajib diisi'), { status: 400 });
            const list = GS.listEntries(scope).slice();
            let entry = list.find(g => g['Id-Group'] === idGroup);
            if (!entry) { entry = { Setwelcome: false, Setbye: false, 'Id-Group': idGroup, Content: 'Hai, @user!\nSelamat datang di grup @subject\n\n@desc', Image: 1, ContentBye: 'Selamat tinggal @user!', ImageBye: 1 }; list.push(entry); }
            if (body.Content !== undefined) entry.Content = String(body.Content);
            if (body.ContentBye !== undefined) entry.ContentBye = String(body.ContentBye);
            if (body.Setwelcome !== undefined) entry.Setwelcome = !!body.Setwelcome;
            if (body.Setbye !== undefined) entry.Setbye = !!body.Setbye;
            if (body.Image !== undefined && [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].includes(+body.Image)) entry.Image = +body.Image;
            if (body.ImageBye !== undefined && [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].includes(+body.ImageBye)) entry.ImageBye = +body.ImageBye;
            GS.setEntries(scope, list);
            return { entry };
        }
        if (method === 'POST' && b === 'delete') {
            const idGroup = String(body['Id-Group'] || '').trim();
            const list = GS.listEntries(scope), filtered = list.filter(g => g['Id-Group'] !== idGroup);
            if (filtered.length === list.length) throw Object.assign(new Error('Id-Group tidak ditemukan'), { status: 404 });
            GS.setEntries(scope, filtered);
            return { done: true };
        }
    }

    // Deteksi grup otomatis: dipakai menu Pengaturan Bot / Config per-bot (Welcome/Bye) biar owner tidak
    // perlu tahu/ketik Id Grup sendiri — diambil dari grup yang sudah diikuti socket WA yang tersambung.
    // ?number=<nomor> -> cuma grup punya KONEKSI nomor itu saja (bukan gabungan semua bot sekaligus).
    if (method === 'GET' && a === 'groups') {
        const numFilter = url.searchParams.get('number');
        let socks;
        if (numFilter) {
            const norm = s => String(s || '').split(':')[0].replace(/[^0-9]/g, '');
            socks = [mainSocket(), ...(global.conns || [])].filter(s => s && norm(s.user?.jid) === norm(numFilter));
        } else {
            socks = [...new Set([mainSocket(), ...(global.conns || [])].filter(Boolean))];
        }
        const seen = new Map();
        for (const sock of socks) {
            try {
                const g = await sock.groupFetchAllParticipating();
                for (const [id, info] of Object.entries(g || {})) {
                    if (seen.has(id)) continue;
                    seen.set(id, { id, subject: (info && info.subject) || id, size: info && Array.isArray(info.participants) ? info.participants.length : 0 });
                }
            } catch { /* socket ini gagal diajak fetch grup (belum siap/izin) - lewati, coba socket lain */ }
        }
        return { groups: [...seen.values()] };
    }

    if (method === 'POST' && a === 'send') {
        const to = String(body.to || '').replace(/\D/g, '');
        if (!to || !body.text) throw Object.assign(new Error('to dan text wajib diisi'), { status: 400 });
        const sock = pickSender(body.from);
        if (!sock) return { sent: false, reason: 'Belum ada bot tersambung untuk mengirim pesan' };
        try {
            await sock.sendMessage(`${to}@s.whatsapp.net`, { text: String(body.text) });
            return { sent: true };
        } catch (e) {
            return { sent: false, reason: e.message };
        }
    }

    throw Object.assign(new Error('Endpoint tidak dikenal'), { status: 404 });
}

function start() {
    if (server) return server;
    const port = Number(process.env.HARPS_BRIDGE_PORT || 0);
    const key = String(process.env.HARPS_BRIDGE_KEY || '');
    if (!port || !key) {
        console.log('[Bridge] Nonaktif (HARPS_BRIDGE_PORT / HARPS_BRIDGE_KEY tidak di-set). Jalankan SC lewat HarpsHosting Panel untuk mengaktifkannya.');
        return null;
    }

    server = http.createServer(async (req, res) => {
        const send = (code, obj) => {
            const data = JSON.stringify(obj);
            res.writeHead(code, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), 'cache-control': 'no-store' });
            res.end(data);
        };
        if (!safeEq(req.headers['x-harps-key'], key)) return send(401, { ok: false, error: 'Key bridge salah' });
        try {
            const url = new URL(req.url, 'http://127.0.0.1');
            const body = req.method === 'POST' ? await readBody(req) : {};
            const out = await route(req.method, url, body);
            send(200, { ok: true, ...out });
        } catch (e) {
            send(e.status || 500, { ok: false, error: e.message });
        }
    });
    server.on('error', e => {
        console.log(`[Bridge] Gagal listen di 127.0.0.1:${port}: ${e.code === 'EADDRINUSE' ? 'port sudah dipakai' : e.message}`);
        server = null;
    });
    server.listen(port, '127.0.0.1', () => {
        console.log(`[Bridge] Aktif di 127.0.0.1:${port} (panel mengatur, SC mengerjakan pairing/QR)`);
        // Sambungkan lagi sesi jadibot yang terakhir online setelah SC (re)start
        setTimeout(async () => {
            const t = Date.now();
            while (!(global.db && global.db.data) && Date.now() - t < 20000) await new Promise(r => setTimeout(r, 500));
            try {
                const r = await JA.resumeSessions();
                if (r.resumed.length || r.skipped.length) console.log(`[Bridge] Resume jadibot: ${r.resumed.length} tersambung, ${r.skipped.length} dilewati`, r.skipped.length ? r.skipped.join(', ') : '');
            } catch (e) { console.log('[Bridge] Resume gagal: ' + e.message); }
        }, 3000).unref?.();
    });
    return server;
}

module.exports = { start };
