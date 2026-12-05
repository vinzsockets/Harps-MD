// Format teks khusus plugin ini; tidak membuat kartu UI atau thumbnail palsu.
const formatResponse = (content) => {
  const title = '┏━━━ 🔎 TIKTOK ━━━┓'
  return `${title}\n\n${String(content || '').trim()}\n\n┗━━━━━━━━━━━━━━━━━━┛\n🌟 _Harps Bot_`
}

const manager = require('../lib/Harps-Manager_Enggine').getManager()
const fetch = require('node-fetch');
const { generateWAMessageFromContent, buildInteractiveAdditionalNodes, prepareWAMessageMedia } = require('@vinzsocket/baileys');
let sharp = null;
try { sharp = require('sharp'); } catch {}

// ═══════════════════════════════════════════════════════════════
//  TIKTOK SEARCH ENGINE (SISTEM SENDIRI — TANPA PROVIDER API)
//
//  Alur:
//   1. Cari URL video lewat Bing Video + Bing Web + DuckDuckGo
//      (`site:tiktok.com`), sekalian ambil judul/snippet/thumbnail Bing
//   2. Ambil detail langsung dari tiktok.com — 4 jalur PARALEL:
//      oEmbed • embed • halaman video • item/detail (digabung, yang gagal dilewati)
//   3. Kalau TikTok memblokir IP server, caption & thumbnail tetap diambil
//      dari hasil search engine (Bing thumbnail bisa diunduh dari mana saja)
//   4. Hasil di-cache per user, tombol Next jalan urut
//   5. Tombol 🎥 Download MP4 & 🎵 Download MP3 → diunduh lewat API Neoxr
//      (butuh global.neoxrKey di config.js)
//
//  Kalau ada yang kosong: ketik  .tts <keyword> -d
//  → bot kirim laporan diagnosa (rute mana yang gagal + alasannya).
//  Log ringkas tiap request juga muncul di console.
// ═══════════════════════════════════════════════════════════════

const CONFIG = {
  // Proxy untuk request ke TikTok (mis. proxy HP sendiri):
  //   'http://user:pass@host:port'  atau  'socks5://host:port'
  // Butuh:  npm i https-proxy-agent   (socks5: npm i socks-proxy-agent)
  PROXY: process.env.TIKTOK_PROXY || '',

  // Cookie TikTok (opsional, sangat membantu kalau IP server diblokir).
  // Boleh string "a=b; c=d" ATAU hasil export JSON dari Cookie-Editor.
  // Saran: pakai akun cadangan, jangan akun utama.
  COOKIE: process.env.TIKTOK_COOKIE || '',

  LOG: true   // log ringkas per request di console
};

const DEBUG = false;
const dbg = (...a) => { if (DEBUG) console.log('[tiktok-search]', ...a); };
const log = (...a) => { if (CONFIG.LOG) console.log('[tiktok-search]', ...a); };

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const HTML_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
const TT_VIDEO_RE = /https?:\/\/(?:[\w-]+\.)?tiktok\.com\/@([\w.\-]+)\/video\/(\d{8,25})/gi;
const TT_VIDEO_ONE = /https?:\/\/(?:[\w-]+\.)?tiktok\.com\/@([\w.\-]+)\/video\/(\d{8,25})/i;
const SESSION_TTL = 180000;
const MAX_RESULTS = 10;   // batas hasil per pencarian
const searchSessions = {};

const react = (conn, m, emoji) => conn.sendMessage(m.chat, { react: { text: emoji, key: m.key } }).catch(() => {});

// ───────────────────────── Proxy & cookie ─────────────────────────

let proxyAgent = null;
if (CONFIG.PROXY) {
  try {
    const lib = /^socks/i.test(CONFIG.PROXY) ? require('socks-proxy-agent') : require('https-proxy-agent');
    const Agent = lib.SocksProxyAgent || lib.HttpsProxyAgent || lib;
    proxyAgent = new Agent(CONFIG.PROXY);
  } catch (e) {
    log('PROXY diisi tapi package-nya belum ada. Jalankan: npm i https-proxy-agent  (socks5: npm i socks-proxy-agent)');
  }
}

const normalizeCookie = (raw) => {
  raw = String(raw || '').trim();
  if (!raw) return '';
  if (raw[0] === '[' || raw[0] === '{') {            // export JSON Cookie-Editor
    try {
      let arr = JSON.parse(raw);
      if (!Array.isArray(arr)) arr = arr.cookies || [];
      return arr.filter(c => c && c.name && /tiktok/i.test(c.domain || 'tiktok'))
        .map(c => `${c.name}=${c.value}`).join('; ');
    } catch { return ''; }
  }
  return raw.replace(/[\r\n]+/g, ' ').trim();
};
const USER_COOKIE = normalizeCookie(CONFIG.COOKIE);

// ───────────────────────── Helper teks ─────────────────────────

const codePoint = (n) => { try { return String.fromCodePoint(n); } catch { return ''; } };

const decodeEntities = (s = '') => String(s)
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => codePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => codePoint(parseInt(d, 10)))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const stripTags = (s = '') => decodeEntities(String(s).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const safeDecodeURI = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
const shortErr = (e) => String((e && e.message) || e || 'error').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 70) || 'error';

// Buang embel-embel "| TikTok", "on TikTok", dll dari judul search engine
const cleanTitle = (s = '') => String(s)
  .replace(/\s*[|\-–·]\s*TikTok\s*$/i, '')
  .replace(/^TikTok\s*[|\-–·]\s*/i, '')
  .replace(/\s+on TikTok\s*$/i, '')
  .replace(/\s+/g, ' ').trim();

// Format og:description TikTok: `1.2M Likes, 3K Comments. TikTok video from Nama (@id): “caption”. original sound`
// (versi Indonesia: `1,2 jt Suka, 3 rb Komentar. Video TikTok dari ...`)
const parseTikTokDesc = (desc = '') => {
  const out = {};
  const s = String(desc);
  const st = s.match(/([\d.,]+\s?(?:[KMB]|jt|rb)?)\s+(?:Likes?|Suka),\s*([\d.,]+\s?(?:[KMB]|jt|rb)?)\s+(?:Comments?|Komentar)/i);
  if (st) { out.likes = st[1].trim(); out.comments = st[2].trim(); }
  let cap = s.match(/\(@[\w.\-]+\)\s*:\s*[“"]([\s\S]+?)[”"](?:\s*\.|\s*$)/);
  if (!cap) cap = s.match(/\(@[\w.\-]+\)\s*:\s*[“"]([\s\S]+?)(?:[”"]|…|\.\.\.)?\s*$/);   // snippet terpotong
  if (cap) out.caption = cap[1].trim();
  return out;
};

const isJunkPart = (p, author = '') => {
  if (!p) return true;
  if (/^(on\s+)?tiktok$/i.test(p) || /^(video\s+)?tiktok(\s+video)?$/i.test(p)) return true;
  if (/\(@[\w.\-]+\)\s*$/.test(p) || /^@[\w.\-]+$/.test(p)) return true;          // "Nama (@id)" / "@id"
  if (author && p.toLowerCase() === String(author).toLowerCase()) return true;
  if (/^\d[\d.,]*\s?[KMB]?\s+(likes?|views?|suka)/i.test(p)) return true;
  return false;
};

