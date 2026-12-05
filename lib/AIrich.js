/**
 * lib/AIrich.js  —  builder richResponseMessage (gaya Meta AI) untuk bot WhatsApp
 *
 *   const AIrich = require('../lib/AIrich')
 *   await new AIrich()
 *     .addHeading('Judul')
 *     .addCallout('tip', 'Pakai variasi blok, jangan tabel terus')
 *     .addSteps(['Buka menu', 'Pilih perintah', 'Selesai'])
 *     .addCode('python', 'print("hi")')
 *     .send(conn, m.chat)
 *
 * Daftar 20 fitur: lihat AIrich.features atau AIrich.help()
 */
const crypto = require('crypto')

// ===================== konstanta =====================
// messageType submessage (urut sesuai enum AIRichResponseSubMessageType)
const SUB = { GRID_IMAGE: 1, TEXT: 2, INLINE_IMAGE: 3, TABLE: 4, CODE: 5, DYNAMIC: 6, MAP: 7, LATEX: 8, CONTENT_ITEMS: 9 }
// highlightType blok kode
const HL = { DEFAULT: 0, KEYWORD: 1, METHOD: 2, STRING: 3, NUMBER: 4 }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const cell = (v) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v))
const mono = (s) => '```' + s + '```'

// ===================== syntax highlight multi-bahasa =====================
const kw = (s) => new Set(s.split(' '))
const C_COMMENT = '//[^\\n]*|/\\*[\\s\\S]*?\\*/'
const HASH_COMMENT = '#[^\\n]*'
const JS_KW = 'await async break case catch class const continue default delete do else export extends false finally for from function if import in instanceof let new null of return static super switch this throw true try typeof undefined var void while yield'
const C_KW = 'auto break case char const continue default do double else enum extern float for goto if int long register return short signed sizeof static struct switch typedef union unsigned void volatile while'

const LANGS = {
  javascript: { kw: kw(JS_KW), comment: C_COMMENT },
  typescript: { kw: kw(JS_KW + ' interface type enum implements public private protected readonly abstract as namespace declare'), comment: C_COMMENT },
  python: { kw: kw('and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return self True try while with yield'), comment: HASH_COMMENT, triple: true },
  bash: { kw: kw('if then else elif fi for while do done case esac function in echo export local return exit cd ls cat grep sudo'), comment: HASH_COMMENT },
  json: { kw: kw('true false null'), comment: '' },
  html: { kw: kw(''), comment: '<!--[\\s\\S]*?-->' },
  css: { kw: kw(''), comment: '/\\*[\\s\\S]*?\\*/' },
  php: { kw: kw('abstract and array as break case catch class const continue declare default do echo else elseif extends false final finally fn for foreach function global if implements include interface isset namespace new null or private protected public require return static switch this throw trait true try use var while yield'), comment: C_COMMENT + '|' + HASH_COMMENT },
  java: { kw: kw('abstract boolean break byte case catch char class const continue default do double else enum extends false final finally float for if implements import instanceof int interface long new null package private protected public return short static super switch this throw throws true try void volatile while'), comment: C_COMMENT },
  c: { kw: kw(C_KW), comment: C_COMMENT },
  cpp: { kw: kw(C_KW + ' bool catch class delete false namespace new nullptr private protected public template this throw true try typename using virtual'), comment: C_COMMENT },
  go: { kw: kw('break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var true false nil'), comment: C_COMMENT },
  rust: { kw: kw('as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while'), comment: C_COMMENT },
  sql: { kw: kw('select from where insert into values update set delete create table drop alter join left right inner outer on group by order having limit and or not null as distinct union primary key foreign references index'), comment: '--[^\\n]*|/\\*[\\s\\S]*?\\*/', ci: true },
  diff: { diff: true }
}
const ALIAS = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', node: 'javascript', jsx: 'javascript',
  ts: 'typescript', tsx: 'typescript', py: 'python', sh: 'bash', shell: 'bash', zsh: 'bash',
  htm: 'html', xml: 'html', golang: 'go', rs: 'rust', 'c++': 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', h: 'c',
  cs: 'java', csharp: 'java', 'c#': 'java', kt: 'java', kotlin: 'java', patch: 'diff'
}
const GENERIC = { kw: kw(JS_KW + ' def end then elif fi'), comment: C_COMMENT + '|' + HASH_COMMENT }

