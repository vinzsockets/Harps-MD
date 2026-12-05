const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const { createWelcome } = require('../lib/welcome')
const { setGroupEntry } = require('../lib/welcomeBye')

// Urutan = nomor pilihan (1-10) = typeimg di lib/welcome.js (welcome, welcome1 ... welcome9)
const STYLES = [
  ['Neon Center', 'foto bulat di atas, cincin neon'],
  ['Pixel Ticket', 'tiket stasiun, foto pixel'],
  ['Billboard', 'judul raksasa, foto segi enam'],
  ['Polaroid', 'foto polaroid miring'],
  ['HUD Sci-Fi', 'foto dalam cincin orbit'],
  ['Frosted Glass', 'kartu kaca blur'],
  ['Cinematic', 'letterbox ala film'],
  ['Diagonal Split', 'panel miring, foto belah ketupat'],
  ['ID Card', 'kartu pengenal + lanyard'],
  ['Arch & Waves', 'foto lengkung, huruf serif'],
]
// Desain Bye BERBEDA dari Welcome (bukan salinan) — nomor sama, background sama, layout & motif lain
const BYE_STYLES = [
  ['Red Alert', 'foto kotak, bingkai kuning, teks oranye'],
  ['Papan Keberangkatan', 'papan LED stasiun, foto pixel'],
  ['Neon Sign', 'judul neon pink, foto bulat bermanik'],
  ['Kartu Pos', 'kartu pos miring + prangko + stempel'],
  ['Signal Lost', 'radar, judul efek glitch'],
  ['Lower Third', 'bar gaya berita, langit senja'],
  ['Bingkai Foto', 'pigura putih, teks serif'],
  ['Panel Senja', 'panel miring di kanan, cincin amber'],
  ['Boarding Pass', 'tiket horizontal + barcode'],
  ['Matahari Senja', 'foto bulat ala matahari, riak, burung'],
]
const listFor = (isWelcome) => isWelcome ? STYLES : BYE_STYLES
const styleList = (isWelcome) => listFor(isWelcome).map((v, i) => `${i + 1} = ${v[0]}`).join('\n')

let handler = async (m, { conn, text, command, usedPrefix }) => {
  let cmd = command.toLowerCase()
  text = (text || '').trim()
  // prefix untuk tombol/teks bantuan: yang barusan dipakai user (fallback '.')
  m.prefix = usedPrefix || m.prefix || '.'

  if (cmd === 'setwelcomeimg' || cmd === 'setbyeimg') {
    let choice = parseInt(text)
    if (!Number.isInteger(choice) || choice < 0 || choice > 10) throw `Pilihan gambar tidak valid.\nPakai angka 0-10, contoh: *${m.prefix}${cmd} 2*\n(0 = tanpa gambar, 1-10 = template cover)\n\n${styleList(cmd === 'setwelcomeimg')}`

    let isWelcome = cmd === 'setwelcomeimg'
    setGroupEntry(m.chat, isWelcome ? { Image: choice } : { ImageBye: choice }, conn.user?.jid)

    let label = choice === 0 ? '🚫 Tidak Pakai (teks polos)' : `🖼️ Gambar ${choice} — ${listFor(isWelcome)[choice - 1][0]}`

    await m.reply(`✅ Cover *${isWelcome ? 'Welcome' : 'Bye'}* diatur ke: ${label}`)

    if (choice !== 0) await sendPreview(conn, m, isWelcome, choice)
    return
  }

  if (!text) throw 'Teksnya mana?\n\n*Keterangan:*\n@user (Mention)\n@subject (Judul Grup)\n@desc (Deskripsi Grup)'

  if (cmd === 'setwelcome') {
    setGroupEntry(m.chat, { Setwelcome: true, Content: text }, conn.user?.jid)
    await m.reply('✅ Welcome berhasil diatur & diaktifkan\n@user (Mention)\n@subject (Judul Grup)\n@desc (Deskripsi Grup)')
    await sendImageChooser(conn, m, 'welcome')
  }

  if (cmd === 'setbye') {
    setGroupEntry(m.chat, { Setbye: true, ContentBye: text }, conn.user?.jid)
    await m.reply('✅ Bye berhasil diatur & diaktifkan\n@user (Mention)')
    await sendImageChooser(conn, m, 'bye')
  }
}

handler.help = ['setwelcome <teks>', 'setbye <teks>', 'setwelcomeimg <0-10>', 'setbyeimg <0-10>']
handler.tags = ['group']
handler.command = /^(setwelcome|setbye|setwelcomeimg|setbyeimg)$/i

