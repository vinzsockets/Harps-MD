'use strict'
/*
 * plugins/tools/storyvideo.js (CommonJS)
 * Video quote typography, atau pasang quote ke video yang dikirim / di-reply.
 * Mesin render: lib/Harps-Engine.js, helper media: lib/Harps-Media.js
 */
const { downloadMediaBuffer, getMediaSource, getMimeType, react } = require('../../lib/Harps-Media')
const {
  getStoryVideoUsage,
  renderStoryVideo,
  parseArgs,
  makeStoryJobKey,
  makeStoryMessageKey,
  startStoryVideoJob,
  endStoryVideoJob,
  claimStoryMessage,
} = require('../../lib/Harps-Engine')

let handler = async (m, { conn, text, usedPrefix, command, isOwner }) => {
  const input = String(text || '').trim()
  if (!input) return m.reply(getStoryVideoUsage(usedPrefix))

  const parsed = parseArgs(input)
  if (!parsed.text) return m.reply(getStoryVideoUsage(usedPrefix))

  // cegah pesan yang sama diproses dua kali, dan satu render per pengguna
  if (!claimStoryMessage(makeStoryMessageKey(m))) return
  const jobKey = makeStoryJobKey(m)
  if (!startStoryVideoJob(jobKey)) {
    return m.reply('🎬 *STORYVIDEO*\n\n⏳ *Masih diproses*\n• Tunggu render sebelumnya selesai.')
  }

  try {
    const source = getMediaSource(m, ['video'])
    react(conn, m, '🎬').catch(() => {})
    await m.reply(source
      ? '🎬 *STORYVIDEO*\n\n✨ *Sedang diproses*\n• Video + typography\n• Motion + frame\n\n⏳ Tunggu sampai selesai.'
      : '🎬 *STORYVIDEO*\n\n✨ *Sedang dirender*\n• Typography + frame\n• Motion aesthetic\n\n⏳ Tunggu sampai selesai.')

    let sourceBuffer = null
    let sourceMime = 'video/mp4'
    if (source) {
      sourceMime = getMimeType(source, 'video/mp4')
      sourceBuffer = await downloadMediaBuffer(source)
      if (!sourceBuffer?.length) {
        throw Object.assign(new Error('Video sumber kosong.'), {
          code: 'MEDIA',
          publicMessage: '⚠️ Video sumber tidak bisa dibaca. Coba kirim video lain.',
        })
      }
    }

    const result = await renderStoryVideo(parsed.text, parsed.options, sourceBuffer, sourceMime)
    const caption = `🎬 *STORYVIDEO*\n✨ ${result.styleName} · ${(result.durationMs / 1000).toFixed(1)}s`

    await conn.sendMessage(m.chat, {
      video: result.buffer,
      mimetype: 'video/mp4',
      fileName: `Harps-StoryVideo-${Date.now()}.mp4`,
      caption,
    }, { quoted: m })

    react(conn, m, '✅').catch(() => {})
  } catch (error) {
    react(conn, m, '❌').catch(() => {})
    console.error('[storyvideo]', error)
    await m.reply(error?.publicMessage || '⚠️ *STORYVIDEO*\n\n• Render belum berhasil.\n• Coba ulangi sekali lagi.')
  } finally {
    endStoryVideoJob(jobKey)
  }
}

handler.command = ['storyvideo', 'storyvid', 'storyquote', 'quotevideo']
handler.help = ['storyvideo', 'storyvid', 'storyquote', 'quotevideo']
handler.tags = ['tools']
handler.limit = true
handler.premium = false

module.exports = handler
