const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const fs = require('fs')
const path = require('path')
const AIrich = require('../lib/AIrich')

const PLUGIN_DIR = path.basename(__dirname) === 'plugins' ? __dirname : path.join(process.cwd(), 'plugins')
const EXT = /\.(c|m)?js$/i
const MAX_INLINE_LINES = 565
const MAX_CHUNK_LINES = 565
const MAX_CHUNK_CHARS = 30000
const CHUNK_DELAY_MS = 400

const flat = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '')

function cleanQuery(text) {
  return String(text)
    .toLowerCase()
    .replace(/[`'"]/g, '')
    .replace(/\\/g, '/')
    .trim()
    .replace(/^\.?\/+/, '')
    .replace(/^plugins\//, '')
    .replace(EXT, '')
    .replace(/\s+/g, '-')
}

function walk(dir, depth = 0, out = []) {
  if (depth > 4) return out
  let items
  try { items = fs.readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const it of items) {
    if (it.name.startsWith('.') || it.name === 'node_modules') continue
    const full = path.join(dir, it.name)
    if (it.isDirectory()) walk(full, depth + 1, out)
    else if (EXT.test(it.name)) out.push(full)
  }
  return out
}

function loadEntries() {
  return walk(PLUGIN_DIR).map((file) => {
    const rel = path.relative(PLUGIN_DIR, file).replace(/\\/g, '/')
    const noExt = rel.replace(EXT, '').toLowerCase()
    const base = path.basename(noExt)
    const tail = base.includes('-') ? base.split('-').slice(1).join('-') : base
    return { file, rel, noExt, base, tail, fbase: flat(base), ftail: flat(tail), fnoExt: flat(noExt) }
  })
}

function levenshtein(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i])
  for (let j = 1; j <= b.length; j++) dp[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      )
  return dp[a.length][b.length]
}

const similarity = (a, b) => (a && b ? 1 - levenshtein(a, b) / Math.max(a.length, b.length) : 0)

function nameScore(e, q, fq) {
  if (e.noExt === q) return 100
  if (e.base === q) return 98
  if (e.fbase === fq) return 96
  if (e.ftail === fq) return 90
  if (e.fbase.startsWith(fq)) return 75
  if (e.ftail.startsWith(fq)) return 70
  if (e.fnoExt.includes(fq)) return 55
  return 0
}

function commandWords(code) {
  const m = code.match(/handler\.command\s*=\s*([^\n;]+)/)
  return m ? (m[1].match(/[a-z0-9_-]+/gi) || []) : []
}

function readSafe(file) {
  try { return fs.readFileSync(file, 'utf8') } catch { return '' }
}

function resolve(text) {
  const entries = loadEntries()
  const q = cleanQuery(text)
  const fq = flat(q)
  if (!fq) return { entries, matches: [], suggestions: [] }

  let scored = entries.map((e) => ({ e, s: nameScore(e, q, fq) })).filter((x) => x.s > 0)

  if (!scored.length || Math.max(...scored.map((x) => x.s)) < 90) {
    for (const e of entries) {
      if (scored.some((x) => x.e === e)) continue
      const code = readSafe(e.file)
      if (code.length > 300000) continue
      if (commandWords(code).some((w) => flat(w) === fq)) scored.push({ e, s: 60 })
    }
  }

  scored.sort((a, b) => b.s - a.s || a.e.rel.localeCompare(b.e.rel))
  const top = scored.length ? scored[0].s : 0

  if (top >= 55) {
    const matches = scored.filter((x) => x.s === top).map((x) => x.e)
    return { entries, matches, suggestions: [] }
  }

  const suggestions = entries
    .map((e) => ({ e, sim: Math.max(similarity(e.fbase, fq), similarity(e.ftail, fq)) }))
    .filter((x) => x.sim >= 0.5)
    .sort((a, b) => b.sim - a.sim)
    .slice(0, 5)
    .map((x) => x.e)
  return { entries, matches: [], suggestions }
}

let handler = async (m, { conn, text, usedPrefix, command }) => {
  if (!text) {
    const names = loadEntries().map((e) => e.rel).sort()
    const shown = names.slice(0, 40).map((n) => `• ${n}`).join('\n')
    return m.reply(
      `Masukkan nama plugin!\n\n*Contoh:*\n${usedPrefix + command} menu\n${usedPrefix + command} menu.js\n${usedPrefix + command} main-menu\n\n` +
      `*Total plugin:* ${names.length}\n${shown}${names.length > 40 ? '\n• ...' : ''}`
    )
  }

  await conn.sendMessage(m.chat, { react: { text: '🕕', key: m.key } });
  try {
    const { matches, suggestions } = resolve(text)

    if (!matches.length) {
      await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
      let msg = `Plugin *${text}* tidak ditemukan di folder plugins.`
      if (suggestions.length) msg += `\n\n*Maksud kamu:*\n` + suggestions.map((e) => `• ${usedPrefix + command} ${e.rel}`).join('\n')
      return m.reply(msg)
    }

    if (matches.length > 1) {
      await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
      return m.reply(
        `Ditemukan *${matches.length}* plugin yang cocok, pilih salah satu:\n\n` +
        matches.slice(0, 15).map((e) => `• ${usedPrefix + command} ${e.rel}`).join('\n')
      )
    }

    const { file, rel } = matches[0]
    const buf = fs.readFileSync(file)
    const code = buf.toString('utf8')
    const lines = code.split('\n')
    const cmd = (code.match(/handler\.command\s*=\s*([^\n;]+)/) || [])[1]

    const info = [
      'Info Plugin',
      `Nama   : ${path.basename(file)}`,
      `Path   : plugins/${rel}`,
      `Ukuran : ${(buf.length / 1024).toFixed(1)} KB`,
      `Baris  : ${lines.length}`,
      `Command: ${cmd ? cmd.trim().slice(0, 60) : '-'}`
    ].join('\n')

    const sendFile = (caption) => conn.sendMessage(m.chat, {
      document: buf,
      fileName: path.basename(file),
      mimetype: 'text/javascript',
      caption
    }, { quoted: m })

    if (lines.length > MAX_INLINE_LINES) {
      await sendFile(info + `\n\nKode ${lines.length} baris (lebih dari ${MAX_INLINE_LINES}), jadi dikirim sebagai file.`)
    } else {
      const { failed } = await AIrich.sendCode(conn, m.chat, code, {
        language: 'javascript',
        maxLines: MAX_CHUNK_LINES,
        maxChars: MAX_CHUNK_CHARS,
        delay: CHUNK_DELAY_MS,
        header: (parts) => '```' + info + (parts > 1 ? `\nBagian : ${parts} pesan` : '') + '```'
      })
      if (failed.length) {
        await m.reply(`Bagian ${failed.join(', ')} gagal tampil sebagai pesan, kode lengkap dikirim sebagai file.`)
        await sendFile(`📄 plugins/${rel}`)
      }
    }

    await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });
  } catch (e) {
    console.error(e);
    await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
    m.reply(global.eror);
  }
}
handler.command = ['getplugin', 'getplugins'];
handler.help = ['getplugin <nama>'];
handler.tags = ['owner'];
handler.owner = true;
handler.premium = false;
handler.limit = false;
handler.noJadibot = true
module.exports = handler;