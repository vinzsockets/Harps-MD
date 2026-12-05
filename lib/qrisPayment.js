const axios = require('axios');
const QRCode = require('qrcode');
const fs = require('fs');
const path = require('path');
const { generateInvoice } = require('./invoiceMaker'); // Import Tukang Cetak Struk

const isNumber = x => typeof x === 'number' && !isNaN(x);

// ============================================================================
// FIX — "Bayar QRIS berhasil tapi setelah restart gagal konek"
// ============================================================================
// AKAR MASALAH: global.qrisSesi cuma object di memory. Browser.js MEMANG selalu
// process.exit(1) tiap kali koneksi WhatsApp putus (lihat connectionUpdate di
// Browser.js — tidak ada reconnect di proses yang sama, restart selalu lewat exit
// + process manager di luar Node). Jadi begitu itu kejadian PAS ada QRIS yang
// masih nunggu dibayar (atau BARU AJA lunas tapi belum sempat ke-deteksi polling
// 10 detikan), seluruh sesinya — termasuk setInterval yang lagi jalan — ikut
// hilang total. Makanya user ngerasa "udah bayar kok jadi kayak gagal", padahal
// duitnya di sisi payment gateway sudah OK, cuma botnya yang lupa.
//
// FIX-nya dua bagian:
//   1. Setiap kali sesi QRIS dibuat/dihapus, langsung ditulis ke disk (atomic
//      write) lewat Proxy di bawah — otomatis nyangkut ke SIAPAPUN yang
//      baca/tulis global.qrisSesi, termasuk plugin command *.batal* di luar
//      paket ini yang mungkin langsung `delete global.qrisSesi[jid]`.
//   2. resumePendingSessions(conn) dipanggil sekali pas bot baru connect
//      (lihat "fitur bersiap" di Browser.js) — buat tiap sesi yang ketinggalan:
//        - Kalau sudah lewat waktu (5 menit) -> tutup, kabarin invoice hangus.
//        - Kalau belum lewat waktu -> cek SEKALI ke payment gateway. Kalau
//          ternyata sudah LUNAS pas bot mati -> kabarin pembeli + coba
//          lanjutkan auto-delivery lewat registerResumeHandler() (kalau plugin
//          pemanggilnya daftar), atau minimal kabari Owner biar diproses
//          manual — TIDAK PERNAH didiamkan begitu saja.
//        - Kalau belum lunas & belum expired -> lanjutkan lagi polling normal.
// ============================================================================

const SESSION_FILE = path.join(__dirname, '..', 'action', 'database', 'qrisSessions.json');
const SESSION_DURATION_MS = 5 * 60 * 1000; // 5 menit, samain kayak caption invoice
const POLL_INTERVAL_MS = 10 * 1000;

function ensureDbDir() {
    try { fs.mkdirSync(path.dirname(SESSION_FILE), { recursive: true }); } catch (e) {}
}

// Cuma field yang murni data (bukan Timeout/function) yang boleh ditulis ke disk.
function toSerializable(sessions) {
    let plain = {};
    for (let jid in sessions) {
        let s = sessions[jid];
        if (!s || !s.invoice) continue;
        plain[jid] = {
            invoice: s.invoice,
            msgKey: s.msgKey || null,
            chat: s.chat,
            sender: s.sender || jid,
            namaProduk: s.namaProduk,
            nominal: s.nominal,
            usedPrefix: s.usedPrefix || '',
            createdAt: s.createdAt,
            expiresAt: s.expiresAt,
            resumeDescriptor: s.resumeDescriptor || null
        };
    }
    return plain;
}

function persistSessions(sessions) {
    try {
        ensureDbDir();
        let tmp = SESSION_FILE + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(toSerializable(sessions), null, 2));
        fs.renameSync(tmp, SESSION_FILE); // rename atomic, aman walau proses mati di tengah nulis
    } catch (e) {
        console.error('[qrisPayment] Gagal simpan sesi QRIS ke disk:', e.message);
    }
}

function readPersistedSessions() {
    try {
        if (!fs.existsSync(SESSION_FILE)) return {};
        return JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8')) || {};
    } catch (e) {
        return {};
    }
}

