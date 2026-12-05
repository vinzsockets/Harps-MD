const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
let fs = require('fs');
let handler = async (m, { text, usedPrefix, command }) => {
  if (!text) throw `uhm.. teksnya mana?\n\npenggunaan:\n${usedPrefix + command} <teks>\n\ncontoh:\n${usedPrefix + command} menu`;

  if (command === 'sfp') {
    if (!m.quoted || !m.quoted.text) throw `balas pesan nya!`;
    let nama = require('path').basename(text.trim().replace(/\.js$/i, ''));
    if (!nama) throw `nama plugin tidak valid`;
    try { new (require('vm').Script)('(function (exports, require, module, __filename, __dirname) { ' + m.quoted.text + '\n});', { filename: nama + '.js' }) } catch (e) { throw `Kode punya syntax error, tidak disimpan:\n${e.message}` }
    let path = `plugins/${nama}.js`;
    await fs.writeFileSync(path, m.quoted.text);
    m.reply(`tersimpan di ${path}`);
  } else if (command === 'df') {
    let nama = require('path').basename(text.trim().replace(/\.js$/i, ''));
    let path = `plugins/${nama}.js`;
    if (!fs.existsSync(path)) throw `file plugin ${nama}.js tidak ditemukan`;
    fs.unlinkSync(path);
    m.reply(`file plugin ${nama}.js berhasil dihapus`);
  }
};

handler.help = ['sfp', 'df'].map(v => v + ' <teks>');
handler.tags = ['owner'];
handler.command = /^(sfp|df)$/i;
handler.rowner = true;

module.exports = handler;
