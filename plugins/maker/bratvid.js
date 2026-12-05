const fs = require('fs');
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const run = promisify(execFile);
const ffmpegPath = require('@ffmpeg-installer/ffmpeg').path;

let createCanvas, loadImage;
try {
    ({ createCanvas, loadImage } = require('@napi-rs/canvas'));
} catch {
    ({ createCanvas, loadImage } = require('canvas'));
}

const SIZE = 512;
const PAD = 26;
const FPS = 30;
const WORD_DELAY = 0.4;
const END_PAUSE = 1.4;
const MAX_WORDS = 25;
const NARROW = 0.82;
const FONT_FAMILY = 'Arial, "Liberation Sans", "Helvetica Neue", Helvetica, sans-serif';

const EMOJI_RE = /(\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}])?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*)/u;
const emojiCache = new Map();

async function getEmojiImage(emoji) {
    if (emojiCache.has(emoji)) return emojiCache.get(emoji);
    const full = [...emoji].map(c => c.codePointAt(0).toString(16)).join('-');
    const bare = full.replace(/-fe0f/g, '');
    const urls = [
        `https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.2/img/apple/64/${full}.png`,
        `https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.2/img/apple/64/${bare}.png`,
        `https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/72x72/${bare}.png`
    ];
    let img = null;
    for (const url of urls) {
        try {
            const res = await fetch(url);
            if (!res.ok) continue;
            img = await loadImage(Buffer.from(await res.arrayBuffer()));
            break;
        } catch { /* coba url berikutnya */ }
    }
    emojiCache.set(emoji, img);
    return img;
}

async function parseToken(token) {
    const parts = [];
    for (const piece of token.split(EMOJI_RE)) {
        if (!piece) continue;
        if (EMOJI_RE.test(piece) && piece.replace(EMOJI_RE, '') === '') {
            parts.push({ type: 'emoji', value: piece, img: await getEmojiImage(piece) });
        } else {
            parts.push({ type: 'text', value: piece });
        }
    }
    return parts;
}

const tokenWidth = (ctx, parts, size) =>
    parts.reduce((w, p) => w + (p.type === 'emoji' ? size : ctx.measureText(p.value).width * NARROW), 0);

function lineWidth(ctx, tokens, size) {
    const space = ctx.measureText(' ').width * NARROW;
    return tokens.reduce((w, t) => w + tokenWidth(ctx, t, size), 0) + space * (tokens.length - 1);
}

function wrap(ctx, tokens, size, maxW) {
    const lines = [];
    let cur = [];
    for (const t of tokens) {
        if (cur.length && lineWidth(ctx, [...cur, t], size) > maxW) {
            lines.push(cur);
            cur = [t];
        } else {
            cur.push(t);
        }
    }
    if (cur.length) lines.push(cur);
    return lines;
}

function fit(ctx, tokens) {
    const maxW = SIZE - PAD * 2;
    const maxH = SIZE - PAD * 2;
    for (let size = 140; size >= 14; size -= 4) {
        ctx.font = `${size}px ${FONT_FAMILY}`;
        if (tokens.some(t => tokenWidth(ctx, t, size) > maxW)) continue;
        const lines = wrap(ctx, tokens, size, maxW);
        const lh = size * 1.2;
        if (lines.length * lh <= maxH) return { size, lines, lh };
    }
    ctx.font = `14px ${FONT_FAMILY}`;
    return { size: 14, lines: wrap(ctx, tokens, 14, maxW), lh: 17 };
}

function drawToken(ctx, parts, x, y, size) {
    for (const p of parts) {
        if (p.type === 'emoji') {
            if (p.img) ctx.drawImage(p.img, x, y + size * 0.08, size, size);
            x += size;
        } else {
            ctx.save();
            ctx.translate(x, y);
            ctx.scale(NARROW, 1);
            ctx.fillText(p.value, 0, 0);
            ctx.restore();
            x += ctx.measureText(p.value).width * NARROW;
        }
    }
    return x;
}