// Bungkus global.qrisSesi pakai Proxy biar SIAPAPUN yang set/delete key-nya
// (file ini ATAU plugin lain di luar paket ini, mis. command .batal) otomatis
// ke-persist ke disk tanpa perlu inget manggil fungsi save manual di tiap tempat.
function wrapWithPersistProxy(target) {
    return new Proxy(target, {
        set(obj, prop, value) {
            obj[prop] = value;
            persistSessions(obj);
            return true;
        },
        deleteProperty(obj, prop) {
            delete obj[prop];
            persistSessions(obj);
            return true;
        }
    });
}

if (!global.qrisSesi) global.qrisSesi = wrapWithPersistProxy({});

// ----------------------------------------------------------------------------
// Registry resume-handler — plugin lain (mis. store QRIS) bisa daftar di sini
// biar auto-delivery TETAP jalan walau bot sempat restart pas nunggu/baru
// lunas. Kalau gak ada yang daftar untuk 'type' tertentu, resume tetap aman:
// cuma notif manual ke Owner, tidak pernah nebak-nebak logic delivery plugin
// lain yang tidak terlihat dari modul ini.
// ----------------------------------------------------------------------------
const resumeHandlers = {};
/**
 * @param {string} type nama unik tipe transaksi (mis. 'vinzhosting-store')
 * @param {function(payload, info): Promise<void>} fn dipanggil kalau invoice
 *        dengan resumeDescriptor.type ini kekonfirmasi LUNAS pas resume.
 *        info: { invoice, chat, sender, namaProduk, nominal }
 */
function registerResumeHandler(type, fn) {
    if (type && typeof fn === 'function') resumeHandlers[type] = fn;
}

async function cekStatusInvoice(invoiceId) {
    const resCheck = await axios.post(
        'https://www.bayar.gg/api/check-payment.php',
        { invoice_id: invoiceId },
        { headers: { 'X-API-Key': global.Qris, 'Content-Type': 'application/json' } }
    );
    return resCheck.data.data?.status || resCheck.data.status;
}

async function kabariOwner(conn, teks) {
    for (let ownerRaw of (global.owner || [])) {
        try {
            let ownerJid = String(ownerRaw).replace(/[^0-9]/g, '') + '@s.whatsapp.net';
            await conn.sendMessage(ownerJid, { text: teks });
        } catch (e) {}
    }
}

async function prosesLunas(conn, jid, s) {
    try { if (s.msgKey) await conn.sendMessage(s.chat, { delete: s.msgKey }); } catch (e) {}

    let invData = { invoice: s.invoice, date: new Date().toLocaleString('id-ID'), product: s.namaProduk, amount: s.nominal };
    let invBuffer = await generateInvoice(invData).catch(() => null);
    let captionLunas = `🎉 *PEMBAYARAN BERHASIL (LUNAS!)*\n\nPesanan lu sedang diproses. *Cek pesan pribadi (PM) lu sekarang!* File akan dikirim ke sana.\n@${jid.split('@')[0]}`;

    try {
        if (invBuffer) await conn.sendMessage(s.chat, { image: invBuffer, caption: captionLunas, mentions: [jid] });
        else await conn.sendMessage(s.chat, { text: captionLunas, mentions: [jid] });
    } catch (e) {}

    if (s.resumeDescriptor && resumeHandlers[s.resumeDescriptor.type]) {
        try {
            await resumeHandlers[s.resumeDescriptor.type](s.resumeDescriptor.payload, {
                invoice: s.invoice, chat: s.chat, sender: jid, namaProduk: s.namaProduk, nominal: s.nominal
            });
        } catch (e) {
            console.error('[qrisPayment] resume handler error:', e.message);
            await kabariOwner(conn, `⚠️ *QRIS lunas tapi resume handler error*\nInvoice: ${s.invoice}\nProduk: ${s.namaProduk}\nPembeli: wa.me/${jid.split('@')[0]}\nError: ${e.message}\n\nTolong dicek & diproses manual.`);
        }
    } else {
        // Gak ada yang daftar resume handler buat tipe ini -> jangan sampai
        // pesanan hilang begitu saja, minimal Owner dikabarin buat proses manual.
        await kabariOwner(conn, `⚠️ *QRIS lunas pas bot sempat restart*\nInvoice: ${s.invoice}\nProduk: ${s.namaProduk}\nPembeli: wa.me/${jid.split('@')[0]}\n\nTidak ada auto-delivery handler terdaftar untuk sesi ini, tolong diproses manual.`);
    }
}

