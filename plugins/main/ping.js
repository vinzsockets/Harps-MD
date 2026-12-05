'use strict'
/*
 * plugins/main/ping.js (CommonJS)
 * Cek respon + statistik runtime bot, tampil sebagai gambar + tombol native.
 * Tanpa settings.js dan tanpa ButtonV2: pesan interactive dibangun sama seperti menu.js
 * (generateWAMessageFromContent + viewOnceMessage + nativeFlowMessage + relayMessage).
 */
const os = require('os')
const fs = require('fs')
const path = require('path')

// Sama seperti menu.js: fungsi baileys diambil langsung lewat require
const { generateWAMessageFromContent, prepareWAMessageMedia, buildInteractiveAdditionalNodes } = require('@vinzsocket/baileys')

// canvas dimuat saat dipakai (bukan saat plugin di-load), jadi kalau modul canvas
// belum terpasang, ping tetap jalan dan membalas teks biasa.
let _createCanvas = null
const getCreateCanvas = () => {
  if (_createCanvas) return _createCanvas
  try { _createCanvas = require('@napi-rs/canvas').createCanvas } catch {
    _createCanvas = require('canvas').createCanvas
  }
  return _createCanvas
}

const W = 720, H = 430

const clean = (v, f = '-') => String(v ?? f).replace(/\s+/g, ' ').trim()

const bytes = n => {
  if (!Number.isFinite(n) || n <= 0) return '0 MB'
  const u = ['B', 'KB', 'MB', 'GB']
  let i = 0, x = n
  while (x >= 1024 && i < u.length - 1) x /= 1024, i++
  return `${x.toFixed(i >= 2 ? 1 : 0)} ${u[i]}`
}

const uptime = s => {
  const d = Math.floor(s / 86400)
  const h = Math.floor(s % 86400 / 3600)
  const m = Math.floor(s % 3600 / 60)
  const sec = Math.floor(s % 60)
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`, sec && `${sec}s`].filter(Boolean).join(' ') || '0s'
}

// pengganti settings.js: nama bot dari global.wm, versi dari package.json, mode dari opts.self
const botInfo = () => {
  let version = '1.0'
  try { version = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')).version || version } catch {}
  const name = clean(String(global.wm || 'Harps-MD').replace(/[*_~`]/g, ''), 'Harps-MD')
  const self = global.opts && global.opts['self']
  return { name, version, mode: self ? 'Self' : 'Public' }
}

const getStats = (latency, conn) => {
  const cpu = os.cpus() || []
  const mem = process.memoryUsage()
  const total = os.totalmem()
  const used = total - os.freemem()
  const load = os.loadavg?.() || [0, 0, 0]
  const info = botInfo()

  return {
    latency,
    bot: info.name,
    version: info.version,
    mode: info.mode,
    footer: info.name,
    year: new Date().getFullYear(),
    platform: `${os.platform()} ${os.arch()}`,
    node: process.version,
    cpu: clean(cpu[0]?.model, 'Unknown CPU'),
    cores: cpu.length,
    ram: `${bytes(used)} / ${bytes(total)}`,
    rss: bytes(mem.rss),
    heap: `${bytes(mem.heapUsed)} / ${bytes(mem.heapTotal)}`,
    load: load.map(v => Number(v).toFixed(2)).join(' / '),
    uptime: uptime(process.uptime()),
    pid: process.pid
  }
}

// roundRect manual supaya jalan di @napi-rs/canvas maupun node-canvas
const path2 = (c, x, y, w, h, r) => {
  r = Math.min(r, w / 2, h / 2)
  c.beginPath()
  c.moveTo(x + r, y)
  c.arcTo(x + w, y, x + w, y + h, r)
  c.arcTo(x + w, y + h, x, y + h, r)
  c.arcTo(x, y + h, x, y, r)
  c.arcTo(x, y, x + w, y, r)
  c.closePath()
}

const rr = (c, x, y, w, h, r, fill, stroke) => {
  path2(c, x, y, w, h, r)
  if (fill) c.fillStyle = fill, c.fill()
  if (stroke) c.strokeStyle = stroke, c.lineWidth = 1, c.stroke()
}

const tx = (c, v, x, y, s, color = '#f1f3f6', weight = 'normal', align = 'left') => {
  c.font = `${weight} ${s}px Arial`
  c.fillStyle = color
  c.textAlign = align
  c.textBaseline = 'middle'
  c.fillText(clean(v), x, y)
}

const fit = (c, v, width, size = 10, weight = 'bold') => {
  const full = clean(v)
  let x = full
  c.font = `${weight} ${size}px Arial`
  while (x.length > 3 && c.measureText(x).width > width) x = x.slice(0, -1)
  return x.length < full.length ? `${x}…` : x
}

