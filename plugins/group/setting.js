const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const groupSettings = require('../lib/groupSettings')
// Catat status tutup/buka grup di database + groups.json (id & nama ikut terisi)
function markGroupStatus(m, status) {
	try {
		const chat = global.db.data.chats[m.chat] || (global.db.data.chats[m.chat] = {})
		groupSettings.ensureGroupFields(chat, m.chat)
		chat.groupStatus = status
		groupSettings.syncGroupsJson()
	} catch (e) { console.error('[setting] gagal catat status grup:', e.message) }
}

let handler = async (m, { isAdmin, isOwner, isBotAdmin, conn, args, usedPrefix, command }) => {
	if (!(isAdmin || isOwner)) {
		global.dfail('admin', m, conn)
		throw false
	}
	if (!isBotAdmin) {
		global.dfail('botAdmin', m, conn)
		throw false
	}
let prefix = usedPrefix
let bu = `Group telah di buka oleh @${m.sender.split`@`[0]} dan sekarang semua member dapat mengirim pesan
ketik *${usedPrefix}group tutup*
Untuk menutup grup!`.trim()            
    
	let isClose = {
		'open': 'not_announcement',
		'buka': 'not_announcement',
		'on': 'not_announcement',
		'1': 'not_announcement',
		'close': 'announcement',
		'tutup': 'announcement',
		'off': 'announcement',
		'0': 'announcement',
	}[(args[0] || '')]
	if (isClose === undefined) {
var text5 = `contoh:
${usedPrefix + command} tutup
${usedPrefix + command} buka
	`
m.reply(text5)

		throw false
	} else if (isClose === 'announcement') {
	await conn.groupSettingUpdate(m.chat, isClose)
	markGroupStatus(m, 'closed')
	let teks = `Group telah di tutup oleh @${m.sender.split`@`[0]} dan sekarang hanya admin yang dapat mengirim pesan
ketik *${usedPrefix}group buka*
Untuk membuka grup!`.trim()
	await m.reply(teks)
	} else if (isClose === 'not_announcement') {
	await conn.groupSettingUpdate(m.chat, isClose)
	markGroupStatus(m, 'opened')
	await m.reply(bu)
	} else if (isClose === undefined) {

var te = `
contoh:
${usedPrefix + command} tutup
${usedPrefix + command} buka`

m.reply(te)

	}
}

handler.help = ['grup <open/close>']
handler.tags = ['group']
handler.command = /^(g(ro?up|c?)?)$/i
handler.group = true
handler.botAdmin = false

module.exports = handler