// Loop polling bersama, dipakai baik pas bikin invoice baru maupun pas resume
// abis restart — supaya perilakunya konsisten dan gak dobel-tulis logic.
function armPolling(conn, jid, s) {
    let timerCek = setInterval(async () => {
        let current = global.qrisSesi[jid];
        if (!current || current.invoice !== s.invoice) {
            clearInterval(timerCek);
            return;
        }

        if (Date.now() > s.expiresAt) {
            clearInterval(timerCek);
            delete global.qrisSesi[jid];
            try { if (s.msgKey) await conn.sendMessage(s.chat, { delete: s.msgKey }); } catch (e) {}
            try {
                await conn.sendMessage(s.chat, { text: `⏳ *BATAL OTOMATIS*\nWaktu 5 menit habis buat invoice *${s.invoice}*.` });
            } catch (e) {}
            return;
        }

        try {
            let statusTx = await cekStatusInvoice(s.invoice);
            if (statusTx === 'paid' || statusTx === 'success') {
                clearInterval(timerCek);
                delete global.qrisSesi[jid];
                await prosesLunas(conn, jid, s);
            }
        } catch (e) { /* gagal cek sekali, coba lagi di tick berikutnya */ }
    }, POLL_INTERVAL_MS);

    // simpan referensi interval di object LIVE (bukan yang di-persist — field
    // ini otomatis gak ikut ditulis ke disk karena toSerializable() whitelist).
    if (global.qrisSesi[jid]) global.qrisSesi[jid].interval = timerCek;
    return timerCek;
}

/**
 * Proses pembayaran QRIS buat 1 produk.
 * @param {*} conn
 * @param {*} m
 * @param {string} namaProduk
 * @param {number} nominal
 * @param {string} usedPrefix
 * @param {boolean} isOwner
 * @param {Function|null} aksiSukses - dipanggil begitu pembayaran lunas (buat auto-delivery)
 * @param {Function|null} aksiBatal - dipanggil kalau invoice hangus/batal TANPA pembayaran (buat rollback stok reserved dll)
 * @param {{type: string, payload: any}|null} resumeDescriptor - opsional, data SERIALIZABLE
 *        (bukan function) biar auto-delivery bisa tetap jalan walau bot restart
 *        di tengah nunggu bayar. Daftarkan handler-nya lewat registerResumeHandler().
 */