const neo = (c, x, y, w, h, r = 18) => {
  c.save()
  c.shadowColor = 'rgba(0,0,0,.58)'
  c.shadowBlur = 18
  c.shadowOffsetX = 6
  c.shadowOffsetY = 6
  rr(c, x, y, w, h, r, '#181b21')
  c.restore()

  c.save()
  c.shadowColor = 'rgba(255,255,255,.055)'
  c.shadowBlur = 15
  c.shadowOffsetX = -5
  c.shadowOffsetY = -5
  rr(c, x, y, w, h, r, '#181b21')
  c.restore()

  rr(c, x, y, w, h, r, null, 'rgba(255,255,255,.055)')
}

const line = (c, x, y, w) => {
  c.strokeStyle = 'rgba(255,255,255,.065)'
  c.lineWidth = 1
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(x + w, y)
  c.stroke()
}

const card = (c, x, y, w, title, value, accent) => {
  neo(c, x, y, w, 58, 16)

  c.save()
  c.shadowColor = accent
  c.shadowBlur = 9
  c.fillStyle = accent
  c.beginPath()
  c.arc(x + 19, y + 29, 4, 0, Math.PI * 2)
  c.fill()
  c.restore()

  tx(c, title, x + 32, y + 20, 8, '#737b87', 'bold')
  tx(c, fit(c, value, w - 42, 13), x + 32, y + 39, 13, '#edf0f4', 'bold')
}

const row = (c, x, y, w, title, value) => {
  tx(c, title, x, y, 9, '#737b87')
  tx(c, fit(c, value, w, 10), x + w, y, 10, '#e4e8ed', 'bold', 'right')
}

const makeCanvas = s => {
  const canvas = getCreateCanvas()(W, H)
  const c = canvas.getContext('2d')

  const bg = c.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#101216')
  bg.addColorStop(.5, '#191c22')
  bg.addColorStop(1, '#101216')
  c.fillStyle = bg
  c.fillRect(0, 0, W, H)

  const glow = c.createRadialGradient(610, 30, 10, 610, 30, 230)
  glow.addColorStop(0, 'rgba(174,188,255,.12)')
  glow.addColorStop(1, 'rgba(174,188,255,0)')
  c.fillStyle = glow
  c.fillRect(430, 0, 290, 210)

  tx(c, s.bot.toUpperCase(), 30, 28, 9, '#aebcff', 'bold')
  tx(c, 'PING', 30, 55, 23, '#f3f5f8', 'bold')
  tx(c, 'SYSTEM PERFORMANCE', 30, 77, 8, '#747c87', 'bold')

  neo(c, 610, 25, 80, 34, 17)
  c.fillStyle = '#8fd3ad'
  c.beginPath()
  c.arc(629, 42, 4, 0, Math.PI * 2)
  c.fill()
  tx(c, 'ONLINE', 640, 42, 8, '#dff7e8', 'bold')

  card(c, 30, 100, 155, 'RESPONSE', `${s.latency} ms`, '#aebcff')
  card(c, 197, 100, 155, 'UPTIME', s.uptime, '#8fd3ad')
  card(c, 364, 100, 155, 'MEMORY', s.rss, '#d5b878')
  card(c, 531, 100, 159, 'CPU CORE', s.cores, '#9ed9e8')

  neo(c, 30, 174, 325, 204, 20)
  tx(c, 'SYSTEM', 50, 199, 8, '#aebcff', 'bold')
  tx(c, 'Runtime', 50, 218, 14, '#f0f2f5', 'bold')
  line(c, 50, 233, 285)
  row(c, 50, 253, 285, 'Platform', s.platform)
  row(c, 50, 275, 285, 'Node.js', s.node)
  row(c, 50, 297, 285, 'CPU Core', s.cores)
  row(c, 50, 319, 285, 'Process', s.pid)
  row(c, 50, 341, 285, 'Mode', s.mode)
  row(c, 50, 363, 285, 'Version', s.version)

  neo(c, 375, 174, 315, 204, 20)
  tx(c, 'RESOURCE', 395, 199, 8, '#9ed9e8', 'bold')
  tx(c, 'Usage', 395, 218, 14, '#f0f2f5', 'bold')
  line(c, 395, 233, 275)
  row(c, 395, 253, 275, 'RAM', s.ram)
  row(c, 395, 275, 275, 'RSS', s.rss)
  row(c, 395, 297, 275, 'Heap', s.heap)
  row(c, 395, 319, 275, 'Load', s.load)
  row(c, 395, 341, 275, 'CPU', s.cpu)

  const total = os.totalmem()
  const used = total - os.freemem()
  const rp = total ? Math.min(1, used / total) : 0
  const mem = process.memoryUsage()
  const hp = mem.heapTotal ? Math.min(1, mem.heapUsed / mem.heapTotal) : 0

  tx(c, 'RAM', 395, 360, 7, '#737b87', 'bold')
  rr(c, 425, 356, 105, 8, 4, '#0d0f13')
  rr(c, 428, 359, Math.max(3, 99 * rp), 2, 1, '#9ed9e8')

  tx(c, 'HEAP', 550, 360, 7, '#737b87', 'bold')
  rr(c, 585, 356, 85, 8, 4, '#0d0f13')
  rr(c, 588, 359, Math.max(3, 79 * hp), 2, 1, '#aebcff')

  tx(c, `${s.footer} • ${s.year}`, 30, 402, 8, '#666d78')
  tx(c, `${s.bot} • Runtime Statistics`, W - 30, 402, 8, '#666d78', 'normal', 'right')

  return canvas.toBuffer('image/jpeg')
}

