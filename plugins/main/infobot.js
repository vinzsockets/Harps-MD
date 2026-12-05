/*
 * plugins/info/infobot.js
 * ----------------------------------------------------------------------------
 * .infobot  -> kirim menu web (Beranda, Kategori, Semua, Profil) sebagai pesan
 *              rich-response HTML, sama caranya seperti game-dino.js.
 *
 * Yang dibaca otomatis saat command dijalankan:
 *   - Daftar command : dari global.plugins (handler.help / tags / limit / premium),
 *                      lewat HarpsManager.menuPlugins(conn) kalau tersedia, jadi
 *                      aturan Jadibot & plugin disabled tetap sama seperti menu.js
 *   - Profil user    : global.db.data.users[m.sender] (nama, level, exp, money, bank,
 *                      limit, premium) + peringkat dari urutan exp + foto profil WA
 *   - Info bot       : uptime, total user, total fitur, prefix, mode, versi
 * Tampilan: 3 tema, dipilih lewat config.js  ->  global.modeui = 1 (Ocean) | 2 (Neobrutalism) | 3 (Aurora)
 * Data disuntik ke halaman sebagai JSON, jadi tampilannya selalu sesuai milik pengirim.
 * ----------------------------------------------------------------------------
 */
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { generateWAMessageFromContent } = require('@vinzsocket/baileys')

const root = (...p) => path.join(process.cwd(), ...p)
const safeRequire = rel => { try { return require(root(rel)) } catch { return null } }

/* ===== PENGATURAN ===== */
const SETTINGS = {
  defaultUi: 3,             // dipakai kalau global.modeui di config.js kosong / tidak valid
  avatarSize: 160,          // foto profil diperkecil biar pesan tidak berat
  avatarTimeoutMs: 8000,
  maxAvatarBytes: 90 * 1024 // kalau tidak bisa diperkecil & lebih besar dari ini, pakai gambar default
}

/* tag plugin -> nama kategori, ikon (nama simbol SVG di halaman), deskripsi */
const CAT_META = {
  main:       ['MAIN',       'home',       'Menu utama dan perintah dasar bot'],
  info:       ['INFO',       'info',       'Lihat status, ping, profil, dan info bot'],
  ai:         ['AI',         'bolt',       'Chat AI, gambar AI, dan asisten pintar'],
  search:     ['SEARCH',     'search',     'Cari info, gambar, lagu, dan lainnya'],
  downloader: ['DOWNLOADER', 'download',   'Download video, audio, dan gambar'],
  database:   ['DATABASE',   'chart',      'Data dan statistik bot'],
  rpg:        ['RPG',        'trophy',     'Petualangan, mining, dan ekonomi RPG'],
  rpgG:       ['RPG GUILD',  'users',      'Guild dan kegiatan bersama di RPG'],
  sticker:    ['STIKER',     'palette',    'Buat stiker keren dari foto dan video'],
  canvas:     ['CANVAS',     'image',      'Kartu dan gambar buatan canvas'],
  advanced:   ['ADVANCED',   'sliders',    'Fitur lanjutan'],
  xp:         ['EXP',        'chart',      'Level, exp, dan peringkat'],
  fun:        ['FUN',        'smile',      'Kumpulan hiburan dan candaan'],
  game:       ['GAME',       'gamepad',    'Main game seru, kumpulkan hadiah'],
  github:     ['GITHUB',     'terminal',   'Fitur seputar GitHub'],
  group:      ['GRUP',       'users',      'Kelola grup dengan fitur admin lengkap'],
  image:      ['GAMBAR',     'image',      'Edit foto, filter, dan efek'],
  internet:   ['INTERNET',   'search',     'Cari dan cek hal di internet'],
  islam:      ['ISLAMI',     'mosque',     'Jadwal sholat, doa, dan Al-Quran'],
  kerang:     ['KERANG',     'dice',       'Tanya kerang ajaib'],
  maker:      ['MAKER',      'palette',    'Buat gambar dan teks bergaya'],
  news:       ['NEWS',       'file',       'Berita terbaru'],
  admin:      ['ADMIN',      'crown',      'Perintah khusus admin grup'],
  owner:      ['OWNER',      'crown',      'Perintah khusus pemilik bot'],
  voice:      ['AUDIO',      'headphones', 'Ubah suara dan efek audio'],
  quotes:     ['QUOTES',     'file',       'Kata-kata dan kutipan'],
  store:      ['STORE',      'cart',       'Toko, katalog, dan pembelian'],
  stalk:      ['STALKER',    'search',     'Cek profil akun media sosial'],
  shortlink:  ['SHORT LINK', 'terminal',   'Pendekkan dan atur tautan'],
  tools:      ['TOOLS',      'toolbox',    'Alat bantu serbaguna untuk sehari-hari'],
  anonymous:  ['ANONYMOUS',  'user',       'Chat anonim dengan teman baru'],
  '':         ['LAINNYA',    'folder',     'Fitur tanpa kategori']
}
const CAT_ORDER = Object.keys(CAT_META)

/* Mode tampilan, diatur dari config.js:  global.modeui = 1 | 2 | 3 */
const UI_NAMES = { 1: 'Ocean', 2: 'Neobrutalism', 3: 'Aurora' }
function readUiMode() {
  const raw = global.modeui ?? global['mode-ui'] ?? global.modeUI ?? global.uimode
  const n = parseInt(raw, 10)
  return UI_NAMES[n] ? n : SETTINGS.defaultUi
}

const hasTag = (plugin, tag) => (Array.isArray(plugin.tags) ? plugin.tags : [plugin.tags]).includes(tag)
const isOwnerOnly = plugin => hasTag(plugin, 'owner') || plugin.owner === true || plugin.rowner === true
const asArray = v => (Array.isArray(v) ? v : [v]).filter(Boolean)

/* ===== BACA COMMAND ===== */
function readCategories(conn, isOwner, prefix) {
  let plugins = null
  try {
    const core = safeRequire('lib/Harps-Core')
    if (core && core.HarpsManager && typeof core.HarpsManager.menuPlugins === 'function') {
      plugins = core.HarpsManager.menuPlugins(conn)
    }
  } catch (e) { console.error('[infobot] menuPlugins gagal, pakai fallback:', e.message) }
  if (!plugins) plugins = Object.values(global.plugins || {}).filter(p => p && !p.disabled)

  const canSeeOwner = !conn.jadibot || !!isOwner
  const buckets = new Map()

  for (const plugin of plugins) {
    if (!plugin || plugin.disabled) continue
    if (!canSeeOwner && isOwnerOnly(plugin)) continue
    const helps = asArray(plugin.help)
    if (!helps.length) continue
    const tags = Array.isArray(plugin.tags) && plugin.tags.length ? plugin.tags.map(t => t || '') : ['']
    const flag = (plugin.limit ? 1 : 0) | (plugin.premium ? 2 : 0)
    const usePrefix = !('customPrefix' in plugin)

    for (const tag of tags) {
      if (!buckets.has(tag)) buckets.set(tag, new Map())
      const bucket = buckets.get(tag)
      for (const h of helps) {
        const cmd = String(h)
        bucket.set(usePrefix ? prefix + cmd : cmd, flag)
      }
    }
  }

  const keys = [...buckets.keys()].sort((a, b) => {
    const ia = CAT_ORDER.indexOf(a), ib = CAT_ORDER.indexOf(b)
    if (ia === -1 && ib === -1) return a.localeCompare(b)
    if (ia === -1) return 1
    if (ib === -1) return -1
    return ia - ib
  })

  return keys.map(tag => {
    const meta = CAT_META[tag] || [String(tag).toUpperCase(), 'folder', 'Kumpulan fitur ' + tag]
    const cmds = [...buckets.get(tag).entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([c, f]) => [c, f])
    return { name: meta[0], icon: meta[1], desc: meta[2], cmds }
  })
}

/* ===== BACA PROFIL USER ===== */
async function readAvatar(conn, jid) {
  // Tidak punya foto / privasi / gagal diambil -> assets/image/anonim.jpg
  // (kalau file itu tidak ada, halaman memakai siluet abu-abu bawaan)
  const fallback = () => {
    for (const [file, mime] of [['anonim.jpg', 'image/jpeg']]) {
      try {
        const buf = fs.readFileSync(root('assets', 'image', file))
        return 'data:' + mime + ';base64,' + buf.toString('base64')
      } catch {}
    }
    return ''
  }
  try {
    let url = null
    for (const type of ['image', 'preview']) {
      try { url = await conn.profilePictureUrl(jid, type); if (url) break } catch {}
    }
    if (!url) return fallback()
    const res = await fetch(url, { signal: AbortSignal.timeout(SETTINGS.avatarTimeoutMs) })
    if (!res.ok) return fallback()
    const raw = Buffer.from(await res.arrayBuffer())

    let lib = null
    try { lib = require('@napi-rs/canvas') } catch { try { lib = require('canvas') } catch {} }
    if (lib) {
      try {
        const img = await lib.loadImage(raw)
        const S = SETTINGS.avatarSize
        const cv = lib.createCanvas(S, S)
        const ctx = cv.getContext('2d')
        const side = Math.min(img.width, img.height)
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S)
        return 'data:image/jpeg;base64,' + cv.toBuffer('image/jpeg').toString('base64')
      } catch (e) { /* lanjut ke gambar asli */ }
    }
    if (raw.length <= SETTINGS.maxAvatarBytes) return 'data:image/jpeg;base64,' + raw.toString('base64')
    return fallback()
  } catch {
    return fallback()
  }
}