// Mengatur welcome/bye cuma menulis database grup — TIDAK butuh bot jadi admin
// (sebelumnya handler.botAdmin = true bikin perintah ini ditolak di grup yang bot-nya bukan admin).
handler.group = true;
handler.admin = true;

module.exports = handler

/**
 * Kirim daftar pilihan cover gambar Welcome/Bye: 10 template (welcome ... welcome9,
 * sesuai TEMPLATE_BASENAMES di lib/welcome.js) + "Tidak Pakai" (typeimg 0, teks polos —
 * lihat Harps-Dispatcher.js). Karena pilihannya ada 11, dipakai tombol native flow
 * `single_select` (menu daftar) — quick_reply cuma muat beberapa tombol.
 *
 * NB: payload di bawah pakai format native flow standar Baileys (interactiveButtons +
 * buttonParamsJson). Kalau Harps-Client.js / dugong.js sudah punya helper nfButton()
 * sendiri, tinggal ganti pemanggilan conn.sendMessage di bawah dengan helper itu.
 * Kalau pengiriman gagal, otomatis jatuh ke teks biasa berisi daftar perintah manual.
 */
async function sendImageChooser(conn, m, type) {
  let isWelcome = type === 'welcome'
  let prefix = m.prefix || '.'
  let cmd = isWelcome ? 'setwelcomeimg' : 'setbyeimg'

  let rows = listFor(isWelcome).map((v, i) => ({
    header: `Gambar ${i + 1}`,
    title: `🖼️ ${i + 1} · ${v[0]}`,
    description: v[1],
    id: `${prefix}${cmd} ${i + 1}`,
  }))
  rows.push({ header: 'Polos', title: '🚫 Tidak Pakai', description: 'kirim teks saja tanpa gambar', id: `${prefix}${cmd} 0` })

  try {
    await conn.sendMessage(m.chat, {
      text: `Pilih cover gambar untuk *${isWelcome ? 'Welcome' : 'Bye'}* di grup ini 👇\n(10 gaya berbeda — desain Welcome dan Bye tidak sama)`,
      footer: 'Harps-MD',
      interactiveButtons: [{
        name: 'single_select',
        buttonParamsJson: JSON.stringify({
          title: 'Pilih Cover',
          sections: [{ title: 'Template Cover', rows }],
        }),
      }],
    }, { quoted: m })
  } catch (e) {
    console.error('[WelcomeAndBye ImageChooser Error]', e)
    await m.reply(
      `Ketik manual untuk atur cover:\n` +
      listFor(isWelcome).map((v, i) => `${prefix}${cmd} ${i + 1}  (${v[0]})`).join('\n') +
      `\n${prefix}${cmd} 0  (tidak pakai)`
    )
  }
}

/**
 * Render + kirim preview cover yang baru dipilih, manggil createWelcome()
 * dari lib/welcome.js LANGSUNG dari plugin ini (bukan cuma nunggu dipanggil
 * dari Harps-Dispatcher.js pas ada member join/keluar beneran). Dipakai
 * foto profil & nama pengirim sendiri sebagai contoh.
 */
async function sendPreview(conn, m, isWelcome, choice) {
  try {
    let groupName = 'Preview Grup'
    let memCount = 1
    try {
      let meta = await conn.groupMetadata(m.chat)
      groupName = meta?.subject || groupName
      memCount = meta?.participants?.length || memCount
    } catch (e) {
    }

    let ppUrl
    try {
      ppUrl = await conn.profilePictureUrl(m.sender, 'image')
    } catch {
      ppUrl = 'https://telegra.ph/file/24fa902ead26340f3df2c.png'
    }

    let memberName = m.pushName || m.sender.split('@')[0]

    let buffer = await createWelcome(isWelcome, ppUrl, memberName, groupName, memCount, choice)
    if (!buffer) {
      await m.reply('⚠️ Gagal render preview — kemungkinan file template belum ada di folder `image/` server. Cek log server (ada warning dari lib/welcome.js kalau memang itu sebabnya).')
      return
    }

    await conn.sendMessage(m.chat, {
      image: buffer,
      caption: `👁️ Preview cover *${isWelcome ? 'Welcome' : 'Bye'}* — Gambar ${choice}`,
    }, { quoted: m })
  } catch (e) {
    console.error('[WelcomeAndBye Preview Error]', e)
    await m.reply('⚠️ Gagal kirim preview gambar, cek log server.')
  }
}