const STR_RE = '"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'|`(?:\\\\.|[^`\\\\])*`'
const TRIPLE_RE = '"""[\\s\\S]*?"""|\'\'\'[\\s\\S]*?\'\'\''

function resolveLang(language) {
  const key = String(language || '').toLowerCase().trim()
  const def = LANGS[ALIAS[key] || key] || GENERIC
  if (!def.diff && !def.re) {
    const strings = (def.triple ? TRIPLE_RE + '|' : '') + STR_RE
    def.re = new RegExp(
      '(' + (def.comment || '(?!)') + ')|(' + strings + ')|(\\b\\d+(?:\\.\\d+)?\\b)|([A-Za-z_$][\\w$]*)|([\\s\\S])', 'g'
    )
  }
  return def
}

function pushBlock(blocks, type, content) {
  const last = blocks[blocks.length - 1]
  if (last && last.highlightType === type) last.codeContent += content
  else blocks.push({ highlightType: type, codeContent: content })
}

/** Pecah kode jadi codeBlocks [{ highlightType, codeContent }] — gabungan semua blok = kode asli */
function highlight(code = '', language = 'javascript') {
  code = String(code)
  const def = resolveLang(language)
  const blocks = []

  if (def.diff) {
    code.split('\n').forEach((line, i, arr) => {
      const type = line.startsWith('+') ? HL.STRING : line.startsWith('-') ? HL.NUMBER : line.startsWith('@@') ? HL.KEYWORD : HL.DEFAULT
      pushBlock(blocks, type, line + (i < arr.length - 1 ? '\n' : ''))
    })
    return blocks
  }

  const re = def.re
  re.lastIndex = 0
  let match
  while ((match = re.exec(code)) !== null) {
    const [token, comment, str, num, ident] = match
    if (comment) pushBlock(blocks, HL.DEFAULT, token)
    else if (str) pushBlock(blocks, HL.STRING, token)
    else if (num) pushBlock(blocks, HL.NUMBER, token)
    else if (ident) {
      const word = def.ci ? ident.toLowerCase() : ident
      if (def.kw.has(word)) pushBlock(blocks, HL.KEYWORD, token)
      else if (code[re.lastIndex] === '(') pushBlock(blocks, HL.METHOD, token)
      else pushBlock(blocks, HL.DEFAULT, token)
    } else pushBlock(blocks, HL.DEFAULT, token)
  }
  return blocks
}

// ===================== util lain =====================
const EXT_LANG = {
  js: 'javascript', cjs: 'javascript', mjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
  py: 'python', sh: 'bash', bash: 'bash', json: 'json', html: 'html', htm: 'html', xml: 'html', css: 'css',
  php: 'php', java: 'java', c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', hpp: 'cpp', go: 'go', rs: 'rust', sql: 'sql',
  diff: 'diff', patch: 'diff'
}

function diffLines(a, b) {
  const A = String(a).split('\n'), B = String(b).split('\n')
  if (A.length * B.length > 4e6) return [...A.map((l) => '- ' + l), ...B.map((l) => '+ ' + l)]
  const dp = Array.from({ length: A.length + 1 }, () => new Uint16Array(B.length + 1))
  for (let i = A.length - 1; i >= 0; i--)
    for (let j = B.length - 1; j >= 0; j--)
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const out = []
  let i = 0, j = 0
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) { out.push('  ' + A[i]); i++; j++ }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push('- ' + A[i++])
    else out.push('+ ' + B[j++])
  }
  while (i < A.length) out.push('- ' + A[i++])
  while (j < B.length) out.push('+ ' + B[j++])
  return out
}

const NUM_EMOJI = ['0️⃣', '1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟']
const CALLOUT = { tip: '💡 Tips', info: 'ℹ️ Info', warn: '⚠️ Peringatan', error: '❌ Error', success: '✅ Berhasil', note: '📝 Catatan' }

// ===================== class AIrich =====================
class AIrich {
  constructor({ botJid = '0@bot', forwardOrigin = 4 } = {}) {
    this.submessages = []
    this.botJid = botJid
    this.forwardOrigin = forwardOrigin
    this.quoted = null
    this.mentions = []
  }

  get length() { return this.submessages.length }

  clear() { this.submessages = []; return this }

  // ---------- 1-3: dasar ----------
  /** 1. Teks (markdown) */
  addText(text) {
    this.submessages.push({ messageType: SUB.TEXT, messageText: String(text) })
    return this
  }

  /** 2. Blok kode + syntax highlight otomatis (js, ts, python, bash, json, html, css, php, java, c, cpp, go, rust, sql, diff) */
  addCode(language = 'javascript', code = '', codeBlocks = null) {
    this.submessages.push({
      messageType: SUB.CODE,
      codeMetadata: { codeLanguage: language, codeBlocks: codeBlocks || highlight(String(code), language) }
    })
    return this
  }

  /** 3. Tabel; baris pendek otomatis dipadatkan supaya tidak ada sel kosong rusak */
  addTable(title, rows = [], header = true) {
    if (!rows.length) return this
    const width = Math.max(...rows.map((r) => r.length))
    this.submessages.push({
      messageType: SUB.TABLE,
      tableMetadata: {
        title: String(title || ''),
        rows: rows.map((r, i) => ({
          items: Array.from({ length: width }, (_, k) => cell(r[k])),
          isHeading: header && i === 0
        }))
      }
    })
    return this
  }

  // ---------- 4-9: teks terstruktur ----------
  /** 4. Judul (level 1-6) */
  addHeading(text, level = 2) {
    return this.addText('#'.repeat(Math.min(6, Math.max(1, level))) + ' ' + text)
  }

  /** 5. Daftar poin / bernomor, array di dalam array = sub-poin */
  addList(items = [], { ordered = false, start = 1 } = {}) {
    const lines = []
    const walk = (arr, depth) => {
      let n = start
      for (const it of arr) {
        if (Array.isArray(it)) walk(it, depth + 1)
        else lines.push('  '.repeat(depth) + (ordered ? `${n++}.` : '-') + ' ' + it)
      }
    }
    walk(items, 0)
    return this.addText(lines.join('\n'))
  }

  /** 6. Checklist: ['teks', { text, done }] */
  addChecklist(items = []) {
    return this.addText(items.map((it) => {
      const o = typeof it === 'string' ? { text: it, done: false } : it
      return `${o.done ? '✅' : '⬜'} ${o.text}`
    }).join('\n'))
  }

  /** 7. Kutipan */
  addQuote(text) {
    return this.addText(String(text).split('\n').map((l) => '> ' + l).join('\n'))
  }

  /** 8. Callout: tip | info | warn | error | success | note */
  addCallout(type = 'info', text = '') {
    return this.addText(`${CALLOUT[type] || CALLOUT.info}: ${text}`)
  }

  // ---------- 10-14: data ringkas ----------
  /** 9. Blok info monospace "Kunci : nilai" */
  addInfo(title, data = {}) {
    const pairs = Array.isArray(data) ? data : Object.entries(data)
    const pad = Math.max(0, ...pairs.map(([k]) => String(k).length))
    const body = pairs.map(([k, v]) => `${String(k).padEnd(pad)} : ${cell(v)}`).join('\n')
    return this.addText(mono((title ? title + '\n' : '') + body))
  }

  /** 10. Daftar tautan: [{ title, url }] | [url] | { judul: url } */
  addLinks(links = [], { title = '' } = {}) {
    const list = Array.isArray(links) ? links : Object.entries(links).map(([t, url]) => ({ title: t, url }))
    const lines = list.map((l) => (typeof l === 'string' ? `• ${l}` : `• ${l.title} — ${l.url}`))
    return this.addText((title ? `## ${title}\n` : '') + lines.join('\n'))
  }

  /** 11. Progress bar */
  addProgress(label, value, max = 100, width = 12) {
    const ratio = Math.max(0, Math.min(1, max ? value / max : 0))
    const filled = Math.round(ratio * width)
    return this.addText(mono(`${label}\n${'█'.repeat(filled)}${'░'.repeat(width - filled)} ${Math.round(ratio * 100)}%`))
  }

  /** 12. Langkah-langkah bernomor emoji */
  addSteps(steps = []) {
    return this.addText(steps.map((s, i) => `${NUM_EMOJI[i + 1] || i + 1 + '.'} ${s}`).join('\n'))
  }

  // ---------- 13-14: kode ----------
  /** 13. Diff dua teks (baris + hijau, baris - merah/oranye tergantung tema) */
  addDiff(oldText, newText) {
    return this.addCode('diff', diffLines(oldText, newText).join('\n'))
  }

  /** 14. File kode: bahasa dari ekstensi, nama file di atas, nomor baris opsional */
  addCodeFile(filename, content, { numbered = false, start = 1, language } = {}) {
    const ext = String(filename).split('.').pop().toLowerCase()
    const lang = language || EXT_LANG[ext] || ext
    let text = String(content)
    if (numbered) {
      const lines = text.split('\n')
      const w = String(start + lines.length - 1).length
      text = lines.map((l, i) => `${String(start + i).padStart(w)} | ${l}`).join('\n')
    }
    return this.addText('📄 ' + filename).addCode(lang, text)
  }

  // ---------- 15: menu ----------
  /** 15. Menu perintah (teks, bukan tabel): [{ cmd, desc }] | { cmd: desc } */
  addMenu(title, items = [], prefix = '.') {
    const list = Array.isArray(items) ? items : Object.entries(items).map(([cmd, desc]) => ({ cmd, desc }))
    const lines = list.map((i) => `▫️ *${prefix}${i.cmd}*${i.desc ? '\n      ' + i.desc : ''}`)
    return this.addText((title ? `## ${title}\n` : '') + lines.join('\n'))
  }

  /** Submessage mentah untuk tipe yang belum dibungkus (bukan fitur bernomor) */
  addRaw(submessage) { this.submessages.push(submessage); return this }

  // ---------- 16-17: amplop pesan ----------
  /** 16. Balas (quote) pesan m; belum tentu dirender semua versi WA */
  setQuoted(m) {
    if (m && m.key && m.key.id) {
      this.quoted = {
        stanzaId: m.key.id,
        participant: m.key.participant || m.sender || m.key.remoteJid,
        quotedMessage: m.message
      }
    }
    return this
  }

  /** 17. Mention: isi juga teks dengan @nomor */
  setMentions(jids = []) { this.mentions = [].concat(jids); return this }

  _contextInfo() {
    const ctx = {
      forwardingScore: 1,
      isForwarded: true,
      forwardedAiBotMessageInfo: { botJid: this.botJid },
      forwardOrigin: this.forwardOrigin
    }
    if (this.quoted) Object.assign(ctx, this.quoted)
    if (this.mentions.length) ctx.mentionedJid = this.mentions
    return ctx
  }

  // ---------- output ----------
  /** Hasil akhir untuk conn.relayMessage */
  build() {
    return {
      botForwardedMessage: {
        message: { richResponseMessage: { messageType: 1, submessages: this.submessages, contextInfo: this._contextInfo() } }
      }
    }
  }

  /** Versi unifiedResponse (data base64 JSON) */
  buildUnified(sections = [], responseId = null) {
    const data = Buffer.from(JSON.stringify({ response_id: responseId || crypto.randomUUID(), sections })).toString('base64')
    return {
      botForwardedMessage: {
        message: { richResponseMessage: { unifiedResponse: { data }, contextInfo: this._contextInfo() } }
      }
    }
  }

  /** Versi teks biasa (monospace untuk kode & tabel) — cadangan internal untuk send() */
  toText() {
    const out = []
    for (const s of this.submessages) {
      if (s.messageType === SUB.TEXT) out.push(s.messageText)
      else if (s.messageType === SUB.CODE) out.push(mono(s.codeMetadata.codeBlocks.map((b) => b.codeContent).join('')))
      else if (s.messageType === SUB.TABLE) {
        const rows = s.tableMetadata.rows.map((r) => r.items)
        const w = rows[0].map((_, c) => Math.max(...rows.map((r) => r[c].length)))
        const line = (r) => r.map((v, c) => v.padEnd(w[c])).join(' | ')
        const lines = rows.map(line)
        if (s.tableMetadata.rows[0].isHeading) lines.splice(1, 0, w.map((n) => '-'.repeat(n)).join('-+-'))
        out.push((s.tableMetadata.title ? s.tableMetadata.title + '\n' : '') + mono(lines.join('\n')))
      }
    }
    return out.join('\n\n')
  }

  /**
   * 18. Kirim. Kalau relayMessage melempar error dan fallback = true,
   * dikirim versi teks biasa. opts: { fallback = true, quoted, relayOptions }
   */
  async send(conn, jid, opts = {}) {
    const { fallback = true, quoted, relayOptions = {} } = opts
    try {
      return await conn.relayMessage(jid, this.build(), relayOptions)
    } catch (e) {
      if (!fallback) throw e
      return conn.sendMessage(jid, { text: this.toText() || '-' }, quoted ? { quoted } : {})
    }
  }

  async sendUnified(conn, jid, sections, options = {}) {
    return conn.relayMessage(jid, this.buildUnified(sections), options)
  }

  // ---------- statik ----------
  /** 19. Markdown -> rich: ``` kode ```, tabel | a | b |, sisanya teks */
  static fromMarkdown(md = '', rich = new AIrich()) {
    const lines = String(md).replace(/\r\n/g, '\n').split('\n')
    let buf = []
    const flush = () => { const t = buf.join('\n').trim(); if (t) rich.addText(t); buf = [] }
    const isRow = (l) => /^\s*\|.*\|\s*$/.test(l)
    for (let i = 0; i < lines.length; i++) {
      const fence = lines[i].match(/^\s*```\s*([\w+#.-]*)\s*$/)
      if (fence) {
        flush()
        const code = []
        i++
        while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) code.push(lines[i++])
        rich.addCode(fence[1] || 'text', code.join('\n'))
        continue
      }
      if (isRow(lines[i])) {
        flush()
        const rows = []
        while (i < lines.length && isRow(lines[i])) {
          const cells = lines[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
          if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells)
          i++
        }
        i--
        rich.addTable('', rows)
        continue
      }
      buf.push(lines[i])
    }
    flush()
    return rich
  }

  /** Pecah kode per baris: maksimal maxLines baris / maxChars karakter per bagian */
  static splitCode(code, maxLines = 1500, maxChars = 30000) {
    const chunks = []
    let cur = [], len = 0
    for (const line of String(code).split('\n')) {
      if (cur.length && (cur.length >= maxLines || len + line.length + 1 > maxChars)) { chunks.push(cur.join('\n')); cur = []; len = 0 }
      cur.push(line)
      len += line.length + 1
    }
    chunks.push(cur.join('\n'))
    return chunks
  }

  /**
   * 20. Kirim kode panjang (ribuan baris) berurutan, bagian gagal dilaporkan.
   * opts: { language, maxLines, maxChars, delay, header: string | (parts) => string, quoted, fallback = false }
   * return { parts, failed: [nomorBagian] }
   */
  static async sendCode(conn, jid, code, opts = {}) {
    const { language = 'javascript', maxLines = 1500, maxChars = 30000, delay = 400, header = null, quoted = null, fallback = false } = opts
    const chunks = AIrich.splitCode(code, maxLines, maxChars)
    const failed = []
    for (let i = 0; i < chunks.length; i++) {
      try {
        const rich = new AIrich()
        if (quoted) rich.setQuoted(quoted)
        if (i === 0 && header) rich.addText(typeof header === 'function' ? header(chunks.length) : header)
        if (chunks.length > 1) rich.addText(`*Bagian ${i + 1}/${chunks.length}*`)
        await rich.addCode(language, chunks[i]).send(conn, jid, { fallback })
      } catch (e) {
        console.error(`AIrich bagian ${i + 1}:`, e.message)
        failed.push(i + 1)
      }
      if (i < chunks.length - 1) await sleep(delay)
    }
    return { parts: chunks.length, failed }
  }

  /** Daftar fitur dalam teks */
  static help() {
    return AIrich.features.map((f) => `${String(f.no).padStart(2)}. ${f.name} — ${f.desc}`).join('\n')
  }
}

AIrich.SUB = SUB
AIrich.HL = HL
AIrich.highlight = highlight

AIrich.features = [
  { no: 1, key: 'text', name: 'addText', desc: 'Teks markdown' },
  { no: 2, key: 'code', name: 'addCode', desc: 'Kode + highlight 15 bahasa' },
  { no: 3, key: 'table', name: 'addTable', desc: 'Tabel (baris pendek dipadatkan)' },
  { no: 4, key: 'heading', name: 'addHeading', desc: 'Judul level 1-6' },
  { no: 5, key: 'list', name: 'addList', desc: 'Daftar poin / bernomor / bersarang' },
  { no: 6, key: 'checklist', name: 'addChecklist', desc: 'Checklist ✅ / ⬜' },
  { no: 7, key: 'quote', name: 'addQuote', desc: 'Kutipan' },
  { no: 8, key: 'callout', name: 'addCallout', desc: 'Tip, info, warn, error, success, note' },
  { no: 9, key: 'info', name: 'addInfo', desc: 'Blok info monospace' },
  { no: 10, key: 'links', name: 'addLinks', desc: 'Daftar tautan' },
  { no: 11, key: 'progress', name: 'addProgress', desc: 'Progress bar' },
  { no: 12, key: 'steps', name: 'addSteps', desc: 'Langkah bernomor emoji' },
  { no: 13, key: 'diff', name: 'addDiff', desc: 'Perbandingan dua teks' },
  { no: 14, key: 'codefile', name: 'addCodeFile', desc: 'File kode + nama + nomor baris' },
  { no: 15, key: 'menu', name: 'addMenu', desc: 'Menu perintah gaya daftar (bukan tabel)' },
  { no: 16, key: 'quoted', name: 'setQuoted', desc: 'Balas pesan pengirim' },
  { no: 17, key: 'mentions', name: 'setMentions', desc: 'Mention user' },
  { no: 18, key: 'send', name: 'send', desc: 'Kirim + otomatis cadangan teks' },
  { no: 19, key: 'markdown', name: 'fromMarkdown', desc: 'Markdown -> rich (kode & tabel)' },
  { no: 20, key: 'sendcode', name: 'sendCode', desc: 'Kode ribuan baris, dipecah otomatis' }
]

module.exports = AIrich
