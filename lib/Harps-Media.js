'use strict'
/*
 * lib/Harps-Media.js (CommonJS)
 * Helper ambil & download media dari pesan Harps-MD (hasil smsg: m.msg / m.mtype / m.quoted).
 *
 *   const { getMediaSource, downloadMediaBuffer, getMimeType, react } = require('../lib/Harps-Media')
 */

const TYPE_MAP = {
  imageMessage: 'image',
  videoMessage: 'video',
  audioMessage: 'audio',
  stickerMessage: 'sticker',
  documentMessage: 'document',
}

const WRAPPERS = [
  'ephemeralMessage',
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'documentWithCaptionMessage',
]

function getBaileys() {
  return global.baileysObj || require('@vinzsocket/baileys')
}

/** Buka pembungkus (ephemeral / viewOnce / documentWithCaption) sampai ketemu isi aslinya. */
function unwrapMessage(message) {
  let current = message || null
  let guard = 0
  while (current && guard++ < 8) {
    const key = WRAPPERS.find((k) => current[k]?.message)
    if (!key) break
    current = current[key].message
  }
  return current
}

/** Cari media di sebuah objek message mentah ({ videoMessage: {...} } dst). */
function locateInRaw(message) {
  const unwrapped = unwrapMessage(message)
  if (!unwrapped) return null
  for (const key of Object.keys(TYPE_MAP)) {
    if (unwrapped[key]) return { mtype: key, type: TYPE_MAP[key], message: unwrapped[key] }
  }
  return null
}

/** Dokumen yang isinya video/gambar dianggap video/gambar juga. */
function effectiveType(found) {
  if (found.type !== 'document') return found.type
  const mime = String(found.message?.mimetype || '')
  if (/^video\//i.test(mime)) return 'video'
  if (/^image\//i.test(mime)) return 'image'
  return 'document'
}

function fromSerialized(obj, mtype) {
  // obj = m.msg atau m.quoted (sudah di-serialize Harps), mtype = 'videoMessage' dst
  if (!obj || !mtype) return null
  if (TYPE_MAP[mtype]) return { mtype, type: TYPE_MAP[mtype], message: obj }
  // pembungkus viewOnce dkk: obj.message berisi isi aslinya
  if (WRAPPERS.includes(mtype) && obj.message) return locateInRaw(obj.message)
  return null
}

function getMediaSource(m, allowedTypes = []) {
  const allowed = new Set(allowedTypes)
  const accept = (found) => {
    if (!found) return null
    const type = effectiveType(found)
    if (allowed.size && !allowed.has(type)) return null
    return { ...found, type }
  }

  // 1) media ada di pesan itu sendiri (video + caption .storyvideo)
  const direct = accept(
    fromSerialized(m?.msg, m?.mtype) || locateInRaw(m?.message)
  )
  if (direct) {
    return {
      ...direct,
      quoted: false,
      key: m.key || null,
      download: typeof m.download === 'function' ? () => m.download() : null,
    }
  }

  // 2) media ada di pesan yang di-reply
  const q = m?.quoted
  if (q) {
    const quoted = accept(fromSerialized(q, q.mtype) || locateInRaw(q.fakeObj?.message))
    if (quoted) {
      return {
        ...quoted,
        quoted: true,
        key: q.fakeObj?.key || null,
        download: typeof q.download === 'function' ? () => q.download() : null,
      }
    }
  }
  return null
}

async function downloadMediaBuffer(source) {
  if (!source?.message || !source.type) throw new Error('Media source tidak tersedia')

  let buffer = null
  if (typeof source.download === 'function') {
    try {
      const got = await source.download()
      if (Buffer.isBuffer(got) && got.length) buffer = got
    } catch {
      buffer = null
    }
  }

  if (!buffer) {
    const { downloadContentFromMessage } = getBaileys()
    const kind = source.type === 'document' ? 'document' : source.mtype ? source.mtype.replace(/Message$/i, '') : source.type
    const stream = await downloadContentFromMessage(source.message, kind)
    const chunks = []
    for await (const chunk of stream) chunks.push(chunk)
    buffer = Buffer.concat(chunks)
  }

  if (!buffer?.length) throw new Error('Media kosong')
  return buffer
}

function getMimeType(source, fallback = 'application/octet-stream') {
  return source?.message?.mimetype || fallback
}

function getFileName(source, fallback = 'media') {
  return source?.message?.fileName || fallback
}

function getExtensionFromMime(mime = '') {
  const type = String(mime).toLowerCase().split(';')[0].trim()
  const map = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'audio/mpeg': 'mp3',
    'audio/ogg': 'ogg',
    'audio/opus': 'opus',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'application/pdf': 'pdf',
  }
  return map[type] || type.split('/')[1] || 'bin'
}

function normalizeImageMime(mime = '') {
  const type = String(mime).toLowerCase().split(';')[0].trim()
  if (type === 'image/png') return 'image/png'
  if (type === 'image/webp') return 'image/webp'
  if (type === 'image/gif') return 'image/gif'
  return 'image/jpeg'
}

async function react(conn, m, emoji) {
  if (!conn?.sendMessage || !m?.key) return
  try {
    await conn.sendMessage(m.chat, { react: { text: emoji, key: m.key } })
  } catch {}
}

module.exports = {
  unwrapMessage,
  getMediaSource,
  downloadMediaBuffer,
  getMimeType,
  getFileName,
  getExtensionFromMime,
  normalizeImageMime,
  react,
}
