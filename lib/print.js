let WAMessageStubType = null

let urlRegex = require('url-regex-safe')({ strict: false })
let PhoneNumber = require('awesome-phonenumber')
let terminalImage = global.opts && global.opts['img'] ? require('terminal-image') : null
let chalk = require('chalk')
let fs = require('fs')

// ==========================================
// FUNGSI UNTUK MEMBUAT TEKS GRADASI WARNA
// ==========================================
const gradient = (text, startColor, endColor) => {
    if (!text) return '';
    let result = '';
    const chars = [...text]; 
    const steps = chars.length;
    for (let i = 0; i < steps; i++) {
        const r = Math.round(startColor[0] + ((endColor[0] - startColor[0]) * i) / (steps - 1 || 1));
        const g = Math.round(startColor[1] + ((endColor[1] - startColor[1]) * i) / (steps - 1 || 1));
        const b = Math.round(startColor[2] + ((endColor[2] - startColor[2]) * i) / (steps - 1 || 1));
        result += chalk.rgb(Math.min(255, Math.max(0, r)), Math.min(255, Math.max(0, g)), Math.min(255, Math.max(0, b)))(chars[i]);
    }
    return result;
};

module.exports = async function (m, conn = { user: {} }) {
  try {
    if (!m) return; // Mencegah crash jika m kosong
    
    if (!WAMessageStubType) {
      try {
        const { loadBaileys } = await import('../HARPSMD.mjs');
        const baileys = await loadBaileys();
        WAMessageStubType = baileys.WAMessageStubType || baileys.default?.WAMessageStubType || baileys.proto?.MessageStubType || {}
      } catch (e) {
        WAMessageStubType = {};
      }
    }

    let senderJid = m.sender || m.key?.participant || m.key?.remoteJid || '';
    let chatJid = m.chat || m.key?.remoteJid || '';

    // Fix Error: Nama Kontak (Safety check)
    let _name = '';
    try { _name = senderJid ? await conn.getName(senderJid) : ''; } catch {}
    
    let senderNum = 'System/Unknown';
    if (senderJid) {
        try {
            let parsedNum = PhoneNumber('+' + senderJid.replace('@s.whatsapp.net', '')).getNumber('international');
            senderNum = parsedNum || senderJid.split('@')[0];
        } catch {
            senderNum = senderJid.split('@')[0];
        }
    }
    let sender = senderNum + (_name ? ' ~ ' + _name : '');
    
    let chat = '';
    try { chat = chatJid ? await conn.getName(chatJid) : ''; } catch {}

    let img = false;
    
    // ==================================================
    // FIX MEDIA ERROR (Menangani gambar/stiker gagal load)
    // ==================================================
    try {
      if (global.opts && global.opts['img'] && terminalImage && typeof m.download === 'function') {
        if (/sticker|image/gi.test(m.mtype)) {
          let mediaBuffer = await m.download();
          if (mediaBuffer) {
              img = await terminalImage.buffer(mediaBuffer);
          }
        }
      }
    } catch (e) {
      // Jika media corrupt, ditarik, atau tipe salah, jangan sampai error/crash!
      img = chalk.redBright(`[Media Gagal Dirender: ${e.message || 'Media tidak tersedia/rusak'}]`);
    }

    // Fix Error: Kalkulasi Filesize yang sering undefined
    let filesize = 0;
    try {
        if (m.msg) {
            if (m.msg.vcard) filesize = m.msg.vcard.length;
            else if (m.msg.fileLength) filesize = Number(m.msg.fileLength.low || m.msg.fileLength) || 0;
            else if (m.msg.axolotlSenderKeyDistributionMessage) filesize = m.msg.axolotlSenderKeyDistributionMessage.length;
            else if (m.text) filesize = m.text.length;
        } else if (m.text) {
            filesize = m.text.length;
        }
    } catch (e) {
        filesize = 0;
    }

    let user = global.DATABASE?.data?.users ? global.DATABASE.data.users[m.sender || ''] : null;
    let me = 'Bot';
    try {
        let meNum = PhoneNumber('+' + (conn.user?.jid || '').replace('@s.whatsapp.net', '')).getNumber('international');
        me = meNum || (conn.user?.jid || '').split('@')[0] || 'Bot';
    } catch {
        me = (conn.user?.jid || '').split('@')[0] || 'Bot';
    }
    
    // ---------------------------------------------------------
    // Logika Total Grup yang Aman dari Crash DB Kosong
    // ---------------------------------------------------------
    let totalGroups = 0;
    try {
        let chatsData = Object.keys(conn.chats || (global.db && global.db.data ? global.db.data.chats : {}) || {});
        totalGroups = chatsData.filter(jid => jid?.endsWith('@g.us')).length;
    } catch {}
    
    let ts = m.messageTimestamp;
    if (ts && typeof ts === 'object' && ts.low) ts = ts.low; // Fix timestamp jika berbentuk Long object
    ts = ts || Math.floor(Date.now() / 1000);
    let timeStr = new Date(1000 * ts).toTimeString().split(' ')[0];
    
    let sizeStr = filesize === 0 ? '0 B' : (filesize / 1000 ** Math.floor(Math.log(filesize) / Math.log(1000))).toFixed(1) + ' ' + (['', ...'KMGTP'][Math.floor(Math.log(filesize) / Math.log(1000))] || '') + 'B'
    let mtype = m.mtype || m.type || 'Unknown';
    let msgType = mtype.replace(/message$/i, '').replace('audio', m.msg?.ptt ? 'PTT' : 'audio').replace(/^./, v => v.toUpperCase());
    let stubType = m.messageStubType ? (WAMessageStubType[m.messageStubType] || 'System') : 'Pesan Biasa'

    // ---------------------------------------------------------
    // UI Terminal dengan Gradient & Pembeda Command/Biasa
    // ---------------------------------------------------------
    let isCmd = m.isCommand;
    
    // Setup Warna (RGB)
    let cStart = isCmd ? [255, 0, 85] : [0, 255, 255]; // Merah muda/Pink (Command), Cyan (Pesan Biasa)
    let cEnd = isCmd ? [255, 170, 0] : [0, 85, 255];   // Oranye (Command), Biru (Pesan Biasa)

    // Setup Teks & Label Box
    let typeText = isCmd ? ' 🚀 COMMAND ' : ' 📬 PESAN BIASA ';
    let typeLabel = isCmd ? chalk.bgHex('#FF0055').white.bold(typeText) : chalk.bgHex('#0088FF').white.bold(typeText);

    // Kalkulasi padding agar garis kotak ujung kanan SELALU presisi dan rata (Total Lebar Box: 50 char)
    let leftBox = '╭━━━';
    let totalWidth = 50;
    let typeVisualLength = [...typeText].length; 
    let rightLineWidth = Math.max(1, totalWidth - (leftBox.length + 2 + typeVisualLength) - 1); 
    
    // Membuat Garis Kotak dengan Gradient
    let leftLine = gradient(leftBox, cStart, cEnd);
    let rightLine = gradient('━'.repeat(rightLineWidth) + '╮', cStart, cEnd);
    let vLine = gradient('│', cStart, cEnd);
    let midLine = gradient('├' + '━'.repeat(totalWidth - 2) + '┤', cStart, cEnd);
    let botLine = gradient('╰' + '━'.repeat(totalWidth - 2) + '╯', cStart, cEnd);

    // ==================================================
    // RENDER TAMPILAN
    // ==================================================
    console.log(`\n${leftLine} ${typeLabel} ${rightLine}`)
    console.log(`${vLine} 🤖 ${chalk.bold.white('Bot      :')} ${chalk.greenBright(me + ' ~ ' + (conn.user?.name || ''))}`)
    console.log(`${vLine} 🌐 ${chalk.bold.white('Grup Bot :')} ${chalk.bgYellowBright.black(` ${totalGroups} Grup Aktif `)}`)
    console.log(`${midLine}`)
    console.log(`${vLine} ⏰ ${chalk.bold.white('Waktu    :')} ${chalk.yellowBright(timeStr)}`)
    console.log(`${vLine} 📤 ${chalk.bold.white('Dari     :')} ${chalk.magentaBright(sender)}`)
    console.log(`${vLine} 📥 ${chalk.bold.white('Ke/Grup  :')} ${chalk.blueBright((m.chat || 'System') + (chat ? ' ~ ' + chat : ''))}`)
    console.log(`${midLine}`)
    console.log(`${vLine} 📑 ${chalk.bold.white('Tipe     :')} ${chalk.cyanBright(stubType)} | ${chalk.greenBright(msgType)}`)
    console.log(`${vLine} 📊 ${chalk.bold.white('Ukuran   :')} ${chalk.redBright(sizeStr)}`)
    console.log(`${vLine} 🌟 ${chalk.bold.white('Status   :')} EXP: ${chalk.yellowBright(m.exp ?? '?')} ${user ? chalk.white('| Lvl: ') + chalk.greenBright(user.exp || 0) + chalk.white(' | Limit: ') + chalk.redBright(user.limit || 0) : ''}`)
    console.log(`${botLine}`)

    if (img) console.log(typeof img === 'string' ? img : img.trimEnd())

    if (typeof m.text === 'string' && m.text) {
      let log = m.text.replace(/\u200e+/g, '')
      let mdRegex = /(?<=(?:^|[\s\n])\S?)(?:([*_~])(.+?)\1|```((?:.||[\n\r])+?)```)(?=\S?(?:[\s\n]|$))/g
      let mdFormat = (depth = 4) => (_, type, text, monospace) => {
        let types = { _: 'italic', '*': 'bold', '~': 'strikethrough' }
        text = text || monospace
        return !types[type] || depth < 1 ? text : chalk[types[type]](text.replace(mdRegex, mdFormat(depth - 1)))
      }
      
      try {
          if (log.length < 4096)
            log = log.replace(urlRegex, (url, i, text) => {
              let end = url.length + i
              return i === 0 || end === text.length || (/^\s$/.test(text[end]) && /^\s$/.test(text[i - 1])) ? chalk.blueBright.underline(url) : url
            })
          log = log.replace(mdRegex, mdFormat(4))
      } catch (e) {
          // Abaikan jika ada string yg bikin RegExp nyangkut
      }
      
      // Fix Error: Tagging / Mention mengeluarkan "[object Promise]"
      if (m.mentionedJid && Array.isArray(m.mentionedJid)) {
        for (let usr of m.mentionedJid) {
            let usrName = '';
            try { usrName = await conn.getName(usr); } catch {}
            let fallbackName = usrName || usr.split('@')[0];
            log = log.replace('@' + usr.split('@')[0], chalk.bgBlueBright.white('@' + fallbackName));
        }
      }
      
      let msgHeader = isCmd ? gradient('💬 ISI COMMAND:', cStart, cEnd) : gradient('💬 ISI PESAN:', cStart, cEnd);
      let msgContent = m.error != null ? chalk.red(log) : isCmd ? chalk.yellowBright(log) : chalk.whiteBright(log);
      
      console.log(`${chalk.bold(msgHeader)}\n${msgContent}`)
    }

    // Fix Error: StubParameters mengeluarkan "[object Promise]"
    if (m.messageStubParameters && Array.isArray(m.messageStubParameters)) {
        let stubParams = await Promise.all(m.messageStubParameters.map(async jid => {
            jid = conn.decodeJid ? conn.decodeJid(jid) : jid;
            let name = '';
            try { name = await conn.getName(jid); } catch {}
            let phoneNum = jid;
            try { phoneNum = PhoneNumber('+' + jid.replace('@s.whatsapp.net', '')).getNumber('international') || jid; } catch {}
            return chalk.gray(phoneNum + (name ? ' ~ ' + name : ''));
        }));
        console.log(stubParams.join(', '));
    }

    // Fix Error: Error membaca tipe dokumen
    if (/document/i.test(mtype)) console.log(`📄 ${chalk.magentaBright(m.msg?.filename || m.msg?.displayName || 'Document')}`)
    else if (/ContactsArray/i.test(mtype)) console.log(`👨‍👩‍👧‍👦 `)
    else if (/contact/i.test(mtype)) console.log(`👨 ${chalk.greenBright(m.msg?.displayName || m.msg?.vcard?.match(/FN:(.+)/)?.[1] || 'Contact')}`)
    else if (/audio/i.test(mtype)) {
      let s = m.msg?.seconds || 0
      console.log(`${m.msg?.ptt ? '🎤 (PTT ' : '🎵 ('}AUDIO) ${chalk.cyanBright(Math.floor(s / 60).toString().padStart(2, 0) + ':' + (s % 60).toString().padStart(2, 0))}`)
    }

    console.log() 
  } catch (err) {
    // Sebagai pertahanan terakhir jika ada error misterius lain
    console.log(chalk.redBright('Terjadi error minor di print.js namun berhasil diamankan:'), err.message);
  }
}

let file = require.resolve(__filename)
fs.watchFile(file, () => {
  fs.unwatchFile(file)
  console.log(chalk.redBright("Update 'lib/print.js'"))
  delete require.cache[file]
  require(file)
})