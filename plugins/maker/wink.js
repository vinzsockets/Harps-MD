/**
 * plugins/wink.js  —  Wink Enhancer (Video & Foto -> Ultra HD)
 * ============================================================================
 * CommonJS · 1 file · plug & play
 *
 *  - Tidak import file lain (Swink.js, ourin-error.js, dll sudah digabung / dibuang).
 *  - Pakai paket npm yang sama kayak aslinya:
 *      axios, form-data, tough-cookie, axios-cookiejar-support
 *      (npm i axios form-data tough-cookie axios-cookiejar-support)
 *  - Langsung kebaca otomatis oleh menu.js (handler.help + handler.tags).
 *
 * Cara pakai : kirim / reply VIDEO atau FOTO lalu ketik  .wink
 * Alias      : .winkenhance  .winkhd  .wenhance
 * ============================================================================
 */

const crypto = require('crypto')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn } = require('child_process')

// ------------------------------------------------------------------ config --

const BASE_URL = 'https://wink.ai'
const STRATEGY_URL = 'https://strategy.app.meitudata.com'

const CLIENT_ID = '1189857605'
const VERSION = '5.1.2'
const COUNTRY_CODE = 'ID'
const CLIENT_LANGUAGE = 'en_US'
const CLIENT_TIMEZONE = 'Asia/Jakarta'

const TASK_TYPE = '11'
const CONTENT_TYPE = '2'

const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Mobile Safari/537.36'
const SEC_CH_UA = '"Google Chrome";v="147", "Not.A/Brand";v="8", "Chromium";v="147"'

// Cookie sesi wink.ai (login) bawaan, dipasang langsung di file ini (tanpa env/config luar).
// Isinya kredensial akun: JANGAN dishare / di-upload ke repo publik.
// _sm di cookie ini otomatis dipakai juga sebagai parameter "gnum".
const DEFAULT_COOKIE = 'auth_token=_v2NGQ3MGJlMWUjMTgwMDY1ODAzNCMwIzY4IzY4ODMzNjk3NGZiMTQwNDk3ZmFlYWI4MzcxMDM2ZWNhZjUjQUxJX1lVTiNCSl9IVyM2YWRkMzU3Mg%3D%3D;_gcl_au=1.1.1712453820.1792879388;g_state={"i_l":1,"i_ll":1792882036780,"i_e":{"enable_itp_optimization":24},"i_et":1792882036780,"i_b":"oB2qwY+ZFXf8/iieR5AY1KBL6rMvVIJVeGd2bdrSCnQ"};_fbp=fb.1.1792879395056.504953116358992470;_ga=GA1.1.681069861.1792879388;_ga_K31K00344Z=GS2.1.s1792882023$o2$g0$t1792882035$j48$l0$h0;_sm=1a16ff06779a5e-07e3dcc06d1ead8-512d6421-317520-1a16ff0677a1ded;meitustat={%22wgid%22:%221a16ff06779a5e-07e3dcc06d1ead8-512d6421-317520-1a16ff0677a1ded%22}'

const MAX_SIZE = 50 * 1024 * 1024 // 50MB (video)
const MAX_IMAGE_SIZE = 20 * 1024 * 1024 // 20MB (foto)

// Antrean: maksimal 2 proses jalan bersamaan, sisanya antre & dikabari pas giliran.
const MAX_PARALLEL = 2 // proses Wink yang boleh jalan barengan
const MAX_QUEUE = 10 // total antrean menunggu (semua user)
const MAX_PER_USER = 3 // maks. proses (jalan + antre) per user, owner bebas

// ------------------------------------------------------------------- utils --

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const short = v => (typeof v === 'string' ? v : JSON.stringify(v) || '').slice(0, 300)

function makeTrace() {
    return `${crypto.randomBytes(16).toString('hex')}-${crypto.randomBytes(8).toString('hex')}-1`
}

