/**
 * lib/uploadFile.js
 * ============================================================================
 * Universal uploader (CommonJS) — daftar host dengan fallback otomatis.
 * Berbasis fetch/FormData/Blob bawaan Node 18+ (tidak butuh axios / form-data).
 *
 * KOMPATIBEL DENGAN PEMAKAI LAMA:
 *   const { uploadFile } = require('./uploadFile')   // aiStyle.js, dst
 *   const uploadFile     = require('./uploadFile')   // sticker.js (dipanggil langsung)
 *   const { uploadVinzHosting, uploadCatbox } = require('./uploadFile')  // plugin pilih-server
 *
 * Semua fungsi upload mengembalikan object yang SAMA:
 *   { server, host, fileName, fileSize, url, expired, expires }
 * (`server`/`expired` = nama lama, `host`/`expires` = nama baru) dan object itu
 * bisa dipakai langsung sebagai string URL (String(hasil) === hasil.url).
 *
 * Opsional (env):
 *   QIRO_TERMAI_KEY  -> mengaktifkan host Termai
 *   IMGDROP_COOKIE   -> cookie manual untuk ImgDrop (lihat lib/awang-imgdrop.js)
 * ============================================================================
 */

const uploadImage = require('./awang-imgdrop')

// --------------------------------------------------------------- util ------

function assertFetchSupport() {
    if (typeof fetch !== 'function' || typeof FormData === 'undefined' || typeof Blob === 'undefined') {
        throw new Error('uploadFile butuh Node.js 18+ (fetch/FormData/Blob bawaan). Versi sekarang: ' + process.version)
    }
}

const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg', 'avif']

function mimeLookup(filename = '') {
    const ext = String(filename).toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || ''
    const map = {
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        webp: 'image/webp',
        gif: 'image/gif',
        bmp: 'image/bmp',
        svg: 'image/svg+xml',
        avif: 'image/avif',
        mp4: 'video/mp4',
        mov: 'video/quicktime',
        webm: 'video/webm',
        mp3: 'audio/mpeg',
        m4a: 'audio/mp4',
        ogg: 'audio/ogg',
        wav: 'audio/wav',
        pdf: 'application/pdf',
        zip: 'application/zip',
    }
    return map[ext] || 'application/octet-stream'
}

const extOf = (filename = '') => String(filename).toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || ''
const isImageName = filename => IMAGE_EXT.includes(extOf(filename))