async function readUser(conn, m, { isOwner, isPrems }) {
  const users = (global.db && global.db.data && global.db.data.users) || {}
  const u = users[m.sender] || {}
  const lv = safeRequire('lib/levelling')

  const level = Number(u.level) || 0
  const exp = Number(u.exp) || 0
  let expNow = exp, expMax = 100000
  try {
    if (lv && typeof lv.xpRange === 'function') {
      const r = lv.xpRange(level, global.multiplier || 1)
      expNow = Math.min(r.xp, Math.max(0, exp - r.min))
      expMax = Math.max(1, r.xp)
    }
  } catch {}

  const ids = Object.keys(users)
  const ranked = ids.sort((a, b) => (users[b].exp || 0) - (users[a].exp || 0))
  const idx = ranked.indexOf(m.sender)

  // Nama hanya dipakai kalau user sudah terdaftar & bukan sekadar nomor; selain itu "User"
  let name = u.registered ? String(u.name || '').trim() : ''
  if (!name || name === 'undefined' || /^[+\d\s\-().@]+$/.test(name)) name = 'User'
  name = name.slice(0, 40)

  const isPremium = !!(u.premium || isPrems)
  return {
    totalUser: ids.length,
    user: {
      name,
      level,
      role: isOwner ? 'OWNER' : isPremium ? 'PREMIUM' : 'MEMBER',
      plan: m.isGroup ? 'Grup' : 'Pribadi',
      exp: expNow,
      expMax,
      money: Number(u.money) || 0,
      bank: Number(u.bank) || 0,
      limit: isPremium || isOwner ? 1e9 : Number(u.limit) || 0,
      rank: idx >= 0 ? idx + 1 : ids.length + 1,
      avatar: await readAvatar(conn, m.sender)
    }
  }
}

