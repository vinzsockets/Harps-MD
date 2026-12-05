const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let handler = async (m, { conn, text, command, usedPrefix }) => {
  if (!text) throw `Format salah!\n\nContoh:\n${usedPrefix + command} NamaGrup|@user1 @user2\n\natau:\n${usedPrefix + command} NamaGrup`
  
  let [namagc, partText] = text.split('|').map(s => s.trim())
  if (!namagc) throw 'Nama grup tidak boleh kosong!'

  try {
    m.reply('⏳ _Sedang membuat grup dan memproses member satu per satu..._')

    let peserta = [m.sender]
    if (partText) {
      let mentions = []
      if (typeof conn.parseMention === 'function') {
        mentions = conn.parseMention(partText)
      } else {
        mentions = partText.match(/@\d+/g) ? partText.match(/@\d+/g).map(v => v.replace('@', '') + '@s.whatsapp.net') : []
      }
      if (mentions.length > 0) {
        peserta = [...new Set([...peserta, ...mentions])]
      }
    }

    let group = await conn.groupCreate(namagc, [])
    if (!group) throw 'Gagal membuat grup dari server WhatsApp.'

    let link = 'https://chat.whatsapp.com/' + await conn.groupInviteCode(group.id)

    let berhasilMasuk = []
    let gagalMasuk = []

    for (let jid of peserta) {
      try {
        await new Promise(resolve => setTimeout(resolve, 1000))
        
        let res = await conn.groupParticipantsUpdate(group.id, [jid], 'add')
        
        if (res && res[0] && res[0].status !== '200' && res[0].status !== 200) {
          gagalMasuk.push(jid)
        } else {
          berhasilMasuk.push(jid)
        }
      } catch (e) {
        gagalMasuk.push(jid)
      }
    }

    await conn.sendMessage(group.id, {
      text: `Halo semua! Grup ini dibuat oleh @${m.sender.split('@')[0]}\n\nJika ada teman yang gagal masuk otomatis karena privasi WA ketat, silakan berikan link ini:\n${link}`,
      mentions: [m.sender],
      contextInfo: {
        isForwarded: true,
        forwardingScore: 999,
        forwardedNewsletterMessageInfo: {
          newsletterJid: global.idChannel || "120363427915199733@newsletter", 
          newsletterName: "Vinz MD", 
          serverMessageId: -1
        }
      }
    })

    let report = `✅ *Grup "${namagc}" berhasil dibuat!*\n🔗 Link: ${link}\n\n`
    report += `📊 *Laporan Member:*\n`
    report += `> ✅ Berhasil ditarik masuk: ${berhasilMasuk.length} orang\n`
    report += `> ❌ Gagal ditarik (Privasi WA ketat): ${gagalMasuk.length} orang\n\n`
    
    if (gagalMasuk.length > 0) {
      report += `_Catatan: Member yang gagal ditarik otomatis harus masuk sendiri lewat link grup di atas._`
    }

    m.reply(report, null, { mentions: peserta })

  } catch (e) {
    console.error(e)
    m.reply(`❌ Gagal membuat grup!\n\n*Detail Error:* ${e.message || e}`)
  }
}

handler.help = ['buatgrup']
handler.tags = ['owner']
handler.command = /^buatgrup$/i
handler.owner = true

module.exports = handler