function traceHeaders() {
    const trace = makeTrace()
    return {
        'sentry-trace': trace,
        baggage: [
            'sentry-environment=release',
            'sentry-release=5.1.2%20(b60d25c477f43c6dfac4107810f26d442320f4f1)',
            'sentry-public_key=e1bf914f3448d9bc8a10c7e499d17d54',
            `sentry-trace_id=${trace.split('-')[0]}`,
            'sentry-sampled=true',
            'sentry-sample_rate=0.75'
        ].join(',')
    }
}

// -------------------------------------------------------------------- deps --
// Muat paket npm secara lazy. tough-cookie & axios-cookiejar-support versi baru
// berformat ESM: kalau require() ditolak (Node lama), otomatis pakai import().

let _deps = null

async function loadDeps() {
    if (_deps) return _deps
    const load = async name => {
        try {
            return require(name)
        } catch (e) {
            if (e && (e.code === 'ERR_REQUIRE_ESM' || e.code === 'ERR_REQUIRE_ASYNC_MODULE')) return await import(name)
            if (e && e.code === 'MODULE_NOT_FOUND') {
                throw new Error(`Paket "${name}" belum terinstall. Jalankan: npm i axios form-data tough-cookie axios-cookiejar-support`)
            }
            throw e
        }
    }
    const axiosMod = await load('axios')
    const formMod = await load('form-data')
    const { CookieJar } = await load('tough-cookie')
    const { wrapper } = await load('axios-cookiejar-support')
    _deps = {
        axios: axiosMod.default || axiosMod,
        FormData: formMod.default || formMod,
        CookieJar,
        wrapper
    }
    return _deps
}

// ----------------------------------------------------------------- session --
// axios + cookie jar (sama seperti Swink.js asli), dibuat per proses supaya
// 2 proses yang jalan barengan tidak saling campur cookie/gnum.

async function createSession() {
    const { axios, CookieJar, wrapper } = await loadDeps()

    // Cookie bawaan (DEFAULT_COOKIE di atas).
    const parse = str => String(str || '')
        .split(';')
        .map(part => part.trim())
        .filter(part => part.indexOf('=') > 0)
        .map(part => [part.slice(0, part.indexOf('=')).trim(), part.slice(part.indexOf('=') + 1).trim()])
    const cookieMap = new Map(parse(DEFAULT_COOKIE))

    // gnum harus sama dengan cookie _sm (kalau tidak ada, bikin baru)
    const gnum = cookieMap.get('_sm') || crypto.randomUUID()
    if (!cookieMap.has('_sm')) cookieMap.set('_sm', gnum)
    if (!cookieMap.has('meitustat')) cookieMap.set('meitustat', encodeURIComponent(JSON.stringify({ wgid: gnum })))
    const pairs = [...cookieMap]

    const jar = new CookieJar()
    for (const [k, v] of pairs) {
        try { await jar.setCookie(`${k}=${v}; Path=/; Domain=wink.ai`, BASE_URL, { loose: true }) } catch { /* cookie rusak, lewati */ }
    }

    // Token login dikirim juga sebagai header Access-Token (API Meitu umumnya baca dari header ini).
    const authToken = cookieMap.has('auth_token') ? decodeURIComponent(cookieMap.get('auth_token')) : ''
    const extraHeaders = authToken ? { 'Access-Token': authToken } : {}

    const info =
        `nama cookie: ${[...cookieMap.keys()].join(',')} | ` +
        `auth_token: ${authToken ? 'ada' : 'TIDAK ADA'} | ` +
        `header Access-Token: ${authToken ? 'dikirim' : 'tidak'}`

    const client = wrapper(axios.create({
        baseURL: BASE_URL,
        jar,
        withCredentials: true,
        validateStatus: () => true,
        timeout: 60000,
        headers: {
            accept: '*/*',
            origin: BASE_URL,
            referer: `${BASE_URL}/video-enhancer/upload`,
            'user-agent': UA,
            'sec-ch-ua': SEC_CH_UA,
            'sec-ch-ua-mobile': '?1',
            'sec-ch-ua-platform': '"Android"',
            ab_info: JSON.stringify({ ab_codes: [], version: '1.4.4' }),
            ...extraHeaders
        }
    }))

    const baseParams = (extra = {}) => new URLSearchParams({
        client_id: CLIENT_ID,
        version: VERSION,
        country_code: COUNTRY_CODE,
        gnum,
        client_language: CLIENT_LANGUAGE,
        client_channel_id: '',
        client_timezone: CLIENT_TIMEZONE,
        ...extra
    })

    async function call(method, pathname, { query, form, headers } = {}) {
        const res = await client.request({
            method,
            url: pathname + (query ? `?${query.toString()}` : ''),
            data: form ? form.toString() : undefined,
            headers: {
                ...traceHeaders(),
                ...(form ? { 'content-type': 'application/x-www-form-urlencoded;charset=UTF-8' } : {}),
                ...headers
            }
        })
        return { status: res.status, data: res.data }
    }

    return { gnum, baseParams, call, info }
}