const buildPing = s => [
  `🏓 *PONG • ${s.bot.toUpperCase()}*`,
  '',
  '> ╭─〔 ★ RESPONSE 〕',
  `> │ Speed  : *${s.latency} ms*`,
  `> │ Status : *Online & Stable*`,
  `> │ Uptime : *${s.uptime}*`,
  '> ╰──────────',
  '',
  '> ╭─〔 ✧ SYSTEM 〕',
  `> │ Platform : *${s.platform}*`,
  `> │ Node.js  : *${s.node}*`,
  `> │ CPU Core : *${s.cores}*`,
  `> │ Process  : *${s.pid}*`,
  '> ╰──────────',
  '',
  '> ╭─〔 ☣︎ RESOURCE 〕',
  `> │ RAM  : *${s.ram}*`,
  `> │ RSS  : *${s.rss}*`,
  `> │ Heap : *${s.heap}*`,
  `> │ Load : *${s.load}*`,
  '> ╰──────────',
  '',
  '> ╭─〔 🜲 BOT 〕',
  `> │ Name    : *${s.bot}*`,
  `> │ Version : *${s.version}*`,
  `> │ Mode    : *${s.mode}*`,
  '> ╰──────────\n'
].join('\n')

let handler = async (m, { conn, usedPrefix }) => {
  // latensi = selisih waktu pesan masuk sampai sekarang (detik -> ms), minimal 0
  const sent = Number(m.messageTimestamp?.low ?? m.messageTimestamp) || 0
  const latency = sent ? Math.max(0, Date.now() - sent * 1000) : 0

  const stats = getStats(latency, conn)
  const body = buildPing(stats)
  const footer = `${stats.footer} • ${stats.year}`

  let image = null
  try { image = makeCanvas(stats) } catch (e) { console.error('[ping] canvas gagal:', e.message) }

  try {
    // ---- persis pola menu.js ----
    const header = { hasMediaAttachment: false }
    if (image) {
      const media = await prepareWAMessageMedia({
        document: image,
        fileName: 'Ping.jpg',
        mimetype: 'image/jpeg',
        jpegThumbnail: image
      }, { upload: conn.waUploadToServer })
      header.hasMediaAttachment = true
      header.documentMessage = media.documentMessage
    }

    const sheetParams = JSON.stringify({
      bottom_sheet: { in_thread_buttons_limit: 1, divider_indices: [1] },
      tap_target_configuration: { title: stats.bot, button_index: 0 }
    })

    const buttons = [{
      name: 'quick_reply',
      buttonParamsJson: JSON.stringify({ display_text: 'OWNER BOT', id: `${usedPrefix}owner` })
    }]

    const msg = generateWAMessageFromContent(m.chat, {
      viewOnceMessage: {
        message: {
          messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
          interactiveMessage: {
            contextInfo: { mentionedJid: [m.sender] },
            body: { text: '\u200B' },              // body tak terlihat, teks ada di footer (seperti menu.js)
            footer: { text: `${body}\n${footer}` },
            header,
            nativeFlowMessage: { messageParamsJson: sheetParams, buttons }
          }
        }
      }
    }, { quoted: m })

    await conn.relayMessage(m.chat, msg.message, {
      messageId: msg.key.id,
      additionalNodes: buildInteractiveAdditionalNodes(m.chat, msg.message)
    })
    return
  } catch (e) {
    console.error('[ping] interactive gagal:', e?.message || e)
  }

  // cadangan: tanpa tombol, supaya ping tidak pernah diam
  try {
    if (image) await conn.sendMessage(m.chat, { image, caption: body }, { quoted: m })
    else await m.reply(body)
  } catch (e) {
    console.error('[ping] kirim biasa gagal:', e?.message || e)
    await m.reply(`🏓 PONG • ${stats.bot}\nSpeed: ${stats.latency} ms\nUptime: ${stats.uptime}`)
  }
}

handler.command = ['ping']
handler.help = ['ping']
handler.tags = ['main']

module.exports = handler
