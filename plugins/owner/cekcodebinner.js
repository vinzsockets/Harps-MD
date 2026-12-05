const manager = require('../lib/Harps-Manager_Enggine').getManager()
const engine = require('../lib/Harps-Error_Enggine').getErrorEngine()
const kode = {
    '7': '0',
    '9': '1',
    '3': '2',
    '1': '3',
    '22': '4',
    '4': '5',
    '2': '6',
    '5': '7',
    '6': '8',
    '11': '9',
    '8': '10',

    '01': 'A',
    '10': 'B',
    '21': 'C',
    '12': 'D',
    '19': 'E',
    '9': 'F',
    '02': 'G',
    '7': 'H',
    '14': 'I',
    '16': 'J',
    '51': 'K',
    '24': 'L',
    '90': 'M',
    '55': 'N',
    '11': 'O',
    '66': 'P',
    '03': 'Q',
    '04': 'R',
    '05': 'S',
    '44': 'T',
    '06': 'U',
    '07': 'V',
    '08': 'W',
    '09': 'X',
    '88': 'Y',
    'K': 'Z',

    '23': ' ',
    '32': '.',
    '39': ','
}

function decodeKode(input) {
    let hasil = ''
    let i = 0

    const codes = Object.keys(kode)
        .sort((a, b) => b.length - a.length)

    while (i < input.length) {
        let found = false

        for (const code of codes) {
            if (input.startsWith(code, i)) {
                hasil += kode[code]
                i += code.length
                found = true
                break
            }
        }

        if (!found) {
            hasil += '❓'
            i++
        }
    }

    return hasil
}

let handler = async (m, { text }) => {
    if (!text) {
        return m.reply(
            '❌ Masukkan kode.\n\n' +
            'Contoh:\n' +
            '.cekkode 45732777'
        )
    }

    const input = text.trim()

    if (!/^\d+$/.test(input)) {
        return m.reply(
            '❌ Kode hanya boleh berupa angka.'
        )
    }

    const hasil = decodeKode(input)

    return m.reply(`Hasil = ${hasil}`)
}

handler.help = ['cekkode <kode>']
handler.tags = ['owner']
handler.command = /^(cekkode|bacakode)$/i

handler.owner = true

module.exports = handler