// -------------------------------------------------------------- wink steps --

async function getMaatSign(s, suffix = '.mp4') {
    const res = await s.call('GET', '/api/file/get_maat_sign.json', {
        query: s.baseParams({ suffix, type: 'temp', count: '1' })
    })
    if (res.status >= 400 || res.data?.code !== 0) throw new Error(`get_maat_sign gagal: ${short(res.data)}`)
    return res.data.data
}

async function getUploadPolicy(sign) {
    const { axios } = await loadDeps()
    const params = new URLSearchParams({
        app: sign.app,
        count: String(sign.count),
        sig: sign.sig,
        sigTime: sign.sig_time,
        sigVersion: sign.sig_version,
        suffix: sign.suffix,
        type: sign.type
    })
    const res = await axios.get(`${STRATEGY_URL}/upload/policy?${params.toString()}`, {
        headers: {
            accept: '*/*',
            origin: BASE_URL,
            referer: `${BASE_URL}/`,
            'user-agent': UA,
            'sec-ch-ua': SEC_CH_UA,
            'sec-ch-ua-mobile': '?1',
            'sec-ch-ua-platform': '"Android"'
        },
        validateStatus: () => true,
        timeout: 60000
    })
    if (res.status >= 400 || !Array.isArray(res.data) || !res.data[0]?.qiniu) {
        throw new Error(`upload policy gagal: ${short(res.data)}`)
    }
    return res.data[0].qiniu
}

async function uploadToQiniu(policy, buffer, filename, mime = 'video/mp4') {
    const { axios, FormData } = await loadDeps()
    const form = new FormData()

    form.append('file', buffer, { filename, contentType: mime })
    form.append('token', policy.token)
    form.append('key', policy.key)
    form.append('fname', filename)

    const res = await axios.post(policy.url, form, {
        headers: form.getHeaders({
            origin: BASE_URL,
            referer: `${BASE_URL}/`,
            'user-agent': UA,
            accept: '*/*'
        }),
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
        validateStatus: () => true,
        timeout: 5 * 60 * 1000
    })

    if (res.status >= 400) throw new Error(`upload qiniu gagal HTTP ${res.status}: ${short(res.data)}`)
    if (!res.data?.url && !res.data?.data) throw new Error(`upload qiniu response tidak valid: ${short(res.data)}`)

    return {
        file_key: policy.key,
        source_url: res.data.url || res.data.data || policy.data
    }
}

async function getVideoInfo(s, fileKey) {
    const res = await s.call('POST', '/api/file/video_cover_and_display_info_ext.json', {
        form: s.baseParams({ file_key: fileKey })
    })
    if (res.status >= 400 || res.data?.code !== 0) throw new Error(`video info gagal: ${short(res.data)}`)
    return res.data.data
}

async function startTranscode(s, fileKey) {
    const res = await s.call('POST', '/api/file/video_trans_start.json', {
        form: s.baseParams({ file_key: fileKey })
    })
    if (res.status >= 400 || res.data?.code !== 0 || !res.data?.data?.id) {
        throw new Error(`transcode start gagal: ${short(res.data)}`)
    }
    return res.data.data.id
}