function drawFrame(tokens) {
    const canvas = createCanvas(SIZE, SIZE);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = '#000000';
    ctx.textBaseline = 'top';

    const { size, lines, lh } = fit(ctx, tokens);
    ctx.font = `${size}px ${FONT_FAMILY}`;
    const maxW = SIZE - PAD * 2;
    const space = ctx.measureText(' ').width * NARROW;

    lines.forEach((line, i) => {
        const y = PAD + i * lh;
        const isLast = i === lines.length - 1;
        let x = PAD;
        if (isLast || line.length === 1) {
            line.forEach((t, k) => {
                x = drawToken(ctx, t, x, y, size);
                if (k < line.length - 1) x += space;
            });
        } else {
            const total = line.reduce((a, t) => a + tokenWidth(ctx, t, size), 0);
            const gap = (maxW - total) / (line.length - 1);
            line.forEach(t => {
                x = drawToken(ctx, t, x, y, size) + gap;
            });
        }
    });

    const out = createCanvas(SIZE, SIZE);
    const octx = out.getContext('2d');
    octx.filter = 'blur(1px)';
    octx.drawImage(canvas, 0, 0);
    return out.toBuffer('image/png');
}

function parseFormat(str) {
    const re = /\*\*(.+?)\*\*|\*(.+?)\*|```([\s\S]+?)```|`(.+?)`|(?<![A-Za-z0-9])_(.+?)_(?![A-Za-z0-9])/g;
    const segs = [];
    let last = 0;
    let m;
    while ((m = re.exec(str))) {
        if (m.index > last) segs.push({ text: str.slice(last, m.index) });
        if (m[1] !== undefined) segs.push({ text: m[1], style: 'bold' });
        else if (m[2] !== undefined) segs.push({ text: m[2], style: 'bold' });
        else if (m[3] !== undefined) segs.push({ text: m[3].trim(), style: 'mono' });
        else if (m[4] !== undefined) segs.push({ text: m[4], style: 'mono' });
        else segs.push({ text: m[5], style: 'italic' });
        last = re.lastIndex;
    }
    if (last < str.length) segs.push({ text: str.slice(last) });
    return segs.filter(s => s.text);
}

const MATH = {
    bold: { upper: 0x1d5d4, lower: 0x1d5ee, digit: 0x1d7ec },
    italic: { upper: 0x1d608, lower: 0x1d622 },
    mono: { upper: 0x1d670, lower: 0x1d68a, digit: 0x1d7f6 }
};

function styleChars(text, style) {
    const t = MATH[style];
    return Array.from(text).map(ch => {
        const c = ch.codePointAt(0);
        if (c >= 65 && c <= 90) return String.fromCodePoint(t.upper + c - 65);
        if (c >= 97 && c <= 122) return String.fromCodePoint(t.lower + c - 97);
        if (t.digit && c >= 48 && c <= 57) return String.fromCodePoint(t.digit + c - 48);
        return ch;
    }).join('');
}

function styleText(str) {
    const clean = String(str === undefined || str === null ? '' : str).trim();
    return parseFormat(clean).map(s => s.style ? styleChars(s.text, s.style) : s.text).join('');
}

const u24 = n => {
    const b = Buffer.alloc(3);
    b.writeUIntLE(n, 0, 3);
    return b;
};

function chunk(tag, data) {
    const head = Buffer.alloc(8);
    head.write(tag, 0, 'ascii');
    head.writeUInt32LE(data.length, 4);
    return Buffer.concat([head, data, Buffer.alloc(data.length % 2)]);
}