/** Nama file aman untuk header multipart (tanpa kutip / CRLF / path). */
function safeFilename(name) {
    return String(name || 'media.bin').replace(/[\\/]/g, '_').replace(/[\r\n"]/g, '_')
}

function formatSize(bytes) {
    if (!Number.isFinite(bytes)) return 'Tidak diketahui'
    return bytes < 1024 * 1024
        ? (bytes / 1024).toFixed(2) + ' KB'
        : (bytes / (1024 * 1024)).toFixed(2) + ' MB'
}

function withTimeout(timeoutMs) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    return { signal: controller.signal, clear: () => clearTimeout(timer) }
}

function appendFile(form, field, buffer, filename, mime) {
    form.append(field, new Blob([buffer], { type: mime || mimeLookup(filename) }), filename)
}

function parseCookieHeader(headers) {
    if (typeof headers.getSetCookie === 'function') return headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
    return headers.get('set-cookie')?.split(';')[0] || ''
}

function parseJson(text) {
    try { return JSON.parse(text) } catch { return null }
}

/** Deteksi ekstensi dari isi file (magic bytes) — cadangan kalau `file-type` tidak ada/ESM-only. */
function sniffExt(b) {
    if (!b || b.length < 12) return ''
    const hex = b.subarray(0, 12).toString('hex')
    const ascii = b.subarray(0, 12).toString('latin1')
    if (hex.startsWith('89504e47')) return 'png'
    if (hex.startsWith('ffd8ff')) return 'jpg'
    if (ascii.startsWith('GIF8')) return 'gif'
    if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') return 'webp'
    if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WAVE') return 'wav'
    if (ascii.slice(4, 8) === 'ftyp') return /^(M4A|M4B)/.test(ascii.slice(8, 11)) ? 'm4a' : (ascii.slice(8, 10) === 'qt' ? 'mov' : 'mp4')
    if (hex.startsWith('1a45dfa3')) return 'webm'
    if (ascii.startsWith('%PDF')) return 'pdf'
    if (hex.startsWith('504b0304')) return 'zip'
    if (ascii.startsWith('OggS')) return 'ogg'
    if (ascii.startsWith('ID3') || hex.startsWith('fffb') || hex.startsWith('fff3')) return 'mp3'
    if (ascii.startsWith('BM')) return 'bmp'
    return ''
}

async function getFileExt(buffer, fallback = 'bin') {
    // 1) file-type (CJS v16) -> 2) file-type (ESM v17+) -> 3) magic bytes -> 4) fallback
    try {
        const mod = require('file-type')
        const fn = mod.fromBuffer || mod.fileTypeFromBuffer
        if (fn) { const t = await fn(buffer); if (t?.ext) return t.ext }
    } catch (e) {
        if (e && e.code === 'ERR_REQUIRE_ESM') {
            try {
                const mod = await import('file-type')
                const t = await (mod.fileTypeFromBuffer || mod.fromBuffer)(buffer)
                if (t?.ext) return t.ext
            } catch { /* lanjut */ }
        }
    }
    return sniffExt(buffer) || fallback
}

async function resolveFilename(buffer, filename) {
    if (filename && /\.[a-z0-9]+$/i.test(String(filename))) return safeFilename(filename)
    return `media.${await getFileExt(buffer)}`
}

// ----------------------------------------------------------- uploaders -----
// Tiap fungsi: (buffer, filename) -> { host, url, expires, [fileName], [fileSize] }

async function uploadToVinzHosting(buffer, filename) {
    const form = new FormData()
    appendFile(form, 'file', buffer, filename, 'application/octet-stream')
    const req = withTimeout(60000)
    try {
        const res = await fetch('https://vinzhosting.my.id/file/upload', { method: 'POST', body: form, signal: req.signal })
        const text = await res.text()
        const data = parseJson(text)
        if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`)
        const info = data?.data || data
        const url = info?.url || data?.url
        if (!url || !/^https?:\/\//i.test(String(url))) throw new Error(`tidak mengembalikan URL: ${text.slice(0, 300)}`)
        return {
            host: 'VinzHosting',
            url: String(url),
            expires: '30 Menit',
            fileName: info.original_name || info.filename || filename,
            fileSize: info.size || undefined,
        }
    } finally {
        req.clear()
    }
}

async function uploadToCatbox(buffer, filename) {
    const form = new FormData()
    form.append('reqtype', 'fileupload')
    appendFile(form, 'fileToUpload', buffer, filename)
    const req = withTimeout(30000)
    try {
        const res = await fetch('https://catbox.moe/user/api.php', { method: 'POST', body: form, signal: req.signal })
        const url = (await res.text()).trim()
        if (!res.ok || !/^https?:\/\//i.test(url)) throw new Error('Catbox gagal')
        return { host: 'Catbox', url, expires: 'Permanen' }
    } finally {
        req.clear()
    }
}

async function uploadToLitterbox(buffer, filename) {
    const form = new FormData()
    form.append('reqtype', 'fileupload')
    form.append('time', '72h')
    appendFile(form, 'fileToUpload', buffer, filename)
    const req = withTimeout(30000)
    try {
        const res = await fetch('https://litterbox.catbox.moe/resources/internals/api.php', { method: 'POST', body: form, signal: req.signal })
        const url = (await res.text()).trim()
        if (!res.ok || !/^https?:\/\//i.test(url)) throw new Error('Litterbox gagal')
        return { host: 'Litterbox', url, expires: '72 jam' }
    } finally {
        req.clear()
    }
}

async function uploadTo0x0(buffer, filename) {
    const form = new FormData()
    appendFile(form, 'file', buffer, filename)
    const req = withTimeout(30000)
    try {
        const res = await fetch('https://0x0.st', { method: 'POST', body: form, signal: req.signal })
        const text = await res.text()
        const data = parseJson(text)
        const url = data?.files?.[0]?.url || data?.data?.url || data?.url || (text.trim().startsWith('http') ? text.trim() : '')
        if (!res.ok || !/^https?:\/\//i.test(url)) throw new Error('0x0 gagal')
        return { host: '0x0', url, expires: '60 menit' }
    } finally {
        req.clear()
    }
}

async function uploadToImgDrop(buffer, filename) {
    const data = await uploadImage(buffer, filename)
    if (!data.status || !data.url) throw new Error('ImgDrop gagal')
    return { host: 'ImgDrop', url: data.url, expires: 'Tidak diketahui', fileSize: data.size || undefined }
}

async function uploadToQuax(buffer, filename) {
    const form = new FormData()
    appendFile(form, 'file', buffer, filename)
    const req = withTimeout(60000)
    try {
        const res = await fetch('https://qu.ax/upload.php', { method: 'POST', body: form, signal: req.signal })
        const data = await res.json()
        const url = data?.files?.[0]?.url
        if (!res.ok || !data?.success || !url) throw new Error('Qu.ax gagal')
        return { host: 'Qu.ax', url, expires: 'Permanen' }
    } finally {
        req.clear()
    }
}

async function uploadToTermai(buffer, filename) {
    const key = String(process.env.QIRO_TERMAI_KEY || '').trim()
    if (!key) throw new Error('QIRO_TERMAI_KEY belum diset')
    const form = new FormData()
    appendFile(form, 'file', buffer, filename)
    const req = withTimeout(120000)
    try {
        const res = await fetch(`https://c.termai.cc/api/upload?key=${encodeURIComponent(key)}`, { method: 'POST', body: form, signal: req.signal })
        const data = await res.json()
        if (!res.ok || !data?.status || !data?.path) throw new Error('Termai gagal')
        return { host: 'Termai', url: data.path, expires: 'Tidak diketahui' }
    } finally {
        req.clear()
    }
}

async function uploadToPone(buffer, filename) {
    const form = new FormData()
    appendFile(form, 'files[]', buffer, filename)
    const req = withTimeout(60000)
    try {
        const res = await fetch('https://pone.rs/upload.php', {
            method: 'POST',
            body: form,
            headers: { 'user-agent': 'Mozilla/5.0', accept: '*/*', origin: 'https://pone.rs', referer: 'https://pone.rs/' },
            signal: req.signal,
        })
        const data = await res.json()
        const url = data?.files?.[0]?.url?.replaceAll('\\/', '/')
        if (!res.ok || !data?.success || !url) throw new Error('Pone gagal')
        return { host: 'Pone', url, expires: 'Permanen' }
    } finally {
        req.clear()
    }
}

async function uploadToKappa(buffer, filename) {
    const form = new FormData()
    appendFile(form, 'file', buffer, filename)
    const req = withTimeout(60000)
    try {
        const res = await fetch('https://kappa.lol/api/upload', {
            method: 'POST',
            body: form,
            headers: { 'User-Agent': 'Mozilla/5.0', Accept: '*/*', Origin: 'https://kappa.lol', Referer: 'https://kappa.lol/' },
            signal: req.signal,
        })
        const data = parseJson(await res.text())
        if (!res.ok || !data?.link) throw new Error('Kappa gagal')
        return { host: 'Kappa', url: data.link, expires: 'Permanen' }
    } finally {
        req.clear()
    }
}

async function uploadToUploadEe(buffer, filename) {
    const ext = extOf(filename) || 'bin'
    const isImage = IMAGE_EXT.includes(ext)
    const category = isImage ? 'cat_picture' : 'cat_file'
    const initReq = withTimeout(30000)
    let cookie = ''
    try {
        const initRes = await fetch('https://www.upload.ee/?', { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: initReq.signal })
        cookie = parseCookieHeader(initRes.headers)
    } finally {
        initReq.clear()
    }

    const idReq = withTimeout(30000)
    let uploadId = ''
    try {
        const idRes = await fetch('https://www.upload.ee/ubr_link_upload.php?rnd_id=' + Date.now(), { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://www.upload.ee/?', ...(cookie ? { cookie } : {}) }, signal: idReq.signal })
        uploadId = (await idRes.text()).match(/startUpload\("([^"]+)"/)?.[1] || ''
    } finally {
        idReq.clear()
    }
    if (!uploadId) throw new Error('Upload ID tidak ditemukan')

    const form = new FormData()
    appendFile(form, 'upfile_0', buffer, filename)
    form.append('link', '')
    form.append('email', '')
    form.append('category', category)
    form.append('big_resize', 'none')
    form.append('small_resize', '120x90')
    const uploadUrl = `https://www.upload.ee/cgi-bin/ubr_upload.pl?X-Progress-ID=${encodeURIComponent(uploadId)}&upload_id=${encodeURIComponent(uploadId)}`
    const uploadReq = withTimeout(120000)
    try {
        await fetch(uploadUrl, { method: 'POST', body: form, headers: { 'User-Agent': 'Mozilla/5.0', Origin: 'https://www.upload.ee', Referer: 'https://www.upload.ee/?', ...(cookie ? { cookie } : {}) }, signal: uploadReq.signal })
    } finally {
        uploadReq.clear()
    }

    const finishedReq = withTimeout(30000)
    try {
        const finishedRes = await fetch(`https://www.upload.ee/?page=finished&upload_id=${encodeURIComponent(uploadId)}`, { headers: { 'User-Agent': 'Mozilla/5.0', Referer: uploadUrl, ...(cookie ? { cookie } : {}) }, signal: finishedReq.signal })
        const html = await finishedRes.text()
        const rawUrl = html.match(/id=["']file_src["'][^>]*value=["']([^"']+)["']/i)?.[1] || html.match(/View file:\s*<br\s*\/?>\s*<a href=["']?([^"'>\s]+)["']?/i)?.[1] || ''
        let url = rawUrl.replaceAll('&amp;', '&').replaceAll('&quot;', '"')
        if (isImage) url = url.replace('/files/', '/image/').replace(/\.html$/, '')
        if (!finishedRes.ok || !/^https?:\/\//i.test(url)) throw new Error('Upload.ee gagal')
        return { host: 'Upload.ee', url, expires: 'Permanen' }
    } finally {
        finishedReq.clear()
    }
}

async function uploadToLeopard(buffer, filename) {
    const page = 'https://leopard.hosting.pecon.us/upload.php'
    const initReq = withTimeout(30000)
    try { await fetch(page, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: initReq.signal }) } finally { initReq.clear() }
    const form = new FormData()
    appendFile(form, 'uploadContent', buffer, filename)
    form.append('password', '')
    form.append('showname', 'yes')
    const req = withTimeout(120000)
    try {
        const res = await fetch(page, { method: 'POST', body: form, headers: { 'User-Agent': 'Mozilla/5.0', Origin: 'https://leopard.hosting.pecon.us', Referer: page }, signal: req.signal })
        const html = await res.text()
        const url = html.match(/Download link:\s*<a href=([^>\s]+)>/i)?.[1] || ''
        if (!res.ok || !/^https?:\/\//i.test(url)) throw new Error('Leopard gagal')
        return { host: 'Leopard', url, expires: 'Permanen' }
    } finally { req.clear() }
}

async function uploadToUguu(buffer, filename) {
    const form = new FormData()
    appendFile(form, 'files[]', buffer, filename)
    const req = withTimeout(120000)
    try {
        const res = await fetch('https://uguu.se/upload.php', { method: 'POST', body: form, headers: { accept: '*/*', origin: 'https://uguu.se', referer: 'https://uguu.se/', 'user-agent': 'Mozilla/5.0' }, signal: req.signal })
        const data = await res.json()
        const url = data?.files?.[0]?.url
        if (!res.ok || !data?.success || !url) throw new Error('Uguu gagal')
        return { host: 'Uguu', url, expires: '48 jam' }
    } finally { req.clear() }
}

async function uploadTo8upload(buffer, filename) {
    const initReq = withTimeout(30000)
    let cookie = ''
    try {
        const initRes = await fetch('https://8upload.com/', { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: initReq.signal })
        cookie = parseCookieHeader(initRes.headers)
    } finally { initReq.clear() }

    const form = new FormData()
    appendFile(form, 'images[]', buffer, filename)
    const req = withTimeout(120000)
    let html = ''
    try {
        const res = await fetch('https://8upload.com/upload/mt/', { method: 'POST', body: form, headers: { accept: 'application/json, text/javascript, */*; q=0.01', origin: 'https://8upload.com', referer: 'https://8upload.com/', 'x-requested-with': 'XMLHttpRequest', 'user-agent': 'Mozilla/5.0', ...(cookie ? { cookie } : {}) }, signal: req.signal })
        html = await res.text()
    } finally { req.clear() }

    const uploadPath = html.trim().startsWith('/uploads/') ? html.trim() : html.match(/\/uploads\/[a-zA-Z0-9]+/)?.[0] || ''
    if (uploadPath) {
        const previewReq = withTimeout(30000)
        try {
            const previewRes = await fetch(`https://8upload.com${uploadPath}`, { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://8upload.com/', ...(cookie ? { cookie } : {}) }, signal: previewReq.signal })
            html = await previewRes.text()
        } finally { previewReq.clear() }
    }

    const url = html.match(/https:\/\/i\.8upload\.com\/image\/[^'"<>\s]+/)?.[0] || ''
    if (!url) throw new Error('8upload gagal')
    return { host: '8upload', url, expires: 'Permanen' }
}

async function uploadToTop4top(buffer, filename) {
    const initReq = withTimeout(30000)
    let sid = ''
    let cookie = ''
    try {
        const initRes = await fetch('https://top4top.io/', { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: initReq.signal })
        const html = await initRes.text()
        sid = html.match(/name=["']sid["'][^>]*value=["']([^"']+)["']/i)?.[1] || ''
        cookie = parseCookieHeader(initRes.headers)
    } finally { initReq.clear() }

    const form = new FormData()
    if (sid) form.append('sid', sid)
    appendFile(form, 'file_0_', buffer, filename)
    for (let i = 1; i <= 9; i++) form.append(`file_${i}_`, '')
    form.append('submitr', '[ رفع الملفات ]')
    for (let i = 0; i <= 9; i++) form.append(`file_${i}_`, '')

    const req = withTimeout(120000)
    try {
        const res = await fetch('https://top4top.io/index.php', { method: 'POST', body: form, headers: { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', origin: 'https://top4top.io', referer: 'https://top4top.io/', 'user-agent': 'Mozilla/5.0', ...(cookie ? { cookie } : {}) }, signal: req.signal })
        const html = await res.text()
        const url = html.match(/value=["'](https:\/\/[^'"]*\/p_[^'"]*)['"]/i)?.[1] || html.match(/https:\/\/[^'"<>\s]*\/p_[^'"<>\s]*/)?.[0] || ''
        if (!res.ok || !/^https?:\/\//i.test(url)) throw new Error('Top4top gagal')
        return { host: 'Top4top', url, expires: 'Permanen' }
    } finally { req.clear() }
}

async function uploadToTmpFiles(buffer, filename) {
    const form = new FormData()
    appendFile(form, 'file', buffer, filename)
    form.append('expire', '21600')
    const req = withTimeout(120000)
    try {
        const res = await fetch('https://tmpfiles.org/api/v1/upload', { method: 'POST', body: form, headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0' }, signal: req.signal })
        const data = await res.json()
        const url = data?.data?.url
        if (!res.ok || data?.status !== 'success' || !url) throw new Error('TmpFiles gagal')
        return { host: 'TmpFiles', url, expires: '6 jam' }
    } finally { req.clear() }
}

async function uploadToNekohime(buffer, filename) {
    const form = new FormData()
    appendFile(form, 'file', buffer, filename)
    const req = withTimeout(120000)
    try {
        const res = await fetch('https://cdn.nekohime.site/upload', { method: 'POST', body: form, signal: req.signal })
        const data = await res.json()
        const raw = data?.files?.[0]?.url || data?.files?.url || (Array.isArray(data?.files) ? data.files[0] : data?.files)
        const url = typeof raw === 'string' ? raw : ''
        if (!res.ok || !url) throw new Error('Nekohime gagal')
        return { host: 'Nekohime', url, expires: 'Permanen' }
    } finally { req.clear() }
}

async function uploadToFaddlaninco(buffer, filename) {
    const form = new FormData()
    appendFile(form, 'file', buffer, filename)
    const req = withTimeout(120000)
    try {
        const res = await fetch('https://cdn.faddlaninco.dev/api/upload', { method: 'POST', body: form, signal: req.signal })
        const data = await res.json()
        if (!res.ok || !data?.success || !data?.url) throw new Error(data?.error || 'Faddlaninco gagal')
        return { host: 'Faddlaninco', url: data.url, expires: 'Permanen' }
    } finally { req.clear() }
}

async function uploadToUnggah(buffer, filename) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
    let randomPart = ''
    for (let i = 0; i < 16; i++) randomPart += chars.charAt(Math.floor(Math.random() * chars.length))
    const boundary = `WebKitFormBoundary${randomPart}`
    const contentType = mimeLookup(filename)
    const head = Buffer.from(`------${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`)
    const tail = Buffer.from(`\r\n------${boundary}--\r\n`)
    const body = Buffer.concat([head, buffer, tail])
    const req = withTimeout(120000)
    try {
        const res = await fetch('https://unggah.web.id/api/unggah', { method: 'POST', headers: { 'content-type': `multipart/form-data; boundary=----${boundary}`, accept: '*/*', origin: 'https://unggah.web.id', referer: 'https://unggah.web.id/pengunggah', 'user-agent': 'Mozilla/5.0' }, body, signal: req.signal })
        const data = await res.json()
        if (!res.ok || !data?.url) throw new Error('Unggah gagal')
        return { host: 'Unggah', url: data.url, expires: 'Permanen' }
    } finally { req.clear() }
}

/**
 * Urutan percobaan. VinzHosting tetap paling depan (prioritas lama bot ini).
 *  - imageOnly: host hanya menerima gambar -> dilewati untuk video/audio/dokumen.
 *  - optional : gagal/tidak dikonfigurasi -> dilewati diam-diam (tidak masuk daftar error).
 *  - expires  : keterangan masa simpan (dipakai untuk label tombol pilih-provider).
 *  - available: (opsional) fungsi cek apakah host siap dipakai (mis. API key sudah diset).
 */
const uploaders = [
    { name: 'VinzHosting', fn: uploadToVinzHosting, expires: '30 Menit' },
    { name: 'ImgDrop', fn: uploadToImgDrop, imageOnly: true, expires: 'Tidak diketahui' },
    { name: 'Catbox', fn: uploadToCatbox, expires: 'Permanen' },
    { name: 'Litterbox', fn: uploadToLitterbox, expires: '72 jam' },
    { name: 'Pone', fn: uploadToPone, expires: 'Permanen' },
    { name: 'Kappa', fn: uploadToKappa, expires: 'Permanen' },
    { name: 'Uguu', fn: uploadToUguu, expires: '48 jam' },
    { name: 'TmpFiles', fn: uploadToTmpFiles, expires: '6 jam' },
    { name: 'Upload.ee', fn: uploadToUploadEe, expires: 'Permanen' },
    { name: '8upload', fn: uploadTo8upload, imageOnly: true, expires: 'Permanen' },
    { name: 'Top4top', fn: uploadToTop4top, expires: 'Permanen' },
    { name: 'Leopard', fn: uploadToLeopard, expires: 'Permanen' },
    { name: '0x0', fn: uploadTo0x0, expires: '60 menit' },
    { name: 'Qu.ax', fn: uploadToQuax, expires: 'Permanen' },
    { name: 'Termai', fn: uploadToTermai, optional: true, expires: 'Tidak diketahui', available: () => Boolean(String(process.env.QIRO_TERMAI_KEY || '').trim()) },
    { name: 'Nekohime', fn: uploadToNekohime, expires: 'Permanen' },
    { name: 'Faddlaninco', fn: uploadToFaddlaninco, expires: 'Permanen' },
    { name: 'Unggah', fn: uploadToUnggah, expires: 'Permanen' },
]

// ------------------------------------------------------------ public API ---

/** Samakan bentuk hasil semua host + kompatibel dengan nama field lama. */
function normalize(r, buffer, filename) {
    const out = {
        server: r.host,
        host: r.host,
        fileName: r.fileName || filename,
        fileSize: r.fileSize || formatSize(buffer.length),
        url: String(r.url),
        expired: r.expires,
        expires: r.expires,
    }
    // pemakai lama ada yang memperlakukan hasil upload sebagai string URL (mis. sticker.js)
    Object.defineProperty(out, 'toString', { value: () => out.url, enumerable: false })
    return out
}

async function prepare(buffer, filename) {
    assertFetchSupport()
    if (!buffer) throw new Error('Buffer file kosong.')
    if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer)
    if (!buffer.length) throw new Error('Buffer file kosong.')
    return { buffer, name: await resolveFilename(buffer, filename) }
}

/**
 * Upload ke host tertentu (case-insensitive), mis. dari tombol pilih-server di plugin.
 * @param {string} name  salah satu dari uploaders[].name
 */
async function uploadWith(name, buffer, filename) {
    const target = uploaders.find(u => u.name.toLowerCase() === String(name).toLowerCase())
    if (!target) throw new Error(`Uploader "${name}" tidak dikenal. Pilihan: ${uploaders.map(u => u.name).join(', ')}`)
    const p = await prepare(buffer, filename)
    if (target.imageOnly && !isImageName(p.name)) throw new Error(`${target.name}: hanya menerima file gambar`)
    if (target.available && !target.available()) throw new Error(`${target.name}: belum dikonfigurasi`)
    try {
        const r = await target.fn(p.buffer, p.name)
        if (!r || !r.url) throw new Error('tidak mengembalikan URL')
        return normalize(r, p.buffer, p.name)
    } catch (e) {
        throw new Error(`${target.name}: ${e.name === 'AbortError' ? 'timeout' : e.message}`)
    }
}

/**
 * Daftar host yang cocok untuk file ini (dipakai plugin untuk menampilkan tombol pilih-provider).
 * Host khusus gambar disembunyikan untuk non-gambar; host yang belum dikonfigurasi (mis. Termai tanpa key) disembunyikan.
 * @param {string} [filename]  nama file lengkap dengan ekstensi, mis. "foto.jpg"
 * @returns {{name: string, expires: string, imageOnly: boolean}[]}
 */
function listUploaders(filename = '') {
    const image = isImageName(filename)
    return uploaders
        .filter(u => (!u.imageOnly || image) && (!u.available || u.available()))
        .map(u => ({ name: u.name, expires: u.expires || 'Tidak diketahui', imageOnly: Boolean(u.imageOnly) }))
}

/**
 * Universal uploader: coba host satu per satu sampai ada yang berhasil.
 * @param {Buffer} buffer
 * @param {string} [filename]  opsional; kalau kosong ditebak dari isi file
 * @returns {Promise<{server,host,fileName,fileSize,url,expired,expires}>}
 */
async function uploadFile(buffer, filename) {
    const p = await prepare(buffer, filename)
    const image = isImageName(p.name)
    const errors = []

    for (const u of uploaders) {
        if (u.imageOnly && !image) continue
        if (u.available && !u.available()) continue
        try {
            const r = await u.fn(p.buffer, p.name)
            if (r && r.url) return normalize(r, p.buffer, p.name)
            errors.push(`${u.name}: tidak mengembalikan URL`)
        } catch (e) {
            if (!u.optional) errors.push(`${u.name}: ${e.name === 'AbortError' ? 'timeout' : e.message}`)
        }
    }
    throw new Error('Semua uploader gagal:\n' + errors.join('\n'))
}

// Fungsi lama (dipakai plugin pilih-server) — tetap ada, signature (buffer[, filename]).
const uploadVinzHosting = (buffer, filename) => uploadWith('VinzHosting', buffer, filename)
const uploadCatbox = (buffer, filename) => uploadWith('Catbox', buffer, filename)

// module.exports = fungsi uploadFile (bisa dipanggil langsung: require('./uploadFile')(buf))
// sekaligus membawa properti bernama (bisa di-destructure: const { uploadFile } = require(...)).
module.exports = Object.assign(uploadFile, {
    uploadFile,
    uploadWith,
    uploadVinzHosting,
    uploadCatbox,
    uploaders,
    listUploaders,
    isImageName,
    mimeLookup,
    getFileExt,
})