async function queryTranscode(s, id) {
    const res = await s.call('GET', '/api/file/video_trans_query.json', {
        query: s.baseParams({ id })
    })
    if (res.status >= 400 || res.data?.code !== 0) throw new Error(`transcode query gagal: ${short(res.data)}`)
    return res.data.data
}

async function waitTranscode(s, id, fallbackSourceUrl, maxTry = 80, delayMs = 3000) {
    let last = null
    for (let i = 1; i <= maxTry; i++) {
        const data = await queryTranscode(s, id)
        last = data

        const video = data?.video || data?.url || data?.source_url || ''
        const transcoded =
            data?.video_transcoded ||
            data?.transcoded_video ||
            data?.transcoded_url ||
            data?.video_url ||
            ''

        if (transcoded) {
            return { source_url: video || fallbackSourceUrl, video_transcoded: transcoded, raw: data }
        }
        await sleep(delayMs)
    }
    return { source_url: fallbackSourceUrl, video_transcoded: fallbackSourceUrl, raw: last }
}

async function delivery(s, sourceUrl, videoTranscoded, taskName) {
    const form = s.baseParams({
        type: TASK_TYPE,
        content_type: CONTENT_TYPE,
        source_url: sourceUrl,
        type_params: JSON.stringify({
            is_mirror: 0,
            orientation_tag: 1,
            j_420_trans: '1',
            return_ext: '2'
        }),
        right_detail: JSON.stringify({
            source: '1',
            touch_type: '4',
            function_id: '630',
            material_id: '63011',
            url: 'https://wink.ai/video-enhancer/upload'
        }),
        ext_params: JSON.stringify({
            task_name: taskName,
            records: TASK_TYPE,
            video_transcoded: videoTranscoded
        }),
        with_prepare: '1'
    })

    const res = await s.call('POST', '/api/meitu_ai/delivery.json', { form })
    if (res.status >= 400 || res.data?.code !== 0) throw new Error(`delivery gagal: ${short(res.data)}`)

    const data = res.data.data || {}
    return { msg_id: data.msg_id || '', prepare_msg_id: data.prepare_msg_id || '', raw: data }
}

async function queryBatch(s, msgId) {
    const res = await s.call('GET', '/api/meitu_ai/query_batch.json', {
        query: s.baseParams({ msg_ids: msgId })
    })
    if (res.status >= 400 || res.data?.code !== 0) throw new Error(`query batch gagal: ${short(res.data)}`)
    return res.data.data
}

function extractResultUrl(data) {
    const item = data?.item_list?.[0]
    const media = item?.result?.media_info_list?.[0]
    return (
        media?.media_data ||
        item?.result?.result_url ||
        item?.result?.url ||
        item?.client_ext_params?.video_transcoded ||
        ''
    )
}

function extractNextMsgId(data, currentMsgId) {
    const item = data?.item_list?.[0]
    const resultValue = item?.result?.result || ''
    const realMsgId = item?.result?.msg_id || item?.msg_id || ''

    if (resultValue && resultValue !== currentMsgId && !resultValue.startsWith('http')) return resultValue
    if (realMsgId && realMsgId !== currentMsgId && !realMsgId.startsWith('wpr_')) return realMsgId
    return ''
}

async function waitResult(s, firstMsgId, maxTry = 120, delayMs = 5000) {
    let msgId = firstMsgId
    let last = null

    for (let i = 1; i <= maxTry; i++) {
        const data = await queryBatch(s, msgId)
        last = data

        const nextMsgId = extractNextMsgId(data, msgId)
        if (nextMsgId) {
            msgId = nextMsgId
            await sleep(1000)
            continue
        }

        const url = extractResultUrl(data)
        const errorCode = data?.item_list?.[0]?.result?.error_code
        const errorMsg = data?.item_list?.[0]?.result?.error_msg

        if (url && url.startsWith('http') && errorCode === 0) return url
        if (errorCode === 20001) {
            throw new Error(
                `Wink nolak karena sesi tidak punya akun (20001: user id kosong).\n` +
                `Akses tamu sudah tidak cukup, butuh cookie dari akun Wink yang SUDAH LOGIN.\n` +
                `Ambil dari DevTools > Network > request ke wink.ai/api/... > Request Headers > cookie, ` +
                `lalu ganti isi DEFAULT_COOKIE di wink.js.\n\n` +
                `[debug] ${s.info}`
            )
        }
        if (errorCode === 21072) {
            throw new Error(`Wink gagal di tahap pra-transcode video (21072). Coba file lain (mp4/h264, durasi lebih pendek).`)
        }
        if (errorCode && errorCode !== 29901 && errorCode !== 0) throw new Error(`task gagal: ${errorCode} ${errorMsg || ''}`)

        await sleep(delayMs)
    }
    throw new Error(`result belum selesai: ${short(last)}`)
}