function stampSticker(webp) {
    const pack = styleText(global.packname);
    const author = styleText(global.author);
    if (!pack && !author) return webp;

    const json = Buffer.from(JSON.stringify({
        'sticker-pack-id': crypto.randomBytes(16).toString('hex'),
        'sticker-pack-name': pack,
        'sticker-pack-publisher': author,
        emojis: ['']
    }), 'utf8');
    const head = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00]);
    head.writeUInt32LE(json.length, 14);
    const exif = chunk('EXIF', Buffer.concat([head, json]));

    let body = webp.subarray(12);
    if (body.toString('ascii', 0, 4) === 'VP8X') {
        const vp8x = Buffer.from(body.subarray(0, 18));
        vp8x[8] |= 0x08;
        body = Buffer.concat([vp8x, body.subarray(18)]);
    } else {
        const vp8x = chunk('VP8X', Buffer.concat([Buffer.from([0x08, 0, 0, 0]), u24(SIZE - 1), u24(SIZE - 1)]));
        body = Buffer.concat([vp8x, body]);
    }
    body = Buffer.concat([Buffer.from('WEBP', 'ascii'), body, exif]);
    const riff = Buffer.alloc(8);
    riff.write('RIFF', 0, 'ascii');
    riff.writeUInt32LE(body.length, 4);
    return Buffer.concat([riff, body]);
}

async function makeBratSticker(text) {
    const words = text.trim().split(/\s+/).slice(0, MAX_WORDS);
    const tokens = [];
    for (const w of words) tokens.push(await parseToken(w));

    const isEmojiOnly = parts => parts.every(p => p.type === 'emoji');
    const ends = [];
    for (let i = 0; i < tokens.length; i++) {
        if (i === tokens.length - 1 || !isEmojiOnly(tokens[i + 1])) ends.push(i + 1);
    }

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bratvid-'));
    const mp4 = path.join(dir, 'out.mp4');
    const webp = path.join(dir, 'out.webp');

    try {
        let n = 0;
        const perStep = Math.max(1, Math.round(WORD_DELAY * FPS));
        ends.forEach((end, k) => {
            const buf = drawFrame(tokens.slice(0, end));
            const count = perStep + (k === ends.length - 1 ? Math.round(END_PAUSE * FPS) : 0);
            for (let i = 0; i < count; i++) {
                fs.writeFileSync(path.join(dir, `f${String(n++).padStart(4, '0')}.png`), buf);
            }
        });

        await run(ffmpegPath, [
            '-y', '-framerate', String(FPS),
            '-i', path.join(dir, 'f%04d.png'),
            '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p',
            '-movflags', '+faststart', mp4
        ]);

        let result;
        for (const [fps, q] of [[30, 50], [24, 40], [15, 30]]) {
            await run(ffmpegPath, [
                '-y', '-i', mp4,
                '-vf', `fps=${fps},scale=${SIZE}:${SIZE}:flags=lanczos`,
                '-c:v', 'libwebp', '-lossless', '0', '-q:v', String(q), '-compression_level', '6',
                '-loop', '0', '-preset', 'default', '-an', '-vsync', '0',
                '-f', 'webp', webp
            ]);
            result = fs.readFileSync(webp);
            if (result.length <= 500 * 1024) break;
        }
        return stampSticker(result);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

let handler = async (m, { conn, text, usedPrefix, command }) => {
    const input = text || (m.quoted && (m.quoted.text || m.quoted.caption)) || '';
    if (!input.trim()) {
        return m.reply(`Masukkan teksnya!\n\nContoh: *${usedPrefix + command} ayo scroll fesnuk 😜*`);
    }
    if (input.length > 200) return m.reply('Teks terlalu panjang, maksimal 200 karakter.');

    await conn.sendMessage(m.chat, { react: { text: '🕕', key: m.key } });

    try {
        const sticker = await makeBratSticker(input);
        await conn.sendMessage(m.chat, { sticker }, { quoted: m });
        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });
    } catch (e) {
        console.error(e);
        await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
        m.reply((global.eror || 'Terjadi kesalahan.') + '\n\nCoba lagi beberapa saat lagi.');
    }
};

handler.help = ['bratvid <teks>'];
handler.command = ['bratvid', 'bratvideo'];
handler.tags = ['maker'];
handler.premium = false;
handler.limit = true;

module.exports = handler;
