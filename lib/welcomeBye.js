// Helper baca/tulis setting Welcome & Bye per-grup. Dipakai oleh plugins/WelcomeAndBye.js
// (setter), plugins/_enable.js (setter) dan Harps-Dispatcher.js (pembaca saat member join/keluar).
//
// Semua config Welcome & Bye disimpan di SATU file: database/group/config.json
// (lihat lib/jadibot/groupConfig.js untuk format lengkapnya). Isinya dipisah per pemilik:
//   - "global"        -> bot utama / owner (global.conn) -- BUKAN di config.js
//   - "bots.<nomor>"  -> tiap nomor jadibot punya daftar sendiri
// Jadi user lain yang menambah config Welcome/Bye hanya mengisi blok nomornya sendiri dan TIDAK
// mempengaruhi global maupun bot lain, walaupun Id Grup-nya sama.
const perBotStore = require('./jadibot/perBotConfig')
const groupStore = require('./jadibot/groupConfig')


const defaultEntry = (groupId) => ({
  Setwelcome: false,
  Setbye: false,
  'Id-Group': groupId,
  Content: 'Hai, @user!\nSelamat datang di grup @subject\n\n@desc',
  Image: 1,
  ContentBye: 'Selamat tinggal @user!',
  ImageBye: 1,
})

const validImage = (v, fallback) => (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 10 && v !== '' && v !== null ? Number(v) : fallback)

function scopeFor(botNumber) {
  return perBotStore.isMainBotNumber(botNumber) ? 'global' : perBotStore.normalize(botNumber)
}

function listFor(botNumber) {
  return groupStore.listEntries(scopeFor(botNumber))
}

// Ambil setting grup (read-only, tidak nulis apa-apa). Selalu balikin object lengkap (default kalau
// grup belum pernah diatur). botNumber: nomor jadibot yang lagi nerima event ini (this.user.jid di
// Harps-Dispatcher.js) -- kosongkan untuk pakai daftar global.
function getGroupEntry(groupId, botNumber) {
  const entry = listFor(botNumber).find(g => g['Id-Group'] === groupId)
  const merged = { ...defaultEntry(groupId), ...entry }
  // field yang kosong / salah ketik (hasil edit manual) dikembalikan ke default supaya event member tidak error
  if (typeof merged.Content !== 'string' || !merged.Content.trim()) merged.Content = defaultEntry(groupId).Content
  if (typeof merged.ContentBye !== 'string' || !merged.ContentBye.trim()) merged.ContentBye = defaultEntry(groupId).ContentBye
  merged.Image = validImage(merged.Image, 1)
  merged.ImageBye = validImage(merged.ImageBye, 1)
  merged.Setwelcome = merged.Setwelcome === true
  merged.Setbye = merged.Setbye === true
  return merged
}

// Update sebagian field punya satu grup lalu simpan. Bikin entry baru kalau grup ini belum ada
// di WelcomeAndBye (punya botNumber itu, atau global).
function setGroupEntry(groupId, updates, botNumber) {
  const scope = scopeFor(botNumber)
  const list = groupStore.listEntries(scope).slice()
  let entry = list.find(g => g['Id-Group'] === groupId)
  if (!entry) { entry = defaultEntry(groupId); list.push(entry) }
  Object.assign(entry, updates)
  groupStore.setEntries(scope, list)
  return entry
}

module.exports = { getGroupEntry, setGroupEntry, GROUP_CONFIG_PATH: groupStore.GROUP_CONFIG_PATH }