// Ambil caption dari judul hasil search engine (buang nama kreator, "| TikTok", dll)
const captionFromTitle = (title = '', author = '') => {
  let s = cleanTitle(decodeEntities(String(title)));
  if (!s) return '';
  const parsed = parseTikTokDesc(s);
  if (parsed.caption) return parsed.caption;
  s = s.replace(/^.{0,60}?\s+on TikTok\s*[:\-–|]\s*(?=\S)/i, '');            // "Nama on TikTok: caption"
  const good = s.split(/\s+[|·\-–]\s+/).map(x => x.trim()).filter(p => !isJunkPart(p, author));
  if (!good.length) return '';
  return good.sort((a, b) => b.length - a.length)[0].replace(/^[“"]+|[”"]+$/g, '').trim();
};

// Rapikan snippet search engine jadi caption (buang tanggal, statistik, "original sound", dll)
const captionFromSnippet = (snippet = '') => {
  const parsed = parseTikTokDesc(snippet);
  if (parsed.caption) return parsed.caption;
  let s = String(snippet)
    .replace(/^(\w{3,9}\.? \d{1,2}, \d{4}|\d{1,2} \w+\.? \d{4}|\d+\s*(?:hari|minggu|bulan|tahun|jam|menit|days?|weeks?|months?|years?|hours?|mins?)\s*(?:lalu|ago)?)\s*[·\-–]\s*/i, '')
    .replace(/^[\d.,]+\s?(?:[KMB]|jt|rb)?\s+(?:Likes?|Suka),\s*[\d.,]+\s?(?:[KMB]|jt|rb)?\s+(?:Comments?|Komentar)\.?\s*/i, '')
    .replace(/^.*?(?:TikTok video from|Video TikTok dari) .*?\(@[\w.\-]+\)\s*:?\s*/i, '')
    .replace(/\s*[.\-–·]*\s*(?:original sound|suara asli)\b.*$/i, '')
    .replace(/\s+/g, ' ').trim();
  s = cleanTitle(s).replace(/^[“"]+|[”"]+$/g, '').trim();
  return s;
};

const looksLikeNameOnly = (s = '') => !s || /\(@[\w.\-]+\)\s*$/.test(s) || /^@[\w.\-]+$/.test(s);

const fmtNum = (n) => {
  n = Number(n || 0);
  if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(n);
};

const fmtDuration = (sec) => {
  sec = Math.round(Number(sec || 0));
  if (!sec) return '';
  const mm = Math.floor(sec / 60), ss = String(sec % 60).padStart(2, '0');
  return `${mm}:${ss} menit (${sec} detik)`;
};

const fmtDate = (ts) => {
  ts = Number(ts || 0);
  if (!ts) return '';
  try { return new Date(ts * 1000).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; }
};

// ───────────────────────── Relevansi ─────────────────────────
// Bing sering "melonggarkan" query lalu mengembalikan video acak, jadi hasil
// disaring & diurutkan sendiri berdasarkan kecocokan dengan keyword.

const STOPWORDS = new Set(['yang', 'dan', 'di', 'ke', 'the', 'of', 'and', 'to', 'for', 'in', 'on', 'a']);
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const queryTokens = (q) => {
  const all = norm(q).split(' ').filter(x => x.length > 1 || /\d/.test(x));
  const key = all.filter(x => !STOPWORDS.has(x));
  return key.length ? key : all;
};

// ratio = porsi kata keyword yang muncul di teks • phrase = frasa persis ada • judged = ada teks yang bisa dinilai
const relevance = (query, text, judged) => {
  const tokens = queryTokens(query);
  if (!tokens.length) return { judged: false, ratio: 1, phrase: false, score: 0 };
  const h = ' ' + norm(text) + ' ';
  const phrase = h.includes(' ' + norm(query) + ' ');
  const ratio = tokens.filter(t => h.includes(' ' + t)).length / tokens.length;
  return { judged, ratio, phrase, score: (phrase ? 10 : 0) + ratio * 5 };
};

// Urutan: A cocok (frasa / ≥ separuh kata) → B belum bisa dinilai (tanpa teks) → C cocok sebagian → D tidak cocok sama sekali.
// D dibuang kalau ada hasil lain; strict (halaman Next) selalu membuang D.
const rankResults = (list, query, strict = false) => {
  const A = [], B = [], C = [], D = [];
  list.forEach((it, i) => {
    it.order = i;
    it.rel = relevance(query, `${it.title} ${it.snippet} ${it.author}`, !!norm(`${it.title} ${it.snippet}`));
    if (!it.rel.judged) B.push(it);
    else if (it.rel.phrase || it.rel.ratio >= 0.5) A.push(it);
    else if (it.rel.ratio > 0) C.push(it);
    else D.push(it);
  });
  const bySrc = (a, b) => ((a.src ?? 9) - (b.src ?? 9)) || (a.order - b.order);
  const byScore = (a, b) => (b.rel.score - a.rel.score) || bySrc(a, b);
  A.sort(byScore); C.sort(byScore); D.sort(bySrc);
  const kept = [...A, ...B, ...C];
  const out = (kept.length || strict) ? kept : D;
  return { list: out, dropped: list.length - out.length };
};

// Cek ulang setelah detail TikTok didapat (caption, musik, nama kreator)
const detailRelevance = (d, item, query) => relevance(
  query,
  `${d.title} ${d.music} ${d.nickname} ${d.uniqueId} ${item.title} ${item.snippet}`,
  !!norm(`${d.title} ${d.music} ${item.title} ${item.snippet}`)
);

// ───────────────────────── HTTP ─────────────────────────

const isTikTokHost = (host = '') => /(^|\.)(tiktok\.com|tiktokcdn[\w-]*\.com|tiktokv\.com|ibyteimg\.com|byteimg\.com|ibytedtos\.com|byteoversea\.com|muscdn\.com)$/i.test(host);
const hostOf = (url) => { try { return new URL(url).hostname; } catch { return ''; } };
const httpErr = (status) => { const e = new Error(`HTTP ${status}`); e.status = status; return e; };

// Cookie otomatis (ttwid dst) dari beranda TikTok — dipakai kalau COOKIE tidak diisi
const autoCookie = { value: '', at: 0, pending: null };
const getAutoCookie = async () => {
  // sukses disimpan 30 menit; kalau gagal (mis. diblokir) jangan dicoba lagi tiap request — tunggu 5 menit
  if (autoCookie.at && Date.now() - autoCookie.at < (autoCookie.value ? 30 : 5) * 60 * 1000) return autoCookie.value;
  if (autoCookie.pending) return autoCookie.pending;
  autoCookie.pending = (async () => {
    try {
      const res = await http('https://www.tiktok.com/', { timeout: 7000 });
      const raw = typeof res.headers.raw === 'function' ? (res.headers.raw()['set-cookie'] || []) : [];
      autoCookie.value = raw.map(c => c.split(';')[0]).filter(Boolean).join('; ');
    } catch (e) { dbg('cookie otomatis gagal', e.message); autoCookie.value = ''; }
    autoCookie.at = Date.now();
    autoCookie.pending = null;
    return autoCookie.value;
  })();
  return autoCookie.pending;
};