async function bayarQris(conn, m, namaProduk, nominal, usedPrefix, isOwner = false, aksiSukses = null, aksiBatal = null, resumeDescriptor = null) {

    // 👑 JALUR VVIP OWNER (Gratis, langsung diproses)
    if (isOwner) {
        await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } });

        let invData = {
            invoice: 'VVIP-' + Math.floor(Math.random() * 100000),
            date: new Date().toLocaleString('id-ID'),
            product: namaProduk,
            amount: 0 // Gratis
        };
        let invBuffer = await generateInvoice(invData);

        let captionText = `👑 *AKSES VVIP DETECTED!*\n\n• *Produk:* ${namaProduk}\n• *Status:* Lunas (Gratis Owner)\n\nPesanan sedang diproses ke PM lu sekarang!`;

        if (invBuffer) {
            await conn.sendMessage(m.chat, { image: invBuffer, caption: captionText }, { quoted: m });
        } else {
            await conn.sendMessage(m.chat, { text: captionText }, { quoted: m });
        }

        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });

        if (typeof aksiSukses === 'function') {
            try { await aksiSukses(); } catch (err) {}
        }
        return;
    }

    // 👤 JALUR PEMBELI BIASA
    if (!global.Qris) return m.reply('❌ API Key QRIS belum diatur di config.');
    if (global.qrisSesi[m.sender]) return m.reply(`⏳ Lu masih ada tagihan nganggur. Ketik *${usedPrefix}batal* dulu.`);

    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } });

    try {
        const resCreate = await axios.post(
            'https://www.bayar.gg/api/create-payment.php',
            { amount: nominal, description: `Beli: ${namaProduk}`, payment_method: 'qris', payment_url: 'https://pay.vinz.com' },
            { headers: { 'X-API-Key': global.Qris, 'Content-Type': 'application/json' } }
        );

        const data = resCreate.data.data;
        if (!data || !data.qris_string) throw new Error('Gagal generate QRIS.');

        let qrBuffer = await QRCode.toBuffer(data.qris_string, { scale: 8 });

        let qrisMsg = await conn.sendMessage(m.chat, {
            image: qrBuffer,
            caption: `🛒 *TAGIHAN PEMBAYARAN*\n\n` +
                     `• *Produk:* ${namaProduk}\n` +
                     `• *Tagihan:* Rp${data.final_amount.toLocaleString('id-ID')}\n` +
                     `• *Invoice:* ${data.invoice_id}\n\n` +
                     `Silakan Scan QR di atas. Bot bakal nungguin pembayaran lu.\n` +
                     `⏳ _Waktu: 5 Menit_ | ❌ _Ketik *${usedPrefix}batal* buat cancel_`
        }, { quoted: m });

        // QR udah tampil, masih nunggu discan & dibayar -> tetep ⏳ (belum ✅, sukses baru saat lunas)
        // Sekarang sesi ini juga otomatis ke-tulis ke disk (lewat Proxy di atas),
        // dan nyimpen cukup data buat di-resume kalau bot restart di tengah jalan.
        global.qrisSesi[m.sender] = {
            invoice: data.invoice_id,
            msgKey: qrisMsg.key,
            chat: m.chat,
            sender: m.sender,
            namaProduk,
            nominal,
            usedPrefix,
            createdAt: Date.now(),
            expiresAt: Date.now() + SESSION_DURATION_MS,
            resumeDescriptor,
            onCancel: aksiBatal, // fungsi, TIDAK ikut ke-persist (lihat toSerializable)
            interval: null
        };

        armPolling(conn, m.sender, global.qrisSesi[m.sender]);

    } catch (err) {
        await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
        m.reply('❌ Gagal nyambung ke Server Pembayaran.');
    }
}

/**
 * Dipanggil SEKALI pas bot baru connect (lihat "fitur bersiap" di Browser.js),
 * SEBELUM bot mulai proses pesan masuk seperti biasa — biar sesi QRIS yang
 * ketinggalan gara-gara restart langsung dibereskan duluan.
 * @param {*} conn
 * @returns {Promise<{resumed:number, expired:number, paid:number}>}
 */
async function resumePendingSessions(conn) {
    let persisted = readPersistedSessions();
    let jids = Object.keys(persisted);
    let stat = { resumed: 0, expired: 0, paid: 0 };
    if (!jids.length) return stat;

    for (let jid of jids) {
        let s = persisted[jid];
        if (!s || !s.invoice) continue;
        if (global.qrisSesi[jid]) continue; // udah ada live session, jangan ditimpa

        if (isNumber(s.expiresAt) && Date.now() > s.expiresAt) {
            stat.expired++;
            try {
                await conn.sendMessage(s.chat, { text: `⏳ *BATAL OTOMATIS*\nInvoice *${s.invoice}* buat *${s.namaProduk}* hangus (waktu habis pas bot sempat restart).` });
            } catch (e) {}
            continue;
        }

        try {
            let statusTx = await cekStatusInvoice(s.invoice);
            if (statusTx === 'paid' || statusTx === 'success') {
                stat.paid++;
                await prosesLunas(conn, jid, s);
                continue;
            }
        } catch (e) {
            // Gagal cek sekali pas resume -> jangan langsung nyerah, tetep lanjut
            // ke polling normal di bawah biar dicoba lagi tiap 10 detik.
        }

        global.qrisSesi[jid] = { ...s, onCancel: null, interval: null };
        armPolling(conn, jid, global.qrisSesi[jid]);
        stat.resumed++;
    }

    return stat;
}

module.exports = bayarQris;
module.exports.bayarQris = bayarQris;
module.exports.resumePendingSessions = resumePendingSessions;
module.exports.registerResumeHandler = registerResumeHandler;