/** Enhance video (Buffer) -> { resultUrl } */
async function winkEnhance(buffer, { filename } = {}) {
    if (!buffer || !buffer.length) throw new Error('video is required')

    const name = filename || `wink-${crypto.randomUUID()}.mp4`
    const taskName = `Enhancer-Ultra HD-${name.replace(/\.[^.]+$/, '')}`
    const s = await createSession()

    const sign = await getMaatSign(s)
    const policy = await getUploadPolicy(sign)
    const uploaded = await uploadToQiniu(policy, buffer, name)

    await getVideoInfo(s, uploaded.file_key)

    const transcodeId = await startTranscode(s, uploaded.file_key)
    const transcode = await waitTranscode(s, transcodeId, uploaded.source_url)

    const task = await delivery(s, transcode.source_url, transcode.video_transcoded, taskName)
    const firstMsgId = task.msg_id || task.prepare_msg_id
    if (!firstMsgId) throw new Error(`delivery tidak mengembalikan msg_id: ${short(task.raw)}`)

    return { resultUrl: await waitResult(s, firstMsgId) }
}

// ------------------------------------------------------------------- foto --
// Foto diproses lewat jalur VIDEO yang sudah terbukti jalan: foto dijadikan video
// pendek (2 detik) pakai ffmpeg -> di-enhance Wink -> 1 frame hasilnya diambil jadi foto.
// Butuh ffmpeg terpasang di server (apt install ffmpeg) — biasanya sudah ada di bot WA.

const FFMPEG = (() => {
    try { return require('ffmpeg-static') || 'ffmpeg' } catch { return 'ffmpeg' } // pakai ffmpeg-static kalau ada
})()