/* ===== HALAMAN (HTML) ===== */
const PAGE = String.raw`<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Info Bot</title>
<style>
:root{--t:#f2f1fa;--mut:#a9a6c4;--glass:rgba(255,255,255,.08);--line:rgba(255,255,255,.12);--acc:#2fb8ff}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0}
html{font-size:min(16px,3.6vw)}
body{background:#0b0a12;color:var(--t);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;padding:2.4vw 1.6vw 8vw;-webkit-text-size-adjust:100%;min-height:100vh}
button{font:inherit;color:inherit;border:0;background:none;cursor:pointer}
.ic{width:1em;height:1em;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none;display:block}
.app{max-width:430px;margin:0 auto;position:relative;border-radius:2.375rem;overflow:hidden;isolation:isolate;
 background:radial-gradient(120% 60% at 50% 0,#6b5cc6 0,#3d3470 38%,#1a1626 70%,#120e18 100%);
 border:1px solid var(--line);padding:1rem 0.875rem 1.125rem;box-shadow:0 1.25rem 3.75rem #000a}
.app:before{content:"";position:absolute;inset:0 0 auto;height:0.25rem;background:linear-gradient(90deg,#1ea7ff,#7b61ff,#ff5fa2);z-index:3}
.bg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;animation:tw 9s ease-in-out infinite alternate}
.top,.view,nav,.foot{position:relative;z-index:1}
.top{margin-bottom:0.875rem}
.search{display:flex;align-items:center;gap:0.625rem;background:rgba(10,8,25,.55);border-radius:1.125rem;padding:0 1rem;height:3.25rem;border:1px solid var(--line);transition:border-color .25s,box-shadow .25s}
.search:focus-within{border-color:#4aa8ff;box-shadow:0 0 0 0.1875rem #2fb8ff33}
.search .ic{font-size:1.3125rem;color:var(--mut)}
.search input{flex:1;min-width:0;background:none;border:0;outline:0;color:var(--t);font-size:1.0625rem}
.search input::placeholder{color:var(--mut)}
.glass{background:var(--glass);border:1px solid var(--line);border-radius:1.625rem;backdrop-filter:blur(0.5rem)}
.hero{padding:1.125rem 1rem;margin-bottom:0.875rem}
.hrow{display:flex;gap:1rem;align-items:center}
.ava{position:relative;width:5.5rem;height:5.5rem;border-radius:50%;flex:none;box-shadow:0 0 1.5rem #4a7bff77}
.ava:before{content:"";position:absolute;inset:0;border-radius:50%;background:conic-gradient(#1ea7ff,#7b61ff,#ff5fa2,#1ea7ff);animation:spin 6s linear infinite}
.ava img{position:absolute;inset:0.25rem;width:calc(100% - 0.5rem);height:calc(100% - 0.5rem);border-radius:50%;border:0.1875rem solid #0a0a10;object-fit:cover;background:#2a2a3a}
.hi{font-size:1rem;color:#d9d6f0}
.nm{display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;font-size:1.6875rem;font-weight:700;line-height:1.15}
.lv{font-size:0.875rem;font-weight:700;background:#2f7cff;color:#fff;border-radius:6.1875rem;padding:0.125rem 0.75rem}
.role{display:flex;align-items:center;gap:0.375rem;color:var(--mut);font-size:1rem;margin-top:0.25rem}
.role .ic{color:#2fb8ff;font-size:1.125rem}
.go{margin-left:auto;font-size:1.625rem;color:var(--mut);animation:nudge 2s ease-in-out infinite}
.exp{display:flex;justify-content:space-between;margin-top:0.875rem;color:var(--mut);font-size:1.0625rem}
.exp b{color:var(--t);font-weight:600}
.bar{position:relative;height:0.75rem;border-radius:0.5625rem;background:rgba(255,255,255,.14);margin-top:0.75rem;overflow:hidden}
.bar i{display:block;height:100%;width:0;min-width:0.75rem;background:linear-gradient(90deg,#1ea7ff,#7b61ff,#1ea7ff);background-size:200% 100%;border-radius:0.5625rem;transition:width 1.2s cubic-bezier(.2,.8,.2,1);animation:slide 3s linear infinite}
.chips{display:flex;flex-wrap:wrap;gap:0.625rem;margin-bottom:0.875rem}
.chip{display:flex;align-items:center;gap:0.5rem;background:var(--glass);border:1px solid var(--line);border-radius:6.1875rem;padding:0.5625rem 1rem;font-size:1.0625rem}
.chip .ic{font-size:1.125rem;color:var(--acc)}
.dot{width:0.75rem;height:0.75rem;border-radius:50%;background:#2fe6a0;animation:pulse 1.8s ease-out infinite}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:0.625rem}
.tile{position:relative;background:rgba(10,8,22,.45);border:1px solid var(--line);border-radius:1.625rem;padding:1.25rem 0.25rem 0.875rem;text-align:center;overflow:hidden;transition:transform .2s,border-color .2s}
.tile:before,.row:before{content:"";position:absolute;inset:0 0 auto;height:0.1875rem;background:var(--g)}
.tile:after,.row:after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(110deg,transparent 38%,rgba(255,255,255,.13) 50%,transparent 62%);transform:translateX(-130%);animation:shine 8s ease-in-out infinite;animation-delay:calc(var(--i,0)*.4s)}
.tile:active,.row:active{transform:scale(.95)}
.ico{width:3.75rem;height:3.75rem;border-radius:1.1875rem;margin:0 auto 0.625rem;display:grid;place-items:center;background:var(--g);box-shadow:0 0.5rem 1.125rem #0006;animation:bob 3.6s ease-in-out infinite;animation-delay:calc(var(--i,0)*-.45s)}
.ico .ic{width:52%;height:52%;color:#fff;stroke-width:2.2}
.tn{font-weight:700;font-size:1.0625rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 0.375rem}
.tc{color:var(--mut);font-size:1rem;margin-top:0.125rem}
.fire{position:absolute;top:0.75rem;right:0.6rem;width:1.25rem;height:1.25rem;border-radius:50%;display:grid;place-items:center;font-size:0.8rem;color:#ff9a3d;background:rgba(255,130,50,.22);border:1px solid rgba(255,150,70,.5);animation:flick 1.3s ease-in-out infinite}
.fire .ic{fill:#ff9a3d33}
.view.on .tile,.view.on .row,.view.on .st{animation:pop .5s cubic-bezier(.2,.9,.3,1.2) both;animation-delay:calc(var(--i,0)*28ms)}
.tip{display:flex;align-items:center;gap:0.875rem;margin:0.875rem 0;padding:0.875rem 1rem;border:1.5px dashed var(--line);border-radius:1.5rem;background:rgba(10,8,22,.4)}
.tip>.bulb{font-size:2.375rem;color:#ffd24a;animation:glow 2.4s ease-in-out infinite}
.tip div{flex:1;min-width:0}
.tip small{letter-spacing:0.125rem;font-size:0.875rem;color:var(--mut)}
.tip code{display:flex;align-items:center;gap:0.5rem;font-size:1.625rem;font-weight:700;font-family:ui-monospace,Menlo,monospace}
.tip code .ic{font-size:1.25rem;color:var(--acc)}
.tip p{margin:0;color:var(--mut);font-size:1rem}
.dice{width:4rem;height:3.5rem;border-radius:1rem;background:rgba(255,255,255,.14);font-size:1.75rem;display:grid;place-items:center;transition:transform .5s}
.dice.roll{transform:rotate(360deg)}
.cta{position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center;gap:0.75rem;width:100%;height:3.625rem;border-radius:1.25rem;font-size:1.3125rem;font-weight:700;color:#0b1020;background:linear-gradient(90deg,#8a5bff,#2fa4ff,#12d6ff,#8a5bff);background-size:250% 100%;animation:slide 6s linear infinite}
.cta .ic{font-size:1.5rem}
.catsub{font-size:1.1875rem;font-weight:600;margin:0 0 0.875rem 0.125rem}
.list{display:flex;flex-direction:column;gap:0.75rem}
.row{position:relative;display:flex;align-items:center;gap:1rem;padding:1rem 0.875rem;background:rgba(10,8,22,.4);border:1px solid var(--line);border-radius:1.625rem;text-align:left;width:100%;overflow:hidden;transition:transform .2s}
.row .ico{margin:0;width:3.5rem;height:3.5rem;flex:none}
.row .mid{flex:1;min-width:0}
.row b{display:flex;align-items:center;gap:0.375rem;font-size:1.375rem}
.row b .ic{font-size:1.0625rem;color:#ff9a3d;animation:flick 1.3s ease-in-out infinite}
.row small{display:block;color:var(--mut);font-size:1.0625rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.row .pb{height:0.375rem;border-radius:0.3125rem;background:rgba(255,255,255,.14);margin-top:0.5rem;overflow:hidden}
.row .pb i{display:block;height:100%;background:var(--g);border-radius:0.3125rem;transform-origin:left;animation:grow 1s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i,0)*28ms + .2s)}
.pill{background:rgba(255,255,255,.14);border-radius:6.1875rem;padding:0.375rem 0.875rem;font-weight:700;font-size:1.25rem;flex:none}
.box{padding:1rem 0.875rem}
.bh{display:flex;align-items:center;gap:0.75rem;margin-bottom:0.875rem}
.bh .ico{width:3rem;height:3rem;border-radius:0.9375rem;margin:0}
.bh b{font-size:1.4375rem;flex:1}
.cmds{display:flex;flex-wrap:wrap;gap:0.625rem}
.cmd{display:flex;align-items:center;gap:0.5rem;padding:0.5625rem 0.875rem;border-radius:6.1875rem;border:1px solid var(--line);background:rgba(255,255,255,.07);font-family:ui-monospace,Menlo,monospace;font-size:1.25rem;animation:chip .4s cubic-bezier(.2,.9,.3,1.3) both;animation-delay:calc(var(--i,0)*22ms);transition:background .2s,transform .15s}
.cmd .ic{font-size:1.0625rem;color:var(--acc)}
.cmd:active{transform:scale(.92);background:rgba(47,184,255,.25)}
.pg{display:flex;align-items:center;justify-content:center;gap:0.625rem;margin:1.125rem 0 0.25rem}
.pg button{height:3.625rem;min-width:0;border-radius:1.125rem;background:rgba(255,255,255,.1);border:1px solid var(--line);flex:1;display:grid;place-items:center;font-size:1.5rem;transition:transform .15s,opacity .2s}
.pg button:active:not(:disabled){transform:scale(.92)}
.pg button:disabled{opacity:.3}
.pg span{flex:1.4;text-align:center;font-size:1.3125rem;color:var(--mut)}
.stats{display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;margin-bottom:0.75rem}
.st{position:relative;container-type:inline-size;background:rgba(10,8,22,.45);border:1px solid var(--line);border-radius:1.5rem;padding:0.875rem 1rem;overflow:hidden;min-width:0}
.st:before{content:"";position:absolute;inset:0 0 auto;height:0.1875rem;background:linear-gradient(90deg,#5b5bff,#8a6bff)}
.st small{display:flex;align-items:center;gap:0.5rem;color:var(--mut);letter-spacing:1.5px;font-size:1rem;margin-bottom:0.5rem}
.st small .ic{font-size:1.25rem;color:#ffd24a}
.st b{display:block;white-space:nowrap;font-size:1.5rem;font-size:min(2rem,14.5cqw);letter-spacing:-.3px}
.info{padding:0.375rem 1rem;background:rgba(10,8,22,.45)}
.ir{display:flex;align-items:center;gap:0.875rem;padding:0.875rem 0;border-bottom:1px solid var(--line);font-size:1.3125rem}
.ir:last-child{border:0}
.ir .ii{width:2.625rem;height:2.625rem;border-radius:0.8125rem;background:rgba(255,255,255,.1);display:grid;place-items:center;font-size:1.3125rem;color:var(--acc)}
.ir span{flex:1;color:#d9d6f0}.ir b{font-weight:600}
.bd{font:700 0.6875rem system-ui,sans-serif;font-style:normal;padding:0.125rem 0.375rem;border-radius:0.4375rem;background:rgba(255,255,255,.16);color:#fff}.bd.p{background:#f5b50a;color:#2a1c00}
.legend{display:flex;justify-content:center;align-items:center;gap:0.5rem;flex-wrap:wrap;margin:0.625rem 0 0;color:var(--mut);font-size:0.9375rem}
.empty{text-align:center;color:var(--mut);padding:1.875rem 0.625rem;font-size:1.125rem;width:100%}
nav{display:flex;gap:0.25rem;margin-top:1.125rem;padding:0.5rem;background:rgba(10,8,22,.55);border:1px solid var(--line);border-radius:1.875rem}
nav button{flex:1;display:flex;flex-direction:column;align-items:center;gap:0.25rem;padding:0.625rem 0.25rem;border-radius:1.5rem;font-size:1.0625rem;font-weight:600;color:#cfcbea;transition:flex .3s,background .3s,color .3s}
nav button .ic{font-size:1.625rem}
nav button.on{background:linear-gradient(135deg,#7b61ff,#2fa4ff);color:#fff;flex:1.25}
.foot{text-align:center;color:var(--mut);font-size:1.1875rem;margin-top:1rem;padding-top:1rem;border-top:1px solid var(--line)}
.wmn{display:flex;align-items:center;justify-content:center;gap:0.4rem;font-size:1.125rem;font-weight:700;color:var(--t);word-break:break-word}
.wmn .ic{font-size:1.2rem;color:#2f9bff}
.wmt{display:inline-block;margin-top:0.55rem;padding:0.3rem 0.95rem;border-radius:99px;background:rgba(47,155,255,.18);color:#6fb8ff;font-weight:600;font-size:0.95rem;letter-spacing:.3px}
.cmd.ok{background:rgba(47,230,160,.22);border-color:#2fe6a0}
.cmd.ok .ic{color:#2fe6a0}
.tip code{cursor:pointer}
.view{display:none}.view.on{display:block;animation:fade .35s ease}
#toast{font-size:min(14px,3.6vw);position:fixed;left:50%;bottom:1.875rem;transform:translateX(-50%) translateY(1.25rem);background:#1f1b2e;border:1px solid var(--line);color:#fff;padding:0.625rem 1.125rem;border-radius:6.1875rem;opacity:0;transition:.25s;pointer-events:none;z-index:9}
#toast.on{opacity:1;transform:translateX(-50%)}
button:focus-visible,input:focus-visible{outline:0.125rem solid #2fb8ff;outline-offset:0.125rem}
.bar:after{content:"";position:absolute;top:50%;left:0;width:0.3125rem;height:0.3125rem;margin-top:-0.15625rem;border-radius:50%;background:#fff;box-shadow:0 0 0.5rem #fff;opacity:.85;animation:run 5s linear infinite}
.sp{position:absolute;left:var(--x);top:var(--y);width:0.22rem;height:0.22rem;border-radius:50%;background:#fff;box-shadow:0 0 0.45rem 0.05rem #fff;opacity:0;pointer-events:none;animation:spark 5s ease-in-out infinite;animation-delay:var(--d)}
.ico .ic{animation:icn 3.2s ease-in-out infinite;animation-delay:calc(var(--i,0)*-.3s)}
.ava{animation:ring 3.5s ease-in-out infinite}
@keyframes run{from{left:0}to{left:100%}}
@keyframes spark{0%,100%{opacity:0;transform:translate(0,0) scale(.5)}35%{opacity:.95;transform:translate(0.3rem,-0.4rem) scale(1)}70%{opacity:.35;transform:translate(0.7rem,-0.1rem) scale(.8)}}
@keyframes icn{0%,100%{transform:scale(1) rotate(0)}50%{transform:scale(1.14) rotate(-5deg)}}
@keyframes ring{0%,100%{box-shadow:0 0 1rem #4a7bff55}50%{box-shadow:0 0 1.7rem #7b61ffbb}}
@keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-0.25rem)}}
@keyframes shine{0%,65%{transform:translateX(-130%)}100%{transform:translateX(130%)}}
@keyframes pop{from{opacity:0;transform:translateY(0.875rem) scale(.9)}}
@keyframes chip{from{opacity:0;transform:scale(.7)}}
@keyframes fade{from{opacity:0}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes slide{to{background-position:-200% 0}}
@keyframes pulse{0%{box-shadow:0 0 0 0 #2fe6a099}100%{box-shadow:0 0 0 0.625rem #2fe6a000}}
@keyframes flick{0%,100%{transform:scale(1) rotate(-3deg)}50%{transform:scale(1.18) rotate(4deg)}}
@keyframes glow{0%,100%{filter:drop-shadow(0 0 0 #ffd24a00)}50%{filter:drop-shadow(0 0 0.5rem #ffd24acc)}}
@keyframes grow{from{transform:scaleX(0)}}
@keyframes nudge{50%{transform:translateX(0.25rem)}}
@keyframes tw{from{opacity:.55}to{opacity:1}}
@media(prefers-reduced-motion:reduce){*,*:before,*:after{animation:none!important;transition:none!important}}

/* ================= TEMA ================= */
#bgx{display:none;overflow:hidden}
.wv{position:absolute;left:0;width:100%;height:5rem}
.wvb{bottom:0}.wvt{top:0;transform:scaleY(-1);opacity:.55}
@keyframes sway{0%,100%{transform:translate(0,0) rotate(-2deg)}50%{transform:translate(0.15rem,-0.3rem) rotate(2deg)}}
@keyframes jig{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(-0.22rem) rotate(-3deg)}}
@keyframes stripes{to{background-position:1.2rem 0}}

/* ---- OCEAN ---- */
body[data-ui=ocean]{--t:#eafcff;--mut:#9fd3e6;--glass:rgba(150,230,255,.10);--line:rgba(160,235,255,.22);--acc:#4de3ff;background:#03121f}
body[data-ui=ocean] #bgd{display:none}
body[data-ui=ocean] #bgx{display:block}
body[data-ui=ocean] .app{background:linear-gradient(180deg,#0e86ad 0%,#0a5f8c 20%,#063f6c 52%,#04264a 82%,#031a30 100%);border-color:rgba(160,235,255,.32)}
body[data-ui=ocean] .app:before{background:linear-gradient(90deg,#4de3ff,#2f8bff,#00d1b2)}
body[data-ui=ocean] .search{background:rgba(2,28,52,.5)}
body[data-ui=ocean] .hero{background:linear-gradient(160deg,rgba(130,235,255,.24),rgba(255,255,255,.05))}
body[data-ui=ocean] .ava:before{background:conic-gradient(#4de3ff,#2f8bff,#00d1b2,#4de3ff)}
body[data-ui=ocean] .ava{box-shadow:0 0 1.2rem #4de3ff66}
body[data-ui=ocean] .lv{background:#00b8d9;color:#022}
body[data-ui=ocean] .bar i{background:linear-gradient(90deg,#00d1b2,#4de3ff,#00d1b2);background-size:200% 100%}
body[data-ui=ocean] .dot{background:#4dffd0}
body[data-ui=ocean] .tile,body[data-ui=ocean] .row,body[data-ui=ocean] .st,body[data-ui=ocean] .tip,body[data-ui=ocean] .info{background:rgba(2,30,56,.5)}
body[data-ui=ocean] nav{background:rgba(2,30,56,.6)}
body[data-ui=ocean] nav button.on{background:linear-gradient(135deg,#00b8d9,#2f8bff)}
body[data-ui=ocean] .st:before{background:linear-gradient(90deg,#00d1b2,#4de3ff)}
body[data-ui=ocean] .cta{background:linear-gradient(90deg,#00c2ff,#00e0c0,#00c2ff);background-size:250% 100%}
body[data-ui=ocean] .ico{animation:sway 4.2s ease-in-out infinite;animation-delay:calc(var(--i,0)*-.5s)}
body[data-ui=ocean] .fire{color:#ff8f6b;background:rgba(255,120,90,.22);border-color:rgba(255,150,120,.55)}
body[data-ui=ocean] .sp{background:transparent;border:1px solid #c8faff;box-shadow:none;width:0.4rem;height:0.4rem}
body[data-ui=ocean] .tip>.bulb{color:#7ff3ff}
body[data-ui=ocean] .wmt{background:rgba(77,227,255,.18);color:#7fe9ff}
body[data-ui=ocean] .pg button,body[data-ui=ocean] .dice{background:rgba(150,230,255,.14)}
body[data-ui=ocean] #toast{background:#06304f}

/* ---- NEOBRUTALISM ---- */
body[data-ui=neo]{--t:#111;--mut:#4a4a4a;--line:#111;--acc:#111;background:#ffe9a8;font-weight:600}
body[data-ui=neo] .bg circle{fill:#111;fill-opacity:.17}
body[data-ui=neo] .app{background:#fff3d6;color:#111;border:0.1875rem solid #111;border-radius:1.25rem;box-shadow:0.5rem 0.5rem 0 #111}
body[data-ui=neo] .app:before{height:0.5rem;background:repeating-linear-gradient(45deg,#111 0 0.5rem,#ffd23f 0.5rem 1rem)}
body[data-ui=neo] .glass,body[data-ui=neo] .tile,body[data-ui=neo] .row,body[data-ui=neo] .st,body[data-ui=neo] .info,body[data-ui=neo] nav,body[data-ui=neo] .tip{background:#fff;border:0.1875rem solid #111;border-radius:1rem;backdrop-filter:none;box-shadow:0.25rem 0.25rem 0 #111}
body[data-ui=neo] .tip{border-style:dashed;box-shadow:none}
body[data-ui=neo] .hero{background:#ffd23f}
body[data-ui=neo] .search{background:#fff;border:0.1875rem solid #111;border-radius:0.9rem;box-shadow:0.2rem 0.2rem 0 #111}
body[data-ui=neo] .search:focus-within{border-color:#111;box-shadow:0.35rem 0.35rem 0 #ff6b9d}
body[data-ui=neo] .search .ic{color:#111}
body[data-ui=neo] .hi,body[data-ui=neo] .nm,body[data-ui=neo] .role,body[data-ui=neo] .role .ic,body[data-ui=neo] .go,body[data-ui=neo] .exp,body[data-ui=neo] .exp b{color:#111}
body[data-ui=neo] .nm{font-weight:800}
body[data-ui=neo] .lv{background:#ff6b9d;color:#111;border:0.125rem solid #111;border-radius:0.5rem}
body[data-ui=neo] .ava{animation:none;box-shadow:0.2rem 0.2rem 0 #111}
body[data-ui=neo] .ava:before{background:#ff6b9d;animation:none}
body[data-ui=neo] .ava img{border-color:#111}
body[data-ui=neo] .bar{background:#fff;border:0.125rem solid #111;border-radius:0.4rem}
body[data-ui=neo] .bar i{border-radius:0;background:linear-gradient(45deg,#ff6b9d 25%,#ff9ec0 25% 50%,#ff6b9d 50% 75%,#ff9ec0 75%);background-size:1.2rem 1.2rem;animation:stripes .8s linear infinite}
body[data-ui=neo] .bar:after{background:#111;box-shadow:none}
body[data-ui=neo] .chip{background:#fff;border:0.125rem solid #111;border-radius:0.7rem;box-shadow:0.15rem 0.15rem 0 #111;color:#111}
body[data-ui=neo] .chip .ic{color:#111}
body[data-ui=neo] .dot{background:#2ecc71;border:0.125rem solid #111;animation:none}
body[data-ui=neo] .tile:before,body[data-ui=neo] .row:before,body[data-ui=neo] .tile:after,body[data-ui=neo] .row:after,body[data-ui=neo] .st:before{display:none}
body[data-ui=neo] .tile:active,body[data-ui=neo] .row:active{transform:translate(0.2rem,0.2rem);box-shadow:0 0 0 #111}
body[data-ui=neo] .ico{border:0.1875rem solid #111;border-radius:0.9rem;box-shadow:0.15rem 0.15rem 0 #111;animation:jig 2.2s steps(2,end) infinite;animation-delay:calc(var(--i,0)*-.35s)}
body[data-ui=neo] .ico .ic{color:#111;stroke-width:2.5;animation:none}
body[data-ui=neo] .tn,body[data-ui=neo] .row b,body[data-ui=neo] .catsub,body[data-ui=neo] .bh b{color:#111;font-weight:800}
body[data-ui=neo] .tc,body[data-ui=neo] .row small,body[data-ui=neo] .legend,body[data-ui=neo] .empty{color:#333}
body[data-ui=neo] .fire{background:#ff5d5d;border:0.125rem solid #111;color:#111;animation:none}
body[data-ui=neo] .sp{background:#111;box-shadow:none;border-radius:0}
body[data-ui=neo] .tip small,body[data-ui=neo] .tip p{color:#333}
body[data-ui=neo] .tip code,body[data-ui=neo] .tip code .ic{color:#111}
body[data-ui=neo] .tip>.bulb{color:#111;fill:#ffd23f;animation:none}
body[data-ui=neo] .dice{background:#ffd23f;border:0.1875rem solid #111;border-radius:0.8rem;box-shadow:0.2rem 0.2rem 0 #111;color:#111}
body[data-ui=neo] .cta{background:#ff6b9d;color:#111;border:0.1875rem solid #111;border-radius:1rem;box-shadow:0.3rem 0.3rem 0 #111;animation:none;font-weight:800;text-transform:uppercase}
body[data-ui=neo] .cta:active{transform:translate(0.25rem,0.25rem);box-shadow:0 0 0 #111}
body[data-ui=neo] .row .pb{background:#fff;border:0.125rem solid #111;border-radius:0.3rem}
body[data-ui=neo] .row .pb i{border-radius:0}
body[data-ui=neo] .row b .ic{color:#ff5d5d}
body[data-ui=neo] .pill{background:#ffd23f;border:0.125rem solid #111;color:#111;border-radius:0.6rem}
body[data-ui=neo] .cmd{background:#fff;border:0.125rem solid #111;border-radius:0.6rem;box-shadow:0.15rem 0.15rem 0 #111;color:#111}
body[data-ui=neo] .cmd .ic{color:#111}
body[data-ui=neo] .cmd:active{transform:translate(0.15rem,0.15rem);box-shadow:none;background:#ffd23f}
body[data-ui=neo] .cmd.ok{background:#8bea6c;border-color:#111}
body[data-ui=neo] .cmd.ok .ic{color:#111}
body[data-ui=neo] .bd{background:#111;color:#fff}
body[data-ui=neo] .bd.p{background:#ffd23f;color:#111;border:1px solid #111}
body[data-ui=neo] .pg button{background:#fff;border:0.1875rem solid #111;border-radius:0.8rem;box-shadow:0.2rem 0.2rem 0 #111;color:#111}
body[data-ui=neo] .pg button:active:not(:disabled){transform:translate(0.2rem,0.2rem);box-shadow:none}
body[data-ui=neo] .pg span{color:#111;font-weight:800}
body[data-ui=neo] .st:nth-child(1){background:#ffd23f}
body[data-ui=neo] .st:nth-child(2){background:#8ecbff}
body[data-ui=neo] .st:nth-child(3){background:#ff9ec0}
body[data-ui=neo] .st:nth-child(4){background:#a5f08b}
body[data-ui=neo] .st small,body[data-ui=neo] .st small .ic{color:#111}
body[data-ui=neo] .ir{border-bottom:0.125rem solid #111;color:#111}
body[data-ui=neo] .ir span{color:#111}
body[data-ui=neo] .ir .ii{background:#ffd23f;border:0.125rem solid #111;color:#111;border-radius:0.6rem}
body[data-ui=neo] nav button{color:#111}
body[data-ui=neo] nav button.on{background:#ffd23f;border:0.125rem solid #111;border-radius:0.7rem;color:#111}
body[data-ui=neo] .foot{border-top:0.1875rem solid #111;color:#111}
body[data-ui=neo] .wmn{color:#111}
body[data-ui=neo] .wmn .ic{color:#2d7dff}
body[data-ui=neo] .wmt{background:#ff6b9d;color:#111;border:0.125rem solid #111;border-radius:0.5rem}
body[data-ui=neo] #toast{background:#ffd23f;color:#111;border:0.1875rem solid #111;box-shadow:0.2rem 0.2rem 0 #111;border-radius:0.7rem}
</style>
</head>
<body>

<!-- SPRITE IKON SVG -->
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.8" r=".9" fill="currentColor" stroke="none"/></symbol>
<symbol id="i-users" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><path d="M3 19c0-3 3-5 6-5s6 2 6 5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.5 0 4.5 1.5 4.5 4"/></symbol>
<symbol id="i-palette" viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2-.6-1.2.2-2.5 1.6-2.5H17a4 4 0 0 0 4-4c0-5-4-9.5-9-9.5z"/><g fill="currentColor" stroke="none"><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="14.5" cy="7" r="1.2"/></g></symbol>
<symbol id="i-download" viewBox="0 0 24 24"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></symbol>
<symbol id="i-gamepad" viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="11" rx="5.5"/><path d="M7 10v4M5 12h4"/><g fill="currentColor" stroke="none"><circle cx="16" cy="11" r="1.1"/><circle cx="18.2" cy="13.2" r="1.1"/></g></symbol>
<symbol id="i-smile" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 14c1 2 2.5 3 4 3s3-1 4-3"/><g fill="currentColor" stroke="none"><circle cx="9" cy="9.5" r="1"/><circle cx="15" cy="9.5" r="1"/></g></symbol>
<symbol id="i-toolbox" viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="12" rx="2.5"/><path d="M9 8V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18M11 13v2h2v-2"/></symbol>
<symbol id="i-image" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3.5"/><circle cx="9" cy="10" r="1.8"/><path d="M4 18l5-5 4 4 3-3 4 4"/></symbol>
<symbol id="i-headphones" viewBox="0 0 24 24"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.6"/><rect x="17" y="14" width="4" height="6" rx="1.6"/></symbol>
<symbol id="i-clapper" viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="12" rx="2.5"/><path d="M3 8l2-4h14l2 4M8 4l-2 4M13 4l-2 4M18 4l-2 4"/></symbol>
<symbol id="i-file" viewBox="0 0 24 24"><path d="M6 3h8l5 5v13H6zM14 3v5h5M9 13h7M9 17h7"/></symbol>
<symbol id="i-mosque" viewBox="0 0 24 24"><path d="M4 20v-8h16v8M12 12c-3 0-4-2.5-4-4 0-1.8 2-3 4-6 2 3 4 4.2 4 6 0 1.500-1 4-4 4zM10 20v-3.500a2 2 0 0 1 4 0V20M2 20h20"/></symbol>
<symbol id="i-speaker" viewBox="0 0 24 24"><path d="M4 10v4h4l5 4V6l-5 4zM16 9a4 4 0 0 1 0 6M18.5 6.500a8 8 0 0 1 0 11"/></symbol>
<symbol id="i-crown" viewBox="0 0 24 24"><path d="M3 8l4.500 4L12 5l4.500 7L21 8l-2 11H5z"/></symbol>
<symbol id="i-cart" viewBox="0 0 24 24"><path d="M3 4h2l2 11h11l2-8H6"/><circle cx="9" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/></symbol>
<symbol id="i-folder" viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></symbol>
<symbol id="i-home" viewBox="0 0 24 24"><path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/></symbol>
<symbol id="i-book" viewBox="0 0 24 24"><path d="M5 4a2 2 0 0 1 2-2h11v17H7a2 2 0 0 0-2 2zM5 21h13M9 7h6M9 11h6"/></symbol>
<symbol id="i-idcard" viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="3"/><circle cx="8" cy="11" r="2"/><path d="M5 16c.5-2 5.500-2 6 0M14 10h5M14 14h4"/></symbol>
<symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></symbol>
<symbol id="i-puzzle" viewBox="0 0 24 24"><path d="M10 3a2 2 0 0 1 4 0v2h4v4h-2a2 2 0 0 0 0 4h2v4h-4v-2a2 2 0 0 0-4 0v2H6v-4h2a2 2 0 0 0 0-4H6V5h4z"/></symbol>
<symbol id="i-dice" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"/><g fill="currentColor" stroke="none"><circle cx="9" cy="9" r="1.2"/><circle cx="15" cy="9" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="9" cy="15" r="1.2"/><circle cx="15" cy="15" r="1.2"/></g></symbol>
<symbol id="i-bulb" viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 11c.7.6 1 1.300 1 2h5c0-.7.3-1.400 1-2A6 6 0 0 0 12 3z"/></symbol>
<symbol id="i-wallet" viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18"/><circle cx="16.500" cy="14.500" r="1" fill="currentColor" stroke="none"/></symbol>
<symbol id="i-bank" viewBox="0 0 24 24"><path d="M3 10l9-6 9 6M5 10v8M9.500 10v8M14.500 10v8M19 10v8M3 20h18"/></symbol>
<symbol id="i-ticket" viewBox="0 0 24 24"><path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zM9 7v10" stroke-dasharray="2 2.500"/></symbol>
<symbol id="i-trophy" viewBox="0 0 24 24"><path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v1a3 3 0 0 0 4 3M16 6h4v1a3 3 0 0 1-4 3M12 13v4M8 20h8M10 17h4"/></symbol>
<symbol id="i-sliders" viewBox="0 0 24 24"><path d="M4 7h9M19 7h1M4 17h2M12 17h8"/><circle cx="16" cy="7" r="2.200"/><circle cx="9" cy="17" r="2.200"/></symbol>
<symbol id="i-terminal" viewBox="0 0 24 24"><path d="M4 6l6 6-6 6M12 18h8"/></symbol>
<symbol id="i-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></symbol>
<symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></symbol>
<symbol id="i-chart" viewBox="0 0 24 24"><path d="M5 20v-6M11 20V6M17 20v-9"/></symbol>
<symbol id="i-gift" viewBox="0 0 24 24"><rect x="3" y="9" width="18" height="4" rx="1"/><path d="M5 13v8h14v-8M12 9v12M12 9c-2-4-5-3-5-1s3 1 5 1zM12 9c2-4 5-3 5-1s-3 1-5 1z"/></symbol>
<symbol id="i-calc" viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2.500"/><path d="M8 7h8M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01"/></symbol>
<symbol id="i-mail" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.500"/><path d="M3 7l9 6 9-6"/></symbol>
<symbol id="i-timer" viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M10 2h4"/></symbol>
<symbol id="i-cap" viewBox="0 0 24 24"><path d="M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5"/></symbol>
<symbol id="i-flask" viewBox="0 0 24 24"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/></symbol>
<symbol id="i-bolt" viewBox="0 0 24 24"><path d="M13 2L5 14h6l-1 8 8-12h-6z"/></symbol>
<symbol id="i-flame" viewBox="0 0 24 24"><path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"/></symbol>
<symbol id="i-l" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></symbol>
<symbol id="i-r" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></symbol>
<symbol id="i-ll" viewBox="0 0 24 24"><path d="M12 5l-7 7 7 7M19 5l-7 7 7 7"/></symbol>
<symbol id="i-rr" viewBox="0 0 24 24"><path d="M5 5l7 7-7 7M12 5l7 7-7 7"/></symbol>
<symbol id="i-verified" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10.500" fill="currentColor" stroke="none"/><path d="M7.500 12.500l3 3 6-6.500" fill="none" stroke="#fff" stroke-width="2.500"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="M5 12.500l4.500 4.500L19 7.500"/></symbol>
</defs></svg>

<div class="app">
 <!-- BACKGROUND TITIK BERGERAK (SVG) -->
 <svg class="bg" id="bgd" aria-hidden="true">
  <defs>
   <pattern id="d1" width="38" height="38" patternUnits="userSpaceOnUse">
    <circle cx="5" cy="5" r="1.3" fill="#fff" fill-opacity=".3"/><circle cx="24" cy="25" r="1" fill="#fff" fill-opacity=".18"/>
    <animateTransform attributeName="patternTransform" type="translate" from="0 0" to="38 76" dur="45s" repeatCount="indefinite"/>
   </pattern>
   <pattern id="d2" width="96" height="96" patternUnits="userSpaceOnUse">
    <circle cx="20" cy="30" r="2.2" fill="#9ad0ff" fill-opacity=".25"/><circle cx="66" cy="72" r="1.8" fill="#d0a8ff" fill-opacity=".22"/>
    <animateTransform attributeName="patternTransform" type="translate" from="0 0" to="-96 96" dur="80s" repeatCount="indefinite"/>
   </pattern>
  </defs>
  <rect width="100%" height="100%" fill="url(#d1)"/>
  <rect width="100%" height="100%" fill="url(#d2)"/>
 </svg>

 <div class="bg" id="bgx" aria-hidden="true"></div>

 <div class="top">
  <label class="search"><svg class="ic"><use href="#i-search"/></svg><input id="q" placeholder="Cari fitur..." autocomplete="off"></label>
 </div>

 <!-- BERANDA -->
 <section class="view on" id="v-home">
  <div class="glass hero">
   <div class="hrow">
    <div class="ava"><img class="avaimg" alt=""></div>
    <div style="flex:1;min-width:0">
     <div class="hi" id="greet">Selamat Malam</div>
     <div class="nm"><span class="uname"></span><span class="lv ulv"></span></div>
     <div class="role"><svg class="ic"><use href="#i-user"/></svg><span class="urole"></span></div>
    </div>
    <button class="go" data-go="profil" aria-label="Profil"><svg class="ic"><use href="#i-r"/></svg></button>
   </div>
   <div class="exp"><span class="ulvl"></span><span><b class="upct"></b> &middot; <span class="uexp"></span></span></div>
   <div class="bar"><i class="ubar"></i></div>
  </div>
  <div class="chips">
   <div class="chip"><span class="dot"></span><span id="up">0h 0m 0s</span></div>
   <div class="chip"><svg class="ic"><use href="#i-clock"/></svg><span id="clock">--:--:-- WIB</span></div>
   <div class="chip"><svg class="ic"><use href="#i-puzzle"/></svg><span><span class="tfitur"></span> fitur</span></div>
   <div class="chip"><svg class="ic"><use href="#i-users"/></svg><span><span class="tuser"></span> user</span></div>
  </div>
  <div class="grid" id="homeGrid"></div>
  <div class="tip">
   <svg class="ic bulb"><use href="#i-bulb"/></svg>
   <div><small>COBA PERINTAH INI</small><code id="tipCmd"></code><p id="tipDesc"></p></div>
   <button class="dice" id="dice" aria-label="Acak perintah"><svg class="ic"><use href="#i-dice"/></svg></button>
  </div>
  <button class="cta" data-go="semua"><svg class="ic"><use href="#i-book"/></svg>Lihat semua menu</button>
 </section>

 <!-- KATEGORI -->
 <section class="view" id="v-kat">
  <p class="catsub" id="katSub"></p>
  <div class="list" id="katList"></div>
 </section>

 <!-- SEMUA / DETAIL KATEGORI -->
 <section class="view" id="v-semua">
  <div class="glass box">
   <div class="bh"><div class="ico" id="bIco"></div><b id="bTitle"></b><span class="pill" id="bCount"></span></div>
   <div class="cmds" id="cmds"></div>
  </div>
  <div class="pg">
   <button id="pFirst" aria-label="Awal"><svg class="ic"><use href="#i-ll"/></svg></button>
   <button id="pPrev" aria-label="Sebelumnya"><svg class="ic"><use href="#i-l"/></svg></button>
   <span id="pInfo"></span>
   <button id="pNext" aria-label="Berikutnya"><svg class="ic"><use href="#i-r"/></svg></button>
   <button id="pLast" aria-label="Akhir"><svg class="ic"><use href="#i-rr"/></svg></button>
  </div>
  <p class="legend"><em class="bd">L</em> pakai limit <em class="bd p">P</em> khusus premium</p>
 </section>

 <!-- HASIL CARI -->
 <section class="view" id="v-cari">
  <p class="catsub" id="cariSub"></p>
  <div class="glass box"><div class="cmds" id="cariCmds"></div></div>
 </section>

 <!-- PROFIL -->
 <section class="view" id="v-profil">
  <div class="glass hero">
   <div class="hrow">
    <div class="ava"><img class="avaimg" alt=""></div>
    <div style="flex:1;min-width:0">
     <div class="nm"><span class="uname"></span><span class="lv ulv"></span></div>
     <div class="role"><svg class="ic"><use href="#i-user"/></svg><span class="urole"></span></div>
    </div>
   </div>
   <div class="exp"><span class="ulvl"></span><span><b class="upct"></b> &middot; <span class="uexp"></span></span></div>
   <div class="bar"><i class="ubar"></i></div>
  </div>
  <div class="stats">
   <div class="st" style="--i:0"><small><svg class="ic"><use href="#i-wallet"/></svg>MONEY</small><b id="pMoney"></b></div>
   <div class="st" style="--i:1"><small><svg class="ic"><use href="#i-bank"/></svg>BANK</small><b id="pBank"></b></div>
   <div class="st" style="--i:2"><small><svg class="ic"><use href="#i-ticket"/></svg>LIMIT</small><b id="pLimit"></b></div>
   <div class="st" style="--i:3"><small><svg class="ic"><use href="#i-trophy"/></svg>PERINGKAT</small><b id="pRank"></b></div>
  </div>
  <div class="glass info" id="pInfoBox"></div>
 </section>

 <nav id="nav">
  <button data-go="home" class="on"><svg class="ic"><use href="#i-home"/></svg>Beranda</button>
  <button data-go="kat"><svg class="ic"><use href="#i-folder"/></svg>Kategori</button>
  <button data-go="semua"><svg class="ic"><use href="#i-book"/></svg>Semua</button>
  <button data-go="profil"><svg class="ic"><use href="#i-idcard"/></svg>Profil</button>
 </nav>
 <div class="foot" id="foot"></div>
</div>
<div id="toast"></div>

<script>
(function(){
"use strict";
var DATA=/*@DATA*/null;


var $=function(s){return document.querySelector(s)};
var $$=function(s){return Array.prototype.slice.call(document.querySelectorAll(s))};
function fmt(n){try{return Number(n).toLocaleString("id-ID")}catch(e){return String(n)}}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
function I(n){return '<svg class="ic"><use href="#i-'+n+'"/></svg>'}

var PAL=[["#0a8cff","#2fb8ff"],["#25d98a","#4af0b0"],["#ee6fd8","#f0526e"],["#17b6ff","#12e8f5"],["#f2596e","#f9c928"],["#ff8a3d","#f24e4e"],["#9a86de","#e4a9e8"],["#4b2fd6","#2f7cff"],["#ef2f5a","#f4602a"],["#f0431a","#f58a1f"],["#52b333","#9ad63f"],["#12a974","#2fd28f"],["#f59a10","#fcc419"],["#1bd18a","#2fe9d0"],["#5c28e0","#8a1fe0"],["#d62ed8","#f04c9c"],["#4c4ae8","#8a3ff0"],["#3a5bf0","#8a52e8"]];
var CI={allmenu:"info",botinfo:"chart",cmd:"search",donasi:"gift",fitur:"calc",id:"idcard",owner:"crown",ping:"bolt",report:"mail",runtime:"timer",topcmd:"chart",riwayat:"chart",faq:"cap",dashboard:"chart",kartu:"idcard",podium:"trophy",tema:"palette",uitest:"flask",menu:"book",profile:"idcard",profil:"idcard",me:"idcard",level:"chart",leaderboard:"trophy",infobot:"info"};
var UIS={1:"ocean",2:"neo",3:"aurora"},UIN={aurora:"Aurora",ocean:"Ocean",neo:"Neobrutalism"};
var ui=UIS[DATA.ui]||(UIN[DATA.ui]?DATA.ui:"aurora");
document.body.setAttribute("data-ui",ui);
var OPAL=[["#00b4db","#0083b0"],["#00d1b2","#0aa3a3"],["#4facfe","#00c6e8"],["#2f80ed","#56ccf2"],["#11998e","#38d98a"],["#1e90ff","#6dd5fa"],["#0f9b8e","#4de3c1"],["#5b86e5","#36d1dc"],["#00c6ff","#0072ff"],["#43cea2","#185a9d"],["#06beb6","#48b1bf"],["#3a7bd5","#00d2ff"]];
var NPAL=["#ffd23f","#ff6b9d","#6ec6ff","#8bea6c","#ff9f43","#c5a3ff","#2ed8c3","#ff6b6b"];
var PRE=DATA.prefix||".";
var USER=DATA.user||{};

function oceanBg(){
 var o='<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">',i;
 for(i=0;i<20;i++){
  var x=(i*53%88)+6,r=1.4+(i%4)*1.1,d=12+(i*7%11),b=-(i*3.7%d);
  o+='<circle cx="'+x+'%" r="'+r+'" fill="rgba(190,245,255,.10)" stroke="rgba(200,250,255,.6)" stroke-width=".8"><animate attributeName="cy" from="104%" to="-4%" dur="'+d+'s" begin="'+b+'s" repeatCount="indefinite"/><animate attributeName="cx" values="'+x+'%;'+(x+2)+'%;'+x+'%" dur="'+(4+i%3)+'s" repeatCount="indefinite"/></circle>';
 }
 o+='</svg>';
 function wave(cls,fill,dur,amp){
  var d="M0 40",k;
  d+=" Q150 "+(40-amp)+" 300 40";
  for(k=1;k<8;k++)d+=" T"+(300*(k+1))+" 40";
  d+=" V80 H0Z";
  return '<svg class="wv '+cls+'" viewBox="0 0 1200 80" preserveAspectRatio="none"><path d="'+d+'" fill="'+fill+'"><animateTransform attributeName="transform" type="translate" from="0 0" to="-600 0" dur="'+dur+'s" repeatCount="indefinite"/></path></svg>';
 }
 return o+wave("wvb","rgba(77,227,255,.16)",9,34)+wave("wvb","rgba(0,120,190,.35)",14,26)+wave("wvt","rgba(190,245,255,.22)",12,30);
}
if(ui==="ocean")$("#bgx").innerHTML=oceanBg();
function ent(c,e){var k=e[0].indexOf(PRE)===0?e[0].slice(PRE.length):e[0];return [e[0],e[1]||0,CI[k.toLowerCase()]||c.icon]}
var cats=DATA.cats.filter(function(c){return c.cmds&&c.cmds.length}).map(function(c,i){
 var pl=ui==="ocean"?OPAL:PAL,p=pl[i%pl.length],f=NPAL[i%NPAL.length];
 return {name:c.name,icon:c.icon||"folder",desc:c.desc||("Kumpulan fitur "+c.name.toLowerCase()),cmds:c.cmds,count:c.cmds.length,
  g:ui==="neo"?f:"linear-gradient(135deg,"+p[0]+","+p[1]+")",hot:c.cmds.length>=150};
});
var TOTAL=cats.reduce(function(a,c){return a+c.count},0);
var PER=24,PAGES=[];
cats.forEach(function(c){var n=Math.max(1,Math.ceil(c.cmds.length/PER));
 for(var i=0;i<n;i++)PAGES.push({cat:c,i:i+1,n:n,list:c.cmds.slice(i*PER,(i+1)*PER).map(function(e){return ent(c,e)})})});
var page=0,view="home",toastT,tipC="";
var avaSvg="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#e6e8eb"/><ellipse cx="50" cy="40" rx="19.500" ry="22" fill="#b3b6bb"/><path d="M11 100c0-22 17-35 39-35s39 13 39 35z" fill="#b3b6bb"/></svg>');

function toast(t){var e=$("#toast");e.textContent=t;e.classList.add("on");clearTimeout(toastT);toastT=setTimeout(function(){e.classList.remove("on")},1500)}
function flash(b){
 var u=b&&b.querySelector("use");if(!u)return;
 if(!b.dataset.o)b.dataset.o=u.getAttribute("href");
 u.setAttribute("href","#i-check");b.classList.add("ok");
 clearTimeout(b._t);
 b._t=setTimeout(function(){u.setAttribute("href",b.dataset.o);delete b.dataset.o;b.classList.remove("ok")},1100);
}
function copy(t,b){
 var done=function(){toast("Disalin: "+t);flash(b)};
 var fb=function(){
  try{
   var a=document.createElement("textarea");a.value=t;a.setAttribute("readonly","");
   a.style.cssText="position:fixed;top:0;left:0;width:1px;height:1px;opacity:0";
   document.body.appendChild(a);a.focus();a.select();a.setSelectionRange(0,t.length);
   var ok=document.execCommand("copy");document.body.removeChild(a);
   if(ok)done();else toast("Salin manual: "+t);
  }catch(e){toast("Salin manual: "+t)}
 };
 try{
  if(navigator.clipboard&&navigator.clipboard.writeText&&window.isSecureContext)navigator.clipboard.writeText(t).then(done,fb);
  else fb();
 }catch(e){fb()}
}
function chips(list,box){
 box.innerHTML="";
 list.forEach(function(e,i){
  var b=document.createElement("button");b.className="cmd";b.style.setProperty("--i",i);
  var f=e[1]||0;
  b.innerHTML=I(e[2])+esc(e[0])+((f&1)?'<em class="bd">L</em>':"")+((f&2)?'<em class="bd p">P</em>':"");
  b.onclick=function(){copy(e[0],b)};
  box.appendChild(b);
 });
}
function fillUser(){
 var u=USER,expMax=u.expMax||1,pct=Math.min(100,Math.floor((u.exp||0)/expMax*100));
 var set=function(s,fn){$$(s).forEach(fn)};
 set(".uname",function(e){e.textContent=u.name||"User"});
 set(".ulv",function(e){e.textContent="LV "+(u.level||0)});
 set(".urole",function(e){e.textContent=(u.role||"MEMBER")+" \u00b7 "+(u.plan||"Pribadi")});
 set(".ulvl",function(e){e.textContent="Level "+(u.level||0)});
 set(".upct",function(e){e.textContent=pct+"%"});
 set(".uexp",function(e){e.textContent=fmt(u.exp||0)+" / "+fmt(expMax)+" EXP"});
 requestAnimationFrame(function(){set(".ubar",function(e){e.style.width=pct+"%"})});
 set(".avaimg",function(e){e.onerror=function(){e.onerror=null;e.src=avaSvg};e.src=u.avatar||avaSvg});
 set(".tfitur",function(e){e.textContent=fmt(TOTAL)});
 set(".tuser",function(e){e.textContent=DATA.totalUser||0});
 $("#pMoney").textContent="Rp"+fmt(u.money||0);$("#pBank").textContent="Rp"+fmt(u.bank||0);
 $("#pLimit").textContent=(u.limit===undefined||u.limit===null)?"0":(u.limit>=1e9?"\u221e":fmt(u.limit));
 $("#pRank").textContent="#"+(u.rank||"-")+" / "+(DATA.totalUser||0);
 var rows=[["sliders","Mode",DATA.mode||"Public"],["terminal","Prefix",PRE],["users","Total user",DATA.totalUser||0],["puzzle","Total fitur",TOTAL],["palette","Tema",UIN[ui]]];
 $("#pInfoBox").innerHTML=rows.map(function(r){return '<div class="ir"><div class="ii">'+I(r[0])+'</div><span>'+r[1]+'</span><b>'+esc(r[2])+'</b></div>'}).join("");
 var wm=DATA.wm||{name:DATA.footer||"",tag:""};
 $("#foot").innerHTML='<div class="wmn"><span>'+esc(wm.name)+'</span>'+I("verified")+'</div>'+(wm.tag?'<span class="wmt">'+esc(wm.tag)+'</span>':"");
}
function spark(i){var x=(i*37%62)+14,y=(i*53%46)+8,x2=(i*29%60)+16,y2=(i*41%50)+20;return '<i class="sp" style="--x:'+x+'%;--y:'+y+'%;--d:'+((i%7)*0.7)+'s"></i><i class="sp" style="--x:'+x2+'%;--y:'+y2+'%;--d:'+((i%5)*0.9+2)+'s"></i>'}
function fire(c){return c.hot?'<span class="fire">'+I("flame")+'</span>':""}
function buildHome(){
 $("#homeGrid").innerHTML=cats.map(function(c,i){
  return '<button class="tile" style="--g:'+c.g+';--i:'+i+'" data-cat="'+i+'"><div class="ico">'+I(c.icon)+'</div><div class="tn">'+esc(c.name)+'</div><div class="tc">'+c.count+' fitur</div>'+fire(c)+spark(i)+'</button>';
 }).join("");
}
function buildKat(){
 var max=Math.max.apply(null,cats.map(function(c){return c.count}).concat([1]));
 $("#katSub").textContent=cats.length+" kategori \u00b7 "+fmt(TOTAL)+" fitur. Pilih salah satu:";
 $("#katList").innerHTML=cats.map(function(c,i){
  return '<button class="row" style="--g:'+c.g+';--i:'+i+'" data-cat="'+i+'"><div class="ico">'+I(c.icon)+'</div><div class="mid"><b>'+esc(c.name)+(c.hot?I("flame"):"")+'</b><small>'+esc(c.desc)+'</small><div class="pb"><i style="width:'+Math.max(8,c.count/max*100)+'%"></i></div></div><span class="pill">'+c.count+'</span></button>';
 }).join("");
}
function renderPage(){
 var p=PAGES[page],c=p.cat;
 $("#bIco").innerHTML=I(c.icon);$("#bIco").style.setProperty("--g",c.g);
 $("#bTitle").textContent=c.name+" \u00b7 "+p.i+"/"+p.n;$("#bCount").textContent=c.count;
 chips(p.list,$("#cmds"));
 $("#pInfo").textContent=(page+1)+" / "+PAGES.length;
 $("#pFirst").disabled=$("#pPrev").disabled=page===0;
 $("#pNext").disabled=$("#pLast").disabled=page===PAGES.length-1;
}
function go(v){
 view=v;$("#q").value="";
 $$(".view").forEach(function(e){e.classList.toggle("on",e.id==="v-"+v)});
 $$("#nav button").forEach(function(b){b.classList.toggle("on",b.dataset.go===v)});
 if(v==="semua"&&PAGES.length)renderPage();
 window.scrollTo(0,0);
}
function openCat(i){
 var c=cats[i];
 for(var k=0;k<PAGES.length;k++){if(PAGES[k].cat===c){page=k;break}}
 go("semua");
}
function search(t){
 t=t.trim().toLowerCase();
 if(!t){$$(".view").forEach(function(e){e.classList.toggle("on",e.id==="v-"+view)});return}
 var hits=[];
 for(var i=0;i<cats.length&&hits.length<80;i++){
  var c=cats[i],byCat=c.name.toLowerCase().indexOf(t)>=0;
  for(var j=0;j<c.cmds.length&&hits.length<80;j++){
   if(byCat||c.cmds[j][0].toLowerCase().indexOf(t)>=0)hits.push(ent(c,c.cmds[j]));
  }
 }
 $$(".view").forEach(function(e){e.classList.toggle("on",e.id==="v-cari")});
 $("#cariSub").textContent=hits.length?hits.length+" hasil untuk \u201c"+t+"\u201d":"";
 if(hits.length)chips(hits,$("#cariCmds"));
 else $("#cariCmds").innerHTML='<div class="empty">Fitur tidak ditemukan. Coba kata kunci lain.</div>';
}
function tip(){
 if(!cats.length)return;
 var c=cats[Math.floor(Math.random()*cats.length)],e=c.cmds[Math.floor(Math.random()*c.cmds.length)];
 tipC=e[0];
 $("#tipCmd").innerHTML=I(c.icon)+esc(e[0]);
 $("#tipDesc").textContent="Dari kategori "+c.name;
}
var t0=Date.now();
function tick(){
 var d=new Date(),w=new Date(d.getTime()+d.getTimezoneOffset()*6e4+7*36e5),p=function(n){return String(n).padStart(2,"0")};
 $("#clock").textContent=p(w.getHours())+":"+p(w.getMinutes())+":"+p(w.getSeconds())+" WIB";
 var h=w.getHours();$("#greet").textContent="Selamat "+(h<4?"Malam":h<11?"Pagi":h<15?"Siang":h<18?"Sore":"Malam");
 var s=Math.floor((DATA.uptime||0)+(Date.now()-t0)/1000);
 $("#up").textContent=Math.floor(s/3600)+"h "+Math.floor(s%3600/60)+"m "+s%60+"s";
}

document.addEventListener("click",function(e){
 var g=e.target.closest("[data-go]");if(g){go(g.dataset.go);return}
 var c=e.target.closest("[data-cat]");if(c)openCat(+c.dataset.cat);
});
$("#q").oninput=function(e){search(e.target.value)};
$("#tipCmd").onclick=function(){if(tipC)copy(tipC,$("#tipCmd"))};
$("#dice").onclick=function(e){var d=e.currentTarget;d.classList.add("roll");setTimeout(function(){d.classList.remove("roll")},500);tip()};
$("#pFirst").onclick=function(){page=0;renderPage()};
$("#pPrev").onclick=function(){page--;renderPage()};
$("#pNext").onclick=function(){page++;renderPage()};
$("#pLast").onclick=function(){page=PAGES.length-1;renderPage()};
try{if(window.matchMedia("(prefers-reduced-motion:reduce)").matches)$$("animateTransform,animate").forEach(function(a){a.remove()})}catch(e){}

fillUser();buildHome();buildKat();tip();tick();setInterval(tick,1000);
})();
</script>
</body>
</html>
`