// Semua request lewat sini: proxy & cookie HANYA untuk host TikTok
const http = async (url, { headers = {}, timeout = 12000, cookie = false } = {}) => {
  const tt = isTikTokHost(hostOf(url));
  const h = { 'User-Agent': UA, 'Accept': HTML_ACCEPT, 'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7', ...headers };
  if (tt && cookie) { const ck = USER_COOKIE || await getAutoCookie(); if (ck) h.Cookie = ck; }
  const opts = { timeout, redirect: 'follow', headers: h };
  if (tt && proxyAgent) opts.agent = proxyAgent;
  return fetch(url, opts);
};

const getText = async (url, o = {}) => {
  const res = await http(url, o);
  if (!res.ok) throw httpErr(res.status);
  return res.text();
};

// Deteksi tipe gambar dari byte awal (termasuk AVIF/HEIC yang tidak bisa dipakai WhatsApp)
const sniffImage = (b) => {
  if (!b || b.length < 12) return '';
  if (b[0] === 0xFF && b[1] === 0xD8) return 'jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'png';
  const h4 = b.slice(0, 4).toString('latin1');
  if (h4 === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  if (h4.startsWith('GIF')) return 'gif';
  if (b.slice(4, 8).toString('latin1') === 'ftyp') {
    const brand = b.slice(8, 12).toString('latin1');
    if (/^avi[fs]$/.test(brand)) return 'avif';
    if (/^(heic|heix|hevc|hevx|mif1|msf1)$/.test(brand)) return 'heic';
  }
  return '';
};

// PENTING: Accept TANPA avif — CDN TikTok mengirim AVIF kalau diminta, dan AVIF
// itu sebelumnya ditolak sebagai "bukan gambar valid" sehingga thumbnail selalu kosong.
const fetchImageBuffer = async (url) => {
  const headers = { 'Accept': 'image/jpeg,image/png,image/webp;q=0.9,image/*;q=0.5,*/*;q=0.3' };
  if (isTikTokHost(hostOf(url))) headers.Referer = 'https://www.tiktok.com/';
  const res = await http(url, { headers, timeout: 9000 });
  if (!res.ok) throw httpErr(res.status);
  const buf = await res.buffer();
  if (buf.length > 12 * 1024 * 1024) throw new Error('terlalu besar');
  const kind = sniffImage(buf);
  if (!kind) throw new Error(`bukan gambar (${String(res.headers.get('content-type') || '?').split(';')[0]}, ${buf.length}B)`);
  if ((kind === 'avif' || kind === 'heic') && !sharp) throw new Error(`format ${kind}, butuh package sharp`);
  return { buf, kind };
};

// Samakan ke JPEG (kalau sharp ada) supaya WhatsApp selalu bisa menampilkannya
const normalizeImage = async ({ buf, kind }) => {
  if (!sharp) return buf;
  try {
    return await sharp(buf, { failOn: 'none' }).rotate().resize({ width: 720, withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
  } catch (e) {
    if (kind === 'jpeg' || kind === 'png') return buf;
    throw new Error('konversi gagal: ' + shortErr(e));
  }
};

const raceFirst = (promises) => new Promise((resolve) => {
  let left = promises.length;
  if (!left) return resolve(null);
  promises.forEach(p => p.then(v => { if (v) resolve(v); }).finally(() => { if (--left === 0) resolve(null); }));
});

// Coba semua kandidat thumbnail PARALEL, ambil yang pertama berhasil
const getThumbBuffer = async (candidates = [], diag = {}) => {
  diag.thumbFails = [];
  const list = [...new Set(candidates)].filter(u => u && /^https?:/.test(u) && !/\.heic/i.test(u)).slice(0, 6);
  if (!list.length) { diag.thumbFails.push('tidak ada URL thumbnail dari rute mana pun'); return null; }
  return raceFirst(list.map(async (u) => {
    try {
      const img = await fetchImageBuffer(u);
      const buf = await normalizeImage(img);
      return { buf, src: `${hostOf(u)} (${img.kind}, ${Math.round(buf.length / 1024)}KB)` };
    } catch (e) { diag.thumbFails.push(`${hostOf(u)}: ${shortErr(e)}`); return null; }
  }));
};

// ───────────────────────── Pencarian URL ─────────────────────────

// Bongkar link redirect milik search engine jadi URL asli
const unwrapLink = (href) => {
  href = decodeEntities(href);
  try {
    if (/bing\.com\/ck\/a/i.test(href)) {
      const u = new URL(href.startsWith('//') ? 'https:' + href : href).searchParams.get('u');
      if (u && /^a1/.test(u)) {
        const b64 = u.slice(2).replace(/-/g, '+').replace(/_/g, '/');
        return Buffer.from(b64, 'base64').toString('utf8');
      }
    }
    if (/duckduckgo\.com\/l\//i.test(href)) {
      const u = new URL(href.startsWith('//') ? 'https:' + href : href).searchParams.get('uddg');
      if (u) return u;
    }
  } catch {}
  return href;
};

const newItem = (author, id) => ({ author, id, url: `https://www.tiktok.com/@${author}/video/${id}`, title: '', snippet: '', bingThumb: '', src: 9 });

// Ambil semua URL video TikTok yang valid dari potongan HTML
const extractTikTokUrls = (html) => {
  const found = new Map();
  const add = (text) => {
    TT_VIDEO_RE.lastIndex = 0;
    let mt;
    while ((mt = TT_VIDEO_RE.exec(text)) !== null) {
      if (!found.has(mt[2])) found.set(mt[2], newItem(mt[1], mt[2]));
    }
  };
  const hrefs = html.match(/href="[^"]+"/gi) || [];
  for (const h of hrefs) add(safeDecodeURI(unwrapLink(h.slice(6, -1))));
  add(safeDecodeURI(decodeEntities(html)));
  return [...found.values()];
};

// Bing Video menyimpan metadata per hasil sebagai JSON ({"murl":"<url video>","turl":"<thumbnail>","vt":"<judul>"})
const mediaJsonItems = (html) => {
  const text = decodeEntities(html);
  const out = [];
  const re = /\{[^{}]*"murl"\s*:\s*"[^"]*tiktok\.com[^"]*"[^{}]*\}/g;
  let mt;
  while ((mt = re.exec(text)) !== null) {
    let o;
    try { o = JSON.parse(mt[0]); } catch { continue; }
    const u = TT_VIDEO_ONE.exec(safeDecodeURI(String(o.murl || '')));
    if (!u) continue;
    const it = newItem(u[1], u[2]);
    it.title = stripTags(o.vt || o.t || o.title || '');
    it.snippet = stripTags(o.desc || '');
    it.bingThumb = /^https?:/.test(o.turl || '') ? o.turl : '';
    out.push(it);
  }
  return out;
};

// Parse halaman hasil search engine: URL + judul + snippet + thumbnail bawaan Bing
const parseSearchHtml = (html) => {
  const map = new Map();
  const upsert = (v) => {
    const ex = map.get(v.id);
    if (!ex) return map.set(v.id, v);
    if (!ex.title && v.title) ex.title = v.title;
    if (!ex.snippet && v.snippet) ex.snippet = v.snippet;
    if (!ex.bingThumb && v.bingThumb) ex.bingThumb = v.bingThumb;
  };

  for (const v of mediaJsonItems(html)) upsert(v);

  const chunks = html.split(/(?=<li class="b_algo)|(?=<div class="result[ "])/i);
  for (const ch of chunks) {
    const urls = extractTikTokUrls(ch);
    if (!urls.length) continue;
    const v = urls[0];
    const t = ch.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i) || ch.match(/class="result__a"[^>]*>([\s\S]*?)<\/a>/i);
    const sn = ch.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/i)
      || ch.match(/<p[^>]*>([\s\S]*?)<\/p>/i)
      || ch.match(/class="b_caption"[^>]*>([\s\S]*?)<\/div>/i);
    v.title = t ? stripTags(t[1]) : '';
    v.snippet = sn ? stripTags(sn[1]) : '';
    const th = ch.match(/https?:\/\/[a-z0-9.\-]*mm\.bing\.net\/th[^"'\s<>]+/i);
    const th2 = ch.match(/(?:src|data-src)="(\/th\?id=[^"]+)"/i);
    v.bingThumb = th ? decodeEntities(th[0]) : (th2 ? 'https://www.bing.com' + decodeEntities(th2[1]) : '');
    upsert(v);
  }
  // Pindai seluruh halaman HANYA kalau tidak ada hasil terstruktur. Kalau tidak, link di sidebar /
  // "pencarian terkait" ikut terambil dan itulah yang memunculkan video yang tidak nyambung.
  if (!map.size) for (const v of extractTikTokUrls(html)) upsert(v);
  return [...map.values()];
};

const withSrc = (list, src) => { list.forEach(v => { v.src = src; }); return list; };   // prioritas sumber saat skor sama

const searchBing = async (q, page = 0) => {
  const url = `https://www.bing.com/search?q=${encodeURIComponent(q)}&first=${page * 10 + 1}&setlang=id&cc=ID`;
  return withSrc(parseSearchHtml(await getText(url)), 1);
};

const searchBingVideos = async (q, page = 0) => {
  const url = `https://www.bing.com/videos/search?q=${encodeURIComponent(q)}&first=${page * 35 + 1}&setlang=id&cc=ID`;
  return withSrc(parseSearchHtml(await getText(url)), 0);
};

const searchDDG = async (q) => {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=id-id`;
  return withSrc(parseSearchHtml(await getText(url)), 2);
};

// Cari URL dari semua mesin, gabungkan, buang duplikat → { list, diag }
const findVideoUrls = async (query, pages = [0, 1, 2], withExtras = true) => {
  const diag = { bingVideo: 0, bing: 0, ddg: 0, err: [], raw: 0, dropped: 0 };
  const wrap = (name, p) => p.then(list => { diag[name] += list.length; return list; })
    .catch(e => { diag.err.push(`${name}: ${shortErr(e)}`); return []; });

  // Frasa dikutip → mesin pencari wajib cocok persis (tanpa kutip, Bing melonggarkan query dan memberi video acak)
  const clean = String(query).replace(/["“”]/g, ' ').replace(/\s+/g, ' ').trim();
  const exact = `"${clean}"`;

  const jobs = [];
  if (withExtras) {
    jobs.push(wrap('bingVideo', searchBingVideos(`${exact} site:tiktok.com`, 0)));
    if (clean.includes(' ')) jobs.push(wrap('bing', searchBing(`${exact} site:tiktok.com inurl:video`, 0)));
    jobs.push(wrap('ddg', searchDDG(`site:tiktok.com ${exact}`)));
  }
  for (const p of pages) jobs.push(wrap('bing', searchBing(`${clean} site:tiktok.com inurl:video`, p)));
  // Halaman Next: ikutkan Bing Video juga, karena hasil Bing Video membawa thumbnail
  if (!withExtras && pages.length) jobs.push(wrap('bingVideo', searchBingVideos(`${exact} site:tiktok.com`, Math.floor(pages[0] / 3))));

  const merged = new Map();
  const mergeList = (list) => {
    for (const v of list) {
      const ex = merged.get(v.id);
      if (!ex) { merged.set(v.id, v); continue; }
      if (!ex.title && v.title) ex.title = v.title;
      if (!ex.snippet && v.snippet) ex.snippet = v.snippet;
      if (!ex.bingThumb && v.bingThumb) ex.bingThumb = v.bingThumb;
      if ((v.src ?? 9) < (ex.src ?? 9)) ex.src = v.src;
    }
  };
  for (const list of await Promise.all(jobs)) mergeList(list);

  // Hasil sedikit? coba variasi query lain
  if (withExtras && merged.size < 5) {
    mergeList(await wrap('bing', searchBing(`site:tiktok.com/@ ${exact}`, 0)));
  }

  // Saring & urutkan berdasarkan kecocokan dengan keyword
  const ranked = rankResults([...merged.values()], clean, !withExtras);
  diag.raw = merged.size;
  diag.dropped = ranked.dropped;
  return { list: ranked.list.slice(0, MAX_RESULTS), diag };
};

// ───────────────────────── Detail video (4 jalur paralel) ─────────────────────────

const deepFind = (obj, pred, depth = 0) => {
  if (!obj || typeof obj !== 'object' || depth > 9) return null;
  if (!Array.isArray(obj) && pred(obj)) return obj;
  for (const k of Object.keys(obj)) {
    const r = deepFind(obj[k], pred, depth + 1);
    if (r) return r;
  }
  return null;
};
const isItemStruct = (o) => typeof o.desc === 'string' && o.video && typeof o.video === 'object' && o.author;
const isEmbedVideoData = (o) => o.itemInfos && typeof o.itemInfos === 'object';

const extractJsonScripts = (html) => {
  const out = [];
  const re = /<script[^>]*\bid="(__UNIVERSAL_DATA_FOR_REHYDRATION__|SIGI_STATE|__FRONTITY_CONNECT_STATE__|__NEXT_DATA__)"[^>]*>([\s\S]*?)<\/script>/gi;
  let mt;
  while ((mt = re.exec(html)) !== null) {
    try { out.push(JSON.parse(mt[2])); } catch (e) { dbg('json script gagal', mt[1], e.message); }
  }
  return out;
};

const ldVideo = (html) => {
  const re = /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
  let mt;
  while ((mt = re.exec(html)) !== null) {
    try {
      const j = JSON.parse(mt[1]);
      const arr = Array.isArray(j) ? j : (j['@graph'] || [j]);
      const v = arr.find(x => x && /VideoObject/i.test([].concat(x['@type'] || []).join(',')));
      if (v) return v;
    } catch {}
  }
  return null;
};

const itemToPartial = (s) => {
  if (!s) return null;
  const p = { thumbs: [] };
  p.title = s.desc || '';
  const au = s.author;
  if (au && typeof au === 'object') { p.nickname = au.nickname || ''; p.uniqueId = au.uniqueId || ''; }
  else if (typeof au === 'string') p.uniqueId = au;
  p.duration = Number(s.video?.duration || 0);
  p.music = s.music?.title || '';
  p.stats = s.stats || null;
  if (!p.stats && s.statsV2) {
    p.stats = { diggCount: Number(s.statsV2.diggCount || 0), commentCount: Number(s.statsV2.commentCount || 0), playCount: Number(s.statsV2.playCount || 0), shareCount: Number(s.statsV2.shareCount || 0) };
  }
  p.createTime = Number(s.createTime || 0);
  for (const u of [s.video?.originCover, s.video?.cover, s.video?.dynamicCover]) if (u) p.thumbs.push(u);
  return p;
};

const embedToPartial = (vd) => {
  const ii = vd.itemInfos || {}, ai = vd.authorInfos || {}, mi = vd.musicInfos || {};
  const p = { thumbs: [] };
  p.title = ii.text || '';
  p.nickname = ai.nickName || '';
  p.uniqueId = ai.uniqueId || '';
  p.music = mi.musicName || '';
  p.duration = Number(ii.video?.videoMeta?.duration || 0);
  p.createTime = Number(ii.createTime || 0);
  if (ii.diggCount !== undefined || ii.playCount !== undefined) {
    p.stats = { diggCount: ii.diggCount, commentCount: ii.commentCount, playCount: ii.playCount, shareCount: ii.shareCount };
  }
  for (const u of [].concat(ii.coversOrigin || [], ii.covers || [], ii.coverUrl || [])) if (u) p.thumbs.push(u);
  return p;
};

const metaContent = (html, prop) => {
  const r = html.match(new RegExp(`<meta[^>]+(?:property|name)="${prop}"[^>]+content="([^"]*)"`, 'i'))
    || html.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="${prop}"`, 'i'));
  return r ? decodeEntities(r[1]) : '';
};

// Cadangan: og tags / JSON-LD kalau JSON rehydration tidak ada
const metaPartial = (html) => {
  const p = { thumbs: [] };
  const og = metaContent(html, 'og:image');
  if (og) p.thumbs.push(og);
  const desc = parseTikTokDesc(metaContent(html, 'og:description') || metaContent(html, 'description'));
  if (desc.caption) p.title = desc.caption;
  if (desc.likes) p.statsText = { likes: desc.likes, comments: desc.comments };
  const ld = ldVideo(html);
  if (ld) {
    if (!p.title) p.title = String(ld.description || ld.name || '').trim();
    for (const u of [].concat(ld.thumbnailUrl || [])) if (typeof u === 'string' && u) p.thumbs.push(u);
    const t = Date.parse(ld.uploadDate || '');
    if (t) p.createTime = Math.floor(t / 1000);
  }
  return p;
};

const mergePartial = (into, p) => {
  if (!p) return into;
  for (const k of ['title', 'nickname', 'uniqueId', 'music']) if (!into[k] && p[k]) into[k] = p[k];
  for (const k of ['duration', 'createTime', 'stats', 'statsText']) if (!into[k] && p[k]) into[k] = p[k];
  for (const u of p.thumbs || []) if (u && !into.thumbs.includes(u)) into.thumbs.push(u);
  return into;
};

const PRIVATE_CODES = new Set([10204, 10216, 10222]);   // tidak ada / dihapus / privat

// Jalur 1: halaman video (JSON rehydration + og tags + JSON-LD)
const fromPage = async (item) => {
  let html;
  try {
    html = await getText(item.url, { cookie: true, timeout: 10000, headers: { 'Referer': 'https://www.tiktok.com/', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Site': 'same-origin' } });
  } catch (e) {
    if (e.status === 404) return { unavailable: true, thumbs: [] };
    throw e;
  }

  const p = { thumbs: [] };
  for (const json of extractJsonScripts(html)) {
    const vd = json?.__DEFAULT_SCOPE__?.['webapp.video-detail'];
    let st = vd?.itemInfo?.itemStruct || null;
    if (!st && vd && PRIVATE_CODES.has(Number(vd.statusCode))) return { unavailable: true, thumbs: [] };
    if (!st) st = deepFind(json, isItemStruct);
    if (st) mergePartial(p, itemToPartial(st));
  }
  mergePartial(p, metaPartial(html));

  if (!p.title && !p.thumbs.length && !p.stats && !p.statsText && !p.nickname) {
    throw new Error(/captcha|verify-bar|tiktok-verify|Verify to continue/i.test(html) ? 'captcha / diblokir' : 'halaman tanpa data video');
  }
  return p;
};

// Jalur 2: halaman embed (biasanya lebih longgar dari halaman utama)
const fromEmbed = async (item) => {
  const html = await getText(`https://www.tiktok.com/embed/v2/${item.id}`, { timeout: 10000, headers: { 'Referer': 'https://www.tiktok.com/' } });
  const p = { thumbs: [] };
  for (const json of extractJsonScripts(html)) {
    const vd = deepFind(json, isEmbedVideoData);
    if (vd) { mergePartial(p, embedToPartial(vd)); break; }
    const st = deepFind(json, isItemStruct);
    if (st) { mergePartial(p, itemToPartial(st)); break; }
  }
  mergePartial(p, metaPartial(html));
  if (!p.title && !p.thumbs.length && !p.nickname) throw new Error('embed tanpa data video');
  return p;
};

// Jalur 3: endpoint item/detail milik web TikTok (butuh cookie yang valid, sering kosong tanpa itu)
const fromApi = async (item) => {
  const txt = await getText(
    `https://www.tiktok.com/api/item/detail/?aid=1988&app_name=tiktok_web&device_platform=web_pc&itemId=${item.id}`,
    { cookie: true, timeout: 10000, headers: { 'Referer': item.url, 'Accept': 'application/json, text/plain, */*' } }
  );
  if (!txt || txt.length < 5) throw new Error('respons kosong (butuh cookie valid)');
  const j = JSON.parse(txt);
  const st = j?.itemInfo?.itemStruct;
  if (!st) throw new Error(j?.statusMsg || `tanpa itemStruct (status ${j?.statusCode ?? '?'})`);
  return itemToPartial(st);
};

// Jalur 4: oEmbed resmi TikTok (paling jarang diblokir)
const fromOEmbed = async (item) => {
  const res = await http(`https://www.tiktok.com/oembed?url=${encodeURIComponent(item.url)}`, { timeout: 10000, headers: { 'Accept': 'application/json' } });
  if (!res.ok) throw httpErr(res.status);
  const o = await res.json();
  if (!o || (!o.title && !o.thumbnail_url && !o.author_name)) throw new Error(o?.message || 'respons oEmbed kosong');
  const uid = o.author_unique_id || (String(o.author_url || '').match(/@([\w.\-]+)/) || [])[1] || '';
  return { title: o.title || '', nickname: o.author_name || '', uniqueId: uid, thumbs: o.thumbnail_url ? [o.thumbnail_url] : [] };
};

const gotList = (p) => [p.title && 'judul', p.thumbs && p.thumbs.length && 'thumb', (p.stats || p.statsText) && 'statistik', p.duration && 'durasi', p.music && 'musik'].filter(Boolean);

const runRoute = async (name, fn, item) => {
  const t0 = Date.now();
  try {
    const p = await fn(item);
    const ms = Date.now() - t0;
    if (!p) return { name, ok: false, why: 'kosong', ms };
    if (p.unavailable) return { name, ok: false, why: 'video dihapus / privat', ms, p };
    return { name, ok: true, ms, p, got: gotList(p) };
  } catch (e) { return { name, ok: false, why: shortErr(e), ms: Date.now() - t0 }; }
};

const getVideoDetail = async (item) => {
  const d = {
    url: item.url, id: item.id,
    uniqueId: '', nickname: '', title: '', duration: 0, music: '',
    stats: null, statsText: null, createTime: 0, thumbs: [], unavailable: false, detailOk: false,
    diag: { routes: [], captionSrc: '', thumbSrc: '', thumbFails: [], uploadErr: '' }
  };

  const runs = await Promise.all([
    runRoute('page', fromPage, item), runRoute('embed', fromEmbed, item),
    runRoute('api', fromApi, item), runRoute('oembed', fromOEmbed, item)
  ]);
  d.diag.routes = runs.map(r => ({ name: r.name, ok: r.ok, why: r.why, ms: r.ms, got: r.got || [] }));
  d.detailOk = runs.some(r => r.ok);

  for (const r of runs) {
    const p = r.p;
    if (!p) continue;
    if (p.unavailable) { d.unavailable = true; continue; }
    if (!d.title && p.title) d.diag.captionSrc = r.name;
    mergePartial(d, p);
  }
  for (const k of ['title', 'nickname', 'uniqueId', 'music']) d[k] = String(d[k] || '').trim();
  d.thumbs = d.thumbs.filter(u => /^https?:/.test(u));
  // Kalau ada jalur yang berhasil kasih data, jangan anggap video tidak tersedia
  if (d.title || d.thumbs.length || d.duration) d.unavailable = false;

  // ── Fallback terakhir: data dari hasil search engine ──
  if (!d.title) {
    const fromSn = captionFromSnippet(item.snippet);
    const fromTi = captionFromTitle(item.title, item.author);
    if (!looksLikeNameOnly(fromSn)) { d.title = fromSn; d.diag.captionSrc = 'snippet search engine'; }
    else if (!looksLikeNameOnly(fromTi)) { d.title = fromTi; d.diag.captionSrc = 'judul search engine'; }
  }
  if (!d.nickname) {
    const nm = cleanTitle(item.title).match(/^(.+?)\s*\(@[\w.\-]+\)/);
    if (nm) d.nickname = nm[1].trim();
  }
  if (!d.statsText && !d.stats) {
    const st = parseTikTokDesc(item.snippet);
    if (st.likes) d.statsText = { likes: st.likes, comments: st.comments };
  }
  if (item.bingThumb) d.thumbs.push(item.bingThumb);

  d.uniqueId = d.uniqueId || item.author;
  d.nickname = d.nickname || d.uniqueId;
  return d;
};

// ───────────────────────── Tampilan ─────────────────────────

const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

const buildCaption = (v, index, total, query) => {
  const L = [];
  const emptyDesc = v.detailOk ? '_(video tanpa deskripsi)_' : '_(deskripsi tidak bisa diambil)_';
  L.push('🎬 *T I K T O K  S E A R C H*');
  L.push('━━━━━━━━━━━━━━━━━━━━━');
  L.push('');
  L.push('📝 *Deskripsi*');
  L.push(`> ${v.title ? cut(v.title.replace(/\s*\n\s*/g, ' '), 350) : emptyDesc}`);
  L.push('');
  L.push(`👤 *Kreator*  : ${v.nickname}${v.uniqueId && v.uniqueId !== v.nickname ? ` _(@${v.uniqueId})_` : ''}`);
  if (v.duration) L.push(`⏱️ *Durasi*   : ${fmtDuration(v.duration)}`);
  if (v.music) L.push(`🎵 *Musik*    : ${cut(v.music, 80)}`);
  if (v.createTime) L.push(`📅 *Upload*   : ${fmtDate(v.createTime)}`);

  let stat = '';
  if (v.stats) {
    const parts = [];
    if (v.stats.diggCount !== undefined) parts.push(`❤️ ${fmtNum(v.stats.diggCount)}`);
    if (v.stats.commentCount !== undefined) parts.push(`💬 ${fmtNum(v.stats.commentCount)}`);
    if (v.stats.playCount !== undefined) parts.push(`👁️ ${fmtNum(v.stats.playCount)}`);
    if (v.stats.shareCount !== undefined) parts.push(`🔁 ${fmtNum(v.stats.shareCount)}`);
    stat = parts.join('   ');
  } else if (v.statsText) {
    stat = `❤️ ${v.statsText.likes}   💬 ${v.statsText.comments}`;
  }
  if (stat) { L.push(''); L.push('📊 *Statistik*'); L.push(stat); }

  L.push('');
  L.push('🔗 *Link*');
  L.push(v.url);
  L.push('');
  L.push('━━━━━━━━━━━━━━━━━━━━━');
  L.push(`📍 Hasil *${index + 1}* dari *${total}*  •  🔎 _${cut(query, 40)}_`);
  return L.join('\n');
};

// Laporan diagnosa (tidak memuat cookie / alamat proxy)
const buildDiagReport = (v, searchDiag, query = '') => {
  const dg = v.diag, sd = searchDiag || { bingVideo: 0, bing: 0, ddg: 0, err: [], raw: 0, dropped: 0 };
  const L = ['🛠️ *TikTok Search • Diagnosa*', ''];
  L.push(`🔎 Pencarian: bing-video ${sd.bingVideo} • bing ${sd.bing} • ddg ${sd.ddg}`);
  L.push(`🎯 Relevansi: kata kunci [${queryTokens(query).join(', ')}] → ${sd.raw - sd.dropped} dipakai dari ${sd.raw} hasil mentah${dg.skipped ? `, ${dg.skipped} dilewati (dihapus / di luar topik)` : ''}`);
  if (sd.err.length) L.push(`⚠️ ${sd.err.join('; ')}`);
  L.push(`🌐 Proxy: ${proxyAgent ? 'aktif' : (CONFIG.PROXY ? 'diisi tapi package belum terpasang' : 'tidak dipakai')} • Cookie: ${USER_COOKIE ? 'dari config' : (autoCookie.value ? 'otomatis' : 'tidak ada')}`);
  L.push('', '*Rute detail TikTok*');
  for (const r of dg.routes) L.push(`${r.ok ? '✅' : '❌'} ${r.name} (${r.ms}ms) → ${r.ok ? (r.got.join(', ') || 'ok') : r.why}`);
  L.push('', `📝 Caption: ${v.title ? 'dari ' + (dg.captionSrc || '?') : 'KOSONG'}`);
  L.push(`🖼️ Thumbnail: ${dg.thumbSrc ? 'dari ' + dg.thumbSrc : 'GAGAL'}`);
  if (!dg.thumbSrc) for (const f of dg.thumbFails.slice(0, 5)) L.push(`• ${f}`);
  if (dg.uploadErr) L.push(`📤 Upload ke WhatsApp gagal: ${dg.uploadErr}`);
  if (!sharp) L.push('ℹ️ package sharp tidak terpasang (konversi AVIF/WebP ke JPEG nonaktif)');
  return L.join('\n');
};

// ───────────────────────── Download MP4 / MP3 (API Neoxr) ─────────────────────────
// Dipanggil tombol "🎥 Download MP4" (.ttsmp4 <url>) dan "🎵 Download MP3" (.ttsmp3 <url>)
// Butuh  global.neoxrKey  di config.js

const TT_ANY_URL = /https?:\/\/(?:[\w-]+\.)?tiktok\.com\/\S+/i;

// Panggil Neoxr → { video, audio, caption, username }
const neoxrTikTok = async (url) => {
  const apikey = global.neoxrKey;
  if (!apikey) throw 'global.neoxrKey belum tersedia. Tambahkan API key Neoxr di config.js.';
  const api = `https://api.neoxr.eu/api/tiktok?url=${encodeURIComponent(url)}&apikey=${encodeURIComponent(apikey)}`;
  const res = await fetch(api, { timeout: 30000, headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' } });
  if (!res.ok) throw `API Neoxr HTTP ${res.status}`;
  const body = await res.json().catch(() => null);
  if (!body || !body.status) throw `API Neoxr gagal: ${(body && (body.message || body.msg)) || 'tanpa pesan'}`;
  const d = body.data || {};
  return {
    video: d.video || d.url || d.play || null,
    audio: d.audio || d.music?.url || d.music?.playUrl || null,
    caption: String(d.caption || d.title || d.desc || '').replace(/\s*\n\s*/g, ' ').trim(),
    username: d.author?.uniqueId || d.username || '',
    cover: d.cover || d.thumbnail || d.thumb || d.origin_cover || d.dynamic_cover || ''
  };
};

// Kirim lewat URL; kalau gagal, unduh dulu lalu kirim sebagai buffer
const sendMedia = async (conn, m, kind, src, extra = {}) => {
  try {
    await conn.sendMessage(m.chat, { [kind]: { url: src }, ...extra }, { quoted: m });
  } catch (e) {
    log('kirim via URL gagal, coba buffer:', shortErr(e));
    const res = await fetch(src, { timeout: 60000, headers: { 'User-Agent': UA } });
    if (!res.ok) throw `Gagal mengunduh file (HTTP ${res.status}).`;
    await conn.sendMessage(m.chat, { [kind]: await res.buffer(), ...extra }, { quoted: m });
  }
};

// Fallback MP3: kalau Neoxr tidak memberi audio, ekstrak dari video pakai ffmpeg
const videoToMp3Buffer = async (videoUrl) => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const { promisify } = require('util');
  const execP = promisify(require('child_process').exec);
  const stamp = Date.now();
  const inFile = path.join(os.tmpdir(), `ttsearch_${stamp}.mp4`);
  const outFile = path.join(os.tmpdir(), `ttsearch_${stamp}.mp3`);
  try {
    const res = await fetch(videoUrl, { timeout: 60000, headers: { 'User-Agent': UA } });
    if (!res.ok) throw 'Gagal mengambil video untuk diubah ke MP3.';
    fs.writeFileSync(inFile, await res.buffer());
    await execP(`ffmpeg -y -i "${inFile}" -vn -acodec libmp3lame -b:a 192k "${outFile}"`);
    if (!fs.existsSync(outFile)) throw 'FFmpeg gagal menghasilkan MP3.';
    return fs.readFileSync(outFile);
  } finally {
    try { fs.existsSync(inFile) && fs.unlinkSync(inFile); } catch {}
    try { fs.existsSync(outFile) && fs.unlinkSync(outFile); } catch {}
  }
};

const downloadTikTok = async (conn, m, text, type) => {
  const url = (String(text).match(TT_ANY_URL) || [])[0];
  if (!url) throw '🚩 *Link TikTok tidak valid!*';
  try {
    await react(conn, m, '⏳');
    const r = await neoxrTikTok(url);
    const name = (r.username || 'TikTok').replace(/[^\w.\-]+/g, '_').slice(0, 30);

    if (type === 'mp3') {
      if (r.audio) {
        await sendMedia(conn, m, 'audio', r.audio, { mimetype: 'audio/mpeg', fileName: `${name}.mp3`, ptt: false });
      } else if (r.video) {
        const buf = await videoToMp3Buffer(r.video);
        await conn.sendMessage(m.chat, { audio: buf, mimetype: 'audio/mpeg', fileName: `${name}.mp3`, ptt: false }, { quoted: m });
      } else throw 'Audio dan video TikTok tidak tersedia.';
    } else {
      if (!r.video) throw 'Video TikTok tidak tersedia / tidak bisa diunduh.';
      const cap = `🎥 *TikTok MP4*${r.username ? `\n👤 @${r.username}` : ''}${r.caption ? `\n📝 ${cut(r.caption, 300)}` : ''}`;
      await sendMedia(conn, m, 'video', r.video, { mimetype: 'video/mp4', fileName: `${name}.mp4`, caption: cap });
    }
    await react(conn, m, '✅');
  } catch (e) {
    log('download gagal:', typeof e === 'string' ? e : ((e && e.stack) || e));
    await react(conn, m, '❌');
    throw typeof e === 'string' ? `🚩 *${e}*` : `🚩 *Gagal mengunduh ${type === 'mp3' ? 'audio' : 'video'}!*`;
  }
};

// ───────────────────────── Thumbnail per video ─────────────────────────
// Tiap hasil punya thumbnail sendiri. Urutan sumber:
//  1. thumbnail dari detail TikTok + thumbnail Bing milik video itu
//  2. cari khusus video ini di Bing Video
//  3. cover dari API Neoxr (kalau global.neoxrKey ada)
// Hasil di-cache per video, dan gambar yang sama persis dengan hasil lain ditolak.

const findBingThumbFor = async (item) => {
  for (const q of [item.url, `site:tiktok.com/@${item.author}/video/${item.id}`]) {
    try {
      const hit = (await searchBingVideos(q, 0)).find(v => v.id === item.id && v.bingThumb);
      if (hit) return hit.bingThumb;
    } catch {}
  }
  return '';
};

const getItemThumb = async (session, item, video) => {
  if (item.thumbCache) return item.thumbCache;
  const crypto = require('crypto');
  session.thumbHashes = session.thumbHashes || {};
  const fails = [];
  const attempt = async (urls) => {
    if (!urls.length) return null;
    const t = await getThumbBuffer(urls, video.diag);
    fails.push(...(video.diag.thumbFails || []));
    if (!t) return null;
    const h = crypto.createHash('md5').update(t.buf).digest('hex');
    if (session.thumbHashes[h] && session.thumbHashes[h] !== item.id) { fails.push('gambar sama dengan hasil lain'); return null; }
    session.thumbHashes[h] = item.id;
    return t;
  };

  let thumb = await attempt(video.thumbs);
  if (!thumb) {
    const bt = await findBingThumbFor(item);
    thumb = await attempt(bt ? [bt] : []);
  }
  if (!thumb && global.neoxrKey) {
    try {
      const r = await neoxrTikTok(item.url);
      thumb = await attempt(r.cover ? [r.cover] : []);
    } catch (e) { fails.push('neoxr: ' + shortErr(e)); }
  }
  video.diag.thumbFails = fails;
  if (thumb) item.thumbCache = thumb;
  return thumb;
};

// ───────────────────────── Sesi ─────────────────────────

const clearSession = (jid) => {
  if (searchSessions[jid]?.timer) clearTimeout(searchSessions[jid].timer);
  delete searchSessions[jid];
};

const armSessionTimer = (conn, m) => {
  const s = searchSessions[m.sender];
  if (!s) return;
  if (s.timer) clearTimeout(s.timer);
  s.timer = setTimeout(() => {
    conn.sendMessage(m.chat, { text: `⏳ @${m.sender.split('@')[0]} Sesi Pencarian Sudah Habis`, mentions: [m.sender] }).catch(() => {});
    delete searchSessions[m.sender];
  }, SESSION_TTL);
};

// ───────────────────────── Handler ─────────────────────────

let handler = async (m, { conn, text, usedPrefix, command }) => {
  manager.activity.log('system', 'api-plugin-call', { plugin: 'search-tiktok', chat: m.chat }, m.sender)
  let cmd = command.toLowerCase();

  // Tombol download di hasil pencarian (tidak butuh sesi pencarian)
  if (cmd === 'ttsmp4' || cmd === 'ttsmp3') {
    if (!text) throw `乂  *T I K T O K  D O W N L O A D*\n\n◦ *Contoh:* ${usedPrefix}${cmd} https://www.tiktok.com/@user/video/123`;
    return downloadTikTok(conn, m, text, cmd === 'ttsmp3' ? 'mp3' : 'mp4');
  }

  if (!text) throw `乂  *T I K T O K  S E A R C H*\n\n◦ *Contoh:* ${usedPrefix}tts anime\n◦ *Diagnosa:* ${usedPrefix}tts anime -d`;

  // Flag diagnosa: tambahkan -d di akhir keyword
  const DEBUG_FLAG = /(?:^|\s)(?:--debug|-d)\s*$/i;
  const debugFlag = DEBUG_FLAG.test(text);
  text = text.replace(DEBUG_FLAG, '').trim();
  if (!text) throw `乂  *T I K T O K  S E A R C H*\n\n◦ *Contoh:* ${usedPrefix}tts anime`;

  if (cmd === 'ttsnext' && !searchSessions[m.sender]) {
    return m.reply('⏳ Sesi pencarian telah habis. Silakan ketik perintah pencarian baru dari awal.');
  }

  try {
    await react(conn, m, '⏳');

    let session = searchSessions[m.sender];
    const isNext = cmd === 'ttsnext' && session && session.query === text.trim().toLowerCase();

    if (!isNext) {
      // Pencarian baru
      const { list, diag } = await findVideoUrls(text, [0, 1, 2], true);
      log(`cari "${text}": bing-video ${diag.bingVideo}, bing ${diag.bing}, ddg ${diag.ddg} → ${list.length} unik${diag.err.length ? ' | ' + diag.err.join('; ') : ''}`);
      if (!list.length) {
        if (debugFlag) await m.reply(`🛠️ *Diagnosa pencarian*\nbing-video ${diag.bingVideo} • bing ${diag.bing} • ddg ${diag.ddg}\n${diag.err.join('\n') || '(tidak ada error HTTP — kemungkinan halaman captcha / tanpa hasil)'}`);
        throw 'Video tidak ditemukan!';
      }
      clearSession(m.sender);
      session = searchSessions[m.sender] = { query: text.trim().toLowerCase(), list, index: 0, page: 3, timer: null, debug: debugFlag, searchDiag: diag };
    } else {
      // Next: lanjut ke hasil berikutnya, kalau habis ambil halaman search berikutnya
      session.index++;
      if (session.index >= MAX_RESULTS) {
        session.index = Math.min(session.list.length, MAX_RESULTS) - 1;
        armSessionTimer(conn, m);
        await react(conn, m, '⚠️');
        return m.reply(`📭 Batas *${MAX_RESULTS}* hasil per pencarian sudah tercapai. Coba keyword yang berbeda.`);
      }
      if (session.index >= session.list.length) {
        const more = await findVideoUrls(text, [session.page, session.page + 1], false).then(r => r.list).catch(() => []);
        session.page += 2;
        const seen = new Set(session.list.map(v => v.id));
        const fresh = more.filter(v => !seen.has(v.id));
        if (!fresh.length) {
          session.index = session.list.length - 1;
          armSessionTimer(conn, m);
          await react(conn, m, '⚠️');
          return m.reply('📭 Sudah tidak ada video lain untuk keyword ini. Coba keyword yang berbeda.');
        }
        session.list.push(...fresh.slice(0, MAX_RESULTS - session.list.length));
      }
    }

    // Lewati video yang jelas sudah dihapus/privat (maksimal 3x), selain itu tampilkan apa adanya
    // Lewati juga video yang setelah detailnya diambil ternyata sama sekali tidak nyambung dengan keyword
    let video = null, skipped = 0;
    for (let tries = 0; tries < 3 && session.index < session.list.length; tries++) {
      const item = session.list[session.index];
      const d = await getVideoDetail(item);
      const rel = detailRelevance(d, item, session.query);
      const offTopic = rel.judged && rel.ratio === 0;
      if ((d.unavailable || offTopic) && session.index < session.list.length - 1) { session.index++; skipped++; continue; }
      video = d;
      break;
    }
    if (!video) {
      session.index = Math.min(session.index, session.list.length - 1);
      video = await getVideoDetail(session.list[session.index]);
    }
    video.diag.skipped = skipped;

    // Thumbnail → header gambar (kalau gagal, kirim tanpa gambar)
    let header = { hasMediaAttachment: false };
    const thumb = await getItemThumb(session, session.list[session.index], video);
    if (thumb) {
      try {
        const media = await prepareWAMessageMedia({ image: thumb.buf }, { upload: conn.waUploadToServer });
        header = { hasMediaAttachment: true, ...media };
        video.diag.thumbSrc = thumb.src;
      } catch (e) { video.diag.uploadErr = shortErr(e); dbg('upload thumbnail gagal', e.message); }
    }

    log(`${video.id} | ${video.diag.routes.map(r => `${r.name}${r.ok ? '✓' : '✗(' + r.why + ')'}`).join(' ')} | caption=${video.title ? 'ya[' + video.diag.captionSrc + ']' : 'KOSONG'} thumb=${video.diag.thumbSrc || 'GAGAL[' + (video.diag.uploadErr || video.diag.thumbFails.join('; ')) + ']'}`);

    const capt = buildCaption(video, session.index, session.list.length, session.query);

    let msg = generateWAMessageFromContent(m.chat, {
      viewOnceMessage: { message: {
        messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
        interactiveMessage: {
          contextInfo: { mentionedJid: [m.sender] },
          body: { text: capt },
          footer: { text: '🌟 Harps Bot • TikTok Search' },
          header,
          nativeFlowMessage: {
            buttons: [
              { name: "quick_reply", buttonParamsJson: JSON.stringify({ display_text: "🎥 Download MP4", id: `${usedPrefix}ttsmp4 ${video.url}` }) },
              { name: "quick_reply", buttonParamsJson: JSON.stringify({ display_text: "🎵 Download MP3", id: `${usedPrefix}ttsmp3 ${video.url}` }) },
              { name: "quick_reply", buttonParamsJson: JSON.stringify({ display_text: "⏭️ Next Video", id: `${usedPrefix}ttsnext ${session.query}` }) },
              { name: "cta_url", buttonParamsJson: JSON.stringify({ display_text: "🔗 Buka di TikTok", url: video.url, merchant_url: video.url }) }
            ]
          }
        }
      } }
    }, { quoted: m });

    await conn.relayMessage(m.chat, msg.message, { messageId: msg.key.id, additionalNodes: buildInteractiveAdditionalNodes(m.chat, msg.message) });
    await react(conn, m, '✅');
    armSessionTimer(conn, m);

    if (debugFlag || session.debug) await m.reply(buildDiagReport(video, session.searchDiag, session.query));
  } catch (error) {
    log('gagal:', typeof error === 'string' ? error : ((error && error.stack) || error));
    await react(conn, m, '❌');
    throw typeof error === 'string' ? `🚩 *${error}*` : `🚩 *Gagal mencari video!*`;
  }
};

handler.help = ['tts <keyword>'];
handler.tags = ['search', 'internet', 'tools'];
handler.command = /^(tiktoksearch|ttsearch|tts|ttsnext|ttsmp4|ttsmp3)$/i;
handler.limit = true;
handler.group = false;
handler.premium = false;

module.exports = handler;