function runFfmpeg(args) {
    return new Promise((resolve, reject) => {
        const proc = spawn(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', ...args], { stdio: ['ignore', 'ignore', 'pipe'] })
        let err = ''
        proc.stderr.on('data', d => { err += d })
        proc.on('error', e => reject(new Error(
            e.code === 'ENOENT'
                ? 'ffmpeg tidak ditemukan di server. Install dulu: apt install ffmpeg (atau npm i ffmpeg-static)'
                : `ffmpeg error: ${e.message}`
        )))
        proc.on('close', code => (code === 0 ? resolve() : reject(new Error(`ffmpeg gagal (${code}): ${err.trim().slice(-300)}`))))
    })
}

/** Enhance foto (Buffer) -> { buffer, mime } berupa foto JPG hasil Wink */
async function winkEnhanceImage(buffer) {
    if (!buffer || !buffer.length) throw new Error('image is required')

    const id = crypto.randomBytes(6).toString('hex')
    const dir = os.tmpdir()
    const inFile = path.join(dir, `wink-in-${id}.img`)
    const vidFile = path.join(dir, `wink-in-${id}.mp4`)
    const outVid = path.join(dir, `wink-out-${id}.mp4`)
    const outImg = path.join(dir, `wink-out-${id}.jpg`)

    try {
        fs.writeFileSync(inFile, buffer)

        // foto -> video 2 detik (sisi terpanjang dibatasi 1920px, ukuran genap, yuv420p)
        await runFfmpeg([
            '-loop', '1', '-i', inFile, '-t', '2', '-r', '24',
            '-vf', "scale='if(gt(iw,ih),min(1920,iw),-2)':'if(gt(iw,ih),-2,min(1920,ih))',scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p",
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-movflags', '+faststart', vidFile
        ])

        const { resultUrl } = await winkEnhance(fs.readFileSync(vidFile), { filename: `wink-${id}.mp4` })

        const { axios } = await loadDeps()
        const dl = await axios.get(resultUrl, { responseType: 'arraybuffer', timeout: 5 * 60 * 1000, validateStatus: () => true })
        if (dl.status >= 400) throw new Error(`gagal download hasil HTTP ${dl.status}`)
        fs.writeFileSync(outVid, Buffer.from(dl.data))

        // ambil 1 frame (di detik 0.5) sebagai foto kualitas tinggi
        await runFfmpeg(['-ss', '0.5', '-i', outVid, '-frames:v', '1', '-q:v', '2', outImg])

        return { buffer: fs.readFileSync(outImg), mime: 'image/jpeg' }
    } finally {
        for (const f of [inFile, vidFile, outVid, outImg]) { try { fs.unlinkSync(f) } catch { /* sudah tidak ada */ } }
    }
}

// ------------------------------------------------------------------ antrean --

const queue = [] // job yang menunggu giliran
const pending = new Map() // sender -> jumlah proses (jalan + antre)
let running = 0

function pump() {
    while (running < MAX_PARALLEL && queue.length) {
        const job = queue.shift()
        running++
        ;(async () => {
            try {
                if (job.waited) await job.onTurn()
                await job.run()
            } catch (e) {
                console.error('[wink:queue]', e)
            } finally {
                running--
                const left = (pending.get(job.sender) || 1) - 1
                if (left > 0) pending.set(job.sender, left)
                else pending.delete(job.sender)
                pump()
            }
        })()
    }
}

async function react(conn, m, emoji) {
    try { await conn.sendMessage(m.chat, { react: { text: emoji, key: m.key } }) } catch { /* abaikan */ }
}

// ----------------------------------------------------------------- handler --

let handler = async (m, { conn, usedPrefix = '.', command = 'wink', isOwner }) => {
    const q = m.quoted ? m.quoted : m
    const mime = (q.msg || q).mimetype || q.mediaType || ''
    const isVideo = /^video\//i.test(mime)
    const isImage = /^image\//i.test(mime) && !/webp|gif/i.test(mime) // sticker/gif dilewati

    if (!isVideo && !isImage) {
        return m.reply(
            `✨ *WINK ENHANCER*\n\n` +
            `Bikin *video* atau *foto* buram jadi *Ultra HD* pakai AI Wink!\n\n` +
            `*Cara pakai:*\n` +
            `Kirim / reply video atau foto lalu ketik *${usedPrefix}${command}*\n\n` +
            `📌 Boleh kirim lagi walau proses sebelumnya masih jalan, otomatis masuk antrean.\n` +
            `⚠️ _Video: estimasi 1-5 menit. Foto: biasanya lebih cepat._`
        )
    }

    const label = isVideo ? 'Video' : 'Foto'

    if (!isOwner && (pending.get(m.sender) || 0) >= MAX_PER_USER) {
        return m.reply(`⏳ Kamu masih punya *${MAX_PER_USER} proses* yang belum selesai. Tunggu salah satunya kelar dulu ya!`)
    }
    if (running >= MAX_PARALLEL && queue.length >= MAX_QUEUE) {
        return m.reply(`🚦 Antrean lagi penuh (*${MAX_QUEUE}* menunggu). Coba lagi beberapa menit lagi ya!`)
    }

    // Booking jatah user dulu (sinkron) supaya kiriman barengan tidak lolos batas.
    pending.set(m.sender, (pending.get(m.sender) || 0) + 1)
    const release = () => {
        const left = (pending.get(m.sender) || 1) - 1
        if (left > 0) pending.set(m.sender, left)
        else pending.delete(m.sender)
    }

    // Unduh media SEKARANG (bukan nanti pas giliran) supaya tidak hilang/kedaluwarsa saat antre.
    await react(conn, m, '🕕')
    let buffer
    try {
        buffer = await q.download()
    } catch (e) {
        console.error('[wink] download', e)
    }
    if (!buffer || !buffer.length) {
        release()
        await react(conn, m, '❌')
        return m.reply(`❌ *GAGAL*\n\n${label}nya gagal diunduh, coba kirim ulang ya!`)
    }
    const maxSize = isVideo ? MAX_SIZE : MAX_IMAGE_SIZE
    if (buffer.length > maxSize) {
        release()
        await react(conn, m, '❌')
        return m.reply(`❌ *FILE TERLALU BESAR*\n\nMaksimal ukuran ${label.toLowerCase()} cuma *${maxSize / 1024 / 1024}MB* ya!`)
    }
    if (running >= MAX_PARALLEL && queue.length >= MAX_QUEUE) {
        release()
        await react(conn, m, '❌')
        return m.reply(`🚦 Antrean lagi penuh (*${MAX_QUEUE}* menunggu). Coba lagi beberapa menit lagi ya!`)
    }

    const run = async () => {
        try {
            const caption = `✨ *WINK ENHANCE SELESAI!*\n\nIni dia hasilnya, udah jadi *Ultra HD* kan? 😍`

            if (isVideo) {
                const { resultUrl } = await winkEnhance(buffer, { filename: `wink-${Date.now()}.mp4` })
                const payload = { caption, mimetype: 'video/mp4', fileName: `WINK-HD-${Date.now()}.mp4` }
                try {
                    await conn.sendMessage(m.chat, { video: { url: resultUrl }, ...payload }, { quoted: m })
                } catch (e) {
                    // fallback: download dulu lalu kirim sebagai buffer
                    const { axios } = await loadDeps()
                    const res = await axios.get(resultUrl, { responseType: 'arraybuffer', timeout: 5 * 60 * 1000, validateStatus: () => true })
                    if (res.status >= 400) throw new Error(`gagal download hasil HTTP ${res.status}`)
                    await conn.sendMessage(m.chat, { video: Buffer.from(res.data), ...payload }, { quoted: m })
                }
            } else {
                const out = await winkEnhanceImage(buffer)
                await conn.sendMessage(m.chat, { image: out.buffer, mimetype: out.mime, caption }, { quoted: m })
            }
            await react(conn, m, '✅')
        } catch (e) {
            console.error('[wink]', e)
            await react(conn, m, '❌')
            await m.reply(`❌ Proses Wink enhance gagal! Coba lagi nanti ya 😭\n\n*Detail:* ${e.message}`)
        } finally {
            buffer = null // lepas memori
        }
    }

    // Putuskan antre/langsung jalan secara sinkron (sebelum await apa pun), lalu pump().
    const waited = running + queue.length >= MAX_PARALLEL
    const job = {
        sender: m.sender,
        waited,
        run,
        onTurn: async () => {
            await m.reply(`🚀 *GILIRANMU!*\n\n${label} kamu mulai diproses sekarang. Estimasi ${isVideo ? '1-5 menit' : 'beberapa menit'}, mohon sabar ya!`)
        }
    }
    queue.push(job)
    const position = queue.length // posisi antrean (kalau waited)
    const slot = running + 1
    pump()

    if (waited) {
        await m.reply(
            `🚦 *MASUK ANTREAN*\n\n` +
            `Slot proses lagi penuh (*${MAX_PARALLEL}/${MAX_PARALLEL}*).\n` +
            `${label} kamu di *antrean ke-${position}*. Harap sabar ya, nanti dikabari pas giliranmu! 🙏`
        )
    } else {
        await m.reply(
            `🎬 *PROSES WINK ENHANCE DIMULAI*\n\n` +
            `${label} lagi diproses AI Wink biar jadi *Ultra HD* ✨\n` +
            `Slot: *${slot}/${MAX_PARALLEL}* · Mohon sabar ya!`
        )
    }
}

handler.help = ['wink']
handler.tags = ['tools']
handler.command = /^(wink|winkenhance|winkhd|wenhance)$/i
handler.premium = true // fitur premium (sama seperti versi asli)
handler.limit = true // pakai limit

module.exports = handler