function buildHtml(data) {
  const json = JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
  return PAGE.replace('/*@DATA*/null', () => json)
}

/* ===== KIRIM (cara yang sama dengan game-dino.js) ===== */
async function htmlGoon(sock, jid, html) {
  const msg = generateWAMessageFromContent(jid, {
    botForwardedMessage: {
      message: {
        richResponseMessage: {
          messageType: 1,
          unifiedResponse: {
            data: Buffer.from(
              JSON.stringify({
                __typename: 'GenAIUnifiedResponse',
                response_id: crypto.randomUUID(),
                sections: [
                  {
                    __typename: 'GenAIUnifiedResponseSection',
                    view_model: {
                      __typename: 'GenAISingleLayoutViewModel',
                      primitive: {
                        __typename: 'FOAHtmlPrimitiveDemoDONOTUSE',
                        trusted_sources: [],
                        payload: html.trim()
                      }
                    }
                  }
                ]
              })
            ).toString('base64')
          },
          contextInfo: {
            isForwarded: true,
            forwardOrigin: 4
          }
        }
      }
    }
  }, {})

  return sock.relayMessage(jid, msg.message, { messageId: msg.key.id })
}

let handler = async (m, ctx = {}) => {
  const conn = ctx.conn || (ctx.relayMessage ? ctx : null) || ctx.sock || m?.conn
  if (!conn || !conn.relayMessage) return console.error('[infobot] Objek sock/koneksi tidak ditemukan!')

  const prefix = ctx.usedPrefix || '.'
  const isOwner = !!ctx.isOwner
  const isPrems = !!ctx.isPrems

  try {
    const pkg = safeRequire('package.json') || {}
    const [profile, cats] = await Promise.all([
      readUser(conn, m, { isOwner, isPrems }),
      Promise.resolve(readCategories(conn, isOwner, prefix))
    ])

    const ui = readUiMode()
    const data = {
      prefix,
      ui,
      // WM: nama owner dari config.js (global.nameowner) + tag versi dari package.json
      wm: {
        name: String(global.nameowner || String(global.wm || '').replace(/[*]/g, '') || 'Harps MD').trim(),
        tag: 'V' + (pkg.version || '1.0.0')
      },
      tema: UI_NAMES[ui],
      mode: global.opts && global.opts['self'] ? 'Self' : 'Public',
      uptime: Math.floor(process.uptime()),
      totalUser: profile.totalUser,
      user: profile.user,
      cats
    }

    await htmlGoon(conn, m.chat, buildHtml(data))
  } catch (e) {
    console.error('[infobot]', e)
    if (typeof m.reply === 'function') m.reply('Gagal membuat infobot: ' + (e.message || e))
  }
}

handler.help = ['infobot']
handler.tags = ['info']
handler.command = /^(infobot|infoweb)$/i

module.exports = handler
module.exports.buildHtml = buildHtml
