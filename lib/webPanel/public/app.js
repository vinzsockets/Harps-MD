(() => {
'use strict'

// ------------------------------------------------------------ helpers
const el = (tag, attrs, ...kids) => {
    const n = document.createElement(tag)
    for (const [k, v] of Object.entries(attrs || {})) {
        if (v === false || v == null) continue
        if (k === 'class') n.className = v
        else if (k.startsWith('on')) n.addEventListener(k.slice(2), v)
        else if (k === 'value') n.value = v
        else if (k === 'checked' || k === 'disabled' || k === 'hidden' || k === 'multiple') n[k] = !!v
        else n.setAttribute(k, v === true ? '' : v)
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid.nodeType ? kid : document.createTextNode(String(kid)))
    return n
}
const fmtBytes = b => b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : b < 1073741824 ? (b / 1048576).toFixed(1) + ' MB' : (b / 1073741824).toFixed(2) + ' GB'
const fmtDur = s => { const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return [d && d + 'h', h && h + 'j', m + 'm'].filter(Boolean).join(' ') }
const fmtDate = t => t ? new Date(t).toLocaleString('id-ID') : '-'

function toast(msg, type = '') {
    const t = el('div', { class: 'toast ' + type }, msg)
    document.getElementById('toasts').append(t)
    setTimeout(() => t.remove(), type === 'err' ? 6000 : 3500)
}

let onUnauth = () => {}
async function api(path, { method = 'GET', body, quiet } = {}) {
    const opt = { method, headers: { 'x-panel': '1' }, credentials: 'same-origin' }
    if (body !== undefined) { opt.headers['content-type'] = 'application/json'; opt.body = JSON.stringify(body) }
    const res = await fetch('/api' + path, opt)
    let data = null
    try { data = await res.json() } catch {}
    if (res.status === 401 && !path.startsWith('/login') && !path.startsWith('/me')) onUnauth()
    if (!res.ok) { const e = new Error((data && data.error) || 'HTTP ' + res.status); e.status = res.status; if (!quiet) toast(e.message, 'err'); throw e }
    return data
}
function upload(url, file, onProgress) {
    return new Promise((resolve, reject) => {
        const x = new XMLHttpRequest()
        x.open('POST', url)
        x.setRequestHeader('x-panel', '1')
        x.upload.onprogress = e => e.lengthComputable && onProgress && onProgress(e.loaded / e.total)
        x.onload = () => {
            let d = {}
            try { d = JSON.parse(x.responseText) } catch {}
            if (x.status >= 200 && x.status < 300) resolve(d)
            else { const e = new Error(d.error || 'HTTP ' + x.status); e.status = x.status; reject(e) }
        }
        x.onerror = () => reject(new Error('Koneksi terputus.'))
        x.send(file)
    })
}

const modalRoot = document.getElementById('modal')
function openModal(content, wide) {
    modalRoot.replaceChildren(el('div', { class: 'dlg' + (wide ? ' wide' : '') }, content))
    modalRoot.hidden = false
}
function closeModal() { modalRoot.hidden = true; modalRoot.replaceChildren() }
modalRoot.addEventListener('mousedown', e => { if (e.target === modalRoot) closeModal() })
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal() })

const confirmBox = (msg, okText = 'Ya, lanjut') => new Promise(res => {
    openModal([el('p', {}, msg), el('div', { class: 'row' }, el('span', { class: 'spacer' }),
        el('button', { class: 'btn', onclick: () => { closeModal(); res(false) } }, 'Batal'),
        el('button', { class: 'btn primary', onclick: () => { closeModal(); res(true) } }, okText))])
})
const promptBox = (title, value = '') => new Promise(res => {
    const inp = el('input', { type: 'text', value })
    const done = v => { closeModal(); res(v) }
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') done(inp.value.trim()) })
    openModal([el('h3', {}, title), inp, el('div', { class: 'row', style: 'margin-top:12px' }, el('span', { class: 'spacer' }),
        el('button', { class: 'btn', onclick: () => done(null) }, 'Batal'),
        el('button', { class: 'btn primary', onclick: () => done(inp.value.trim()) }, 'OK'))])
    setTimeout(() => { inp.focus(); inp.select() }, 30)
})

// ------------------------------------------------------------ shell
const app = document.getElementById('app')
let me = null
let timer = null
const NAV = [
    ['dash', '📊', 'Dashboard'], ['config', '⚙️', 'Config'], ['images', '🖼️', 'Gambar'],
    ['files', '📁', 'File'], ['update', '⬆️', 'Update'], ['account', '👤', 'Akun']
]
const views = {}
let current = 'dash'

function go(name) {
    current = name
    clearInterval(timer)
    location.hash = name
    app.querySelectorAll('.nav button').forEach(b => b.classList.toggle('on', b.dataset.k === name))
    const box = document.getElementById('view')
    box.replaceChildren()
    views[name](box)
}

function renderShell() {
    app.replaceChildren(el('div', { class: 'shell' },
        el('aside', { class: 'side' },
            el('div', { class: 'brand' }, '🤖 Harps-MD Panel'),
            el('nav', { class: 'nav' }, NAV.map(([k, i, t]) => el('button', { 'data-k': k, onclick: () => go(k) }, i + ' ' + t))),
            el('button', { class: 'btn sm logout', onclick: async () => { await api('/logout', { method: 'POST' }); boot() } }, 'Keluar')),
        el('main', { class: 'main', id: 'view' })))
    const h = location.hash.slice(1)
    go(views[h] ? h : 'dash')
}

function renderLogin(hasCreds) {
    const u = el('input', { type: 'text', autocomplete: 'username', placeholder: 'Username' })
    const p = el('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Password' })
    const msg = el('p', { class: 'small', style: 'color:var(--err);min-height:1.2em' })
    const submit = async () => {
        msg.textContent = ''
        try { await api('/login', { method: 'POST', body: { username: u.value.trim(), password: p.value }, quiet: true }); boot() }
        catch (e) { msg.textContent = e.message }
    }
    p.addEventListener('keydown', e => e.key === 'Enter' && submit())
    app.replaceChildren(el('div', { class: 'login' }, el('div', { class: 'card' },
        el('h2', {}, '🤖 Harps-MD Panel'),
        hasCreds ? el('p', { class: 'muted small' }, 'Masuk untuk mengatur bot.')
            : el('p', { class: 'small' }, 'Akun belum dibuat. Ketik di WhatsApp (chat pribadi ke bot): ', el('code', {}, '.konfirm username, password')),
        el('label', { class: 'f' }, u), el('label', { class: 'f' }, p), msg,
        el('button', { class: 'btn primary', style: 'width:100%', onclick: submit, disabled: !hasCreds }, 'Masuk'))))
}

async function boot() {
    clearInterval(timer)
    try {
        me = await api('/me', { quiet: true })
        me.auth ? renderShell() : renderLogin(me.hasCreds)
    } catch { app.replaceChildren(el('p', { style: 'padding:20px' }, 'Panel tidak bisa dihubungi.')) }
}
onUnauth = () => { toast('Sesi berakhir, silakan login lagi.', 'err'); boot() }

// ------------------------------------------------------------ dashboard
views.dash = box => {
    const grid = el('div', { class: 'grid' })
    const panelInfo = el('div')
    box.append(el('div', { class: 'top' }, el('h2', {}, '📊 Dashboard'), el('div', { class: 'row' },
        el('button', { class: 'btn danger', onclick: restartBot }, '🔄 Restart Bot'))), grid, el('div', { class: 'card', style: 'margin-top:14px' }, panelInfo))
    const stat = (k, v) => el('div', { class: 'stat' }, el('div', { class: 'k' }, k), el('div', { class: 'v' }, v))
    const load = async () => {
        let s
        try { s = await api('/status', { quiet: true }) } catch { return }
        grid.replaceChildren(
            stat('Status bot', el('span', { class: 'badge ' + (s.bot.online ? 'ok' : 'err') }, s.bot.online ? 'Online' : 'Offline')),
            stat('Nomor bot', s.bot.number || '-'), stat('Versi script', s.bot.version || '-'),
            stat('Uptime bot', fmtDur(s.system.uptimeBot)), stat('Uptime server', fmtDur(s.system.uptimeOs)),
            stat('RAM bot', fmtBytes(s.system.ramProc)), stat('RAM server', `${fmtBytes(s.system.ramTotal - s.system.ramFree)} / ${fmtBytes(s.system.ramTotal)}`),
            stat('Load CPU', s.system.cpu.toFixed(2)), stat('Plugin', s.plugins ?? '-'), stat('Node.js', s.system.node), stat('Sistem', s.system.platform))
        panelInfo.replaceChildren(el('h3', {}, '🌐 Panel web'),
            el('p', { class: 'small' }, 'Mode: ', el('b', {}, s.panel.mode === 'domain' ? 'Domain sendiri' : 'Tunnel random'), ' · URL: ', el('b', {}, s.panel.url || '-')),
            el('p', { class: 'muted small' }, 'Matikan panel kapan saja dengan mengetik ', el('code', {}, '.web off'), ' di WhatsApp.'))
    }
    load(); timer = setInterval(load, 10000)
}
async function restartBot() {
    if (!await confirmBox('Restart bot sekarang? Panel akan terputus beberapa detik. Pada tunnel random, panel mati dan perlu .web on lagi.', 'Restart')) return
    await api('/restart', { method: 'POST' })
    openModal([el('h3', {}, '🔄 Bot sedang restart...'), el('p', { class: 'muted' }, 'Tunggu sekitar 1 menit. Kalau panel tidak kembali, nyalakan lagi dengan .web on di WhatsApp.')])
    setTimeout(() => location.reload(), 20000)
}

// ------------------------------------------------------------ config
views.config = async box => {
    let fields = []
    const changes = {}
    const list = el('div')
    const search = el('input', { type: 'text', placeholder: '🔍 Cari pengaturan...', oninput: () => render() })
    const saveBtn = el('button', { class: 'btn primary', disabled: true, onclick: save }, '💾 Simpan')
    const count = () => { const n = Object.keys(changes).length; saveBtn.disabled = !n; saveBtn.textContent = n ? `💾 Simpan (${n})` : '💾 Simpan' }
    const mark = (f, node, changed) => { node.closest('.cfg').classList.toggle('changed', changed); count() }

    function control(f) {
        if (f.type === 'boolean') {
            const i = el('input', { type: 'checkbox', checked: f.value })
            i.addEventListener('change', () => { i.checked === f.value ? delete changes[f.key] : changes[f.key] = i.checked; mark(f, i, f.key in changes) })
            return el('label', { class: 'switch' }, i, el('i'))
        }
        if (f.type === 'number') {
            const i = el('input', { type: 'number', value: f.value, step: 'any' })
            i.addEventListener('input', () => { Number(i.value) === f.value || i.value === '' ? delete changes[f.key] : changes[f.key] = Number(i.value); mark(f, i, f.key in changes) })
            return i
        }
        if (f.type === 'list') {
            const i = el('textarea', { rows: Math.min(8, f.value.length + 1) }, f.value.join('\n'))
            i.addEventListener('input', () => { const arr = i.value.split('\n').map(x => x.trim()).filter(Boolean); JSON.stringify(arr) === JSON.stringify(f.value) ? delete changes[f.key] : changes[f.key] = arr; mark(f, i, f.key in changes) })
            return i
        }
        if (f.secret) {
            const i = el('input', { type: 'password', placeholder: '•••••• tersimpan — isi untuk mengganti', autocomplete: 'off' })
            i.addEventListener('input', () => { i.value ? changes[f.key] = i.value : delete changes[f.key]; mark(f, i, f.key in changes) })
            const eye = el('button', { class: 'btn sm', title: 'Lihat nilai', onclick: async () => {
                if (i.type === 'text') { i.type = 'password'; return }
                const r = await api('/config/reveal', { method: 'POST', body: { key: f.key } })
                i.type = 'text'; i.placeholder = r.value || '(kosong)'
                if (!i.value) { i.value = ''; toast('Nilai sekarang: ' + r.value) }
            } }, '👁')
            return el('div', { class: 'secret' }, i, eye)
        }
        const i = el('input', { type: 'text', value: f.value })
        i.addEventListener('input', () => { i.value === f.value ? delete changes[f.key] : changes[f.key] = i.value; mark(f, i, f.key in changes) })
        return i
    }
    function render() {
        const q = search.value.trim().toLowerCase()
        const out = []
        let sec = null
        for (const f of fields) {
            if (q && !(f.key.toLowerCase().includes(q) || f.section.toLowerCase().includes(q))) continue
            if (f.section !== sec) { sec = f.section; out.push(el('div', { class: 'sec-title' }, sec)) }
            out.push(el('div', { class: 'cfg' + (f.key in changes ? ' changed' : '') }, el('b', {}, f.key), control(f)))
        }
        list.replaceChildren(...(out.length ? out : [el('p', { class: 'muted' }, 'Tidak ada yang cocok.')]))
        count()
    }
    async function save() {
        if (!Object.keys(changes).length) return
        const r = await api('/config', { method: 'PUT', body: { changes } })
        toast(`✅ ${r.changed} pengaturan disimpan (bot membaca ulang config otomatis)`, 'ok')
        if ('BotUtama' in changes) toast('BotUtama berubah → bot restart otomatis.', '')
        for (const k of Object.keys(changes)) delete changes[k]
        fields = (await api('/config')).fields
        render()
    }
    async function raw() {
        const { text } = await api('/config/raw')
        const ta = el('textarea', { class: 'code', spellcheck: 'false' }, text)
        openModal([el('h3', {}, 'config.js (mode mentah)'), el('p', { class: 'muted small' }, 'Syntax dicek sebelum disimpan; backup otomatis ke config.js.bak.'), ta,
            el('div', { class: 'row', style: 'margin-top:12px' }, el('span', { class: 'spacer' }),
                el('button', { class: 'btn', onclick: closeModal }, 'Tutup'),
                el('button', { class: 'btn primary', onclick: async () => { await api('/config/raw', { method: 'PUT', body: { text: ta.value } }); toast('✅ config.js disimpan', 'ok'); closeModal(); views.config(box.replaceChildren() || box) } }, '💾 Simpan'))], true)
    }
    box.append(el('div', { class: 'top' }, el('h2', {}, '⚙️ Config bot'), el('div', { class: 'row' },
        el('button', { class: 'btn', onclick: raw }, '📝 Mode mentah'), saveBtn)),
        el('div', { class: 'card' }, search, list))
    try { fields = (await api('/config')).fields; render() } catch {}
}

// ------------------------------------------------------------ images
views.images = async box => {
    const grid = el('div', { class: 'imgs' })
    const pick = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', multiple: true, hidden: true })
    const clean = n => n.replace(/[^\w .()\-]/g, '_').slice(-80)
    const drop = el('div', { class: 'drop', onclick: () => pick.click() }, '⬆️ Tap / seret gambar ke sini untuk upload (png, jpg, webp, gif · maks 15 MB)')
    let replaceName = null
    const replacer = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true })

    async function send(file, name, overwrite) {
        try { await upload(`/api/images/upload?name=${encodeURIComponent(name)}&overwrite=${overwrite ? 1 : 0}`, file); toast('✅ ' + name, 'ok') }
        catch (e) {
            if (e.status === 409 && await confirmBox(`"${name}" sudah ada. Timpa?`, 'Timpa')) return send(file, name, true)
            if (e.status !== 409) toast(e.message, 'err')
        }
    }
    pick.addEventListener('change', async () => { for (const f of pick.files) await send(f, clean(f.name), false); pick.value = ''; load() })
    replacer.addEventListener('change', async () => { if (replacer.files[0]) await send(replacer.files[0], replaceName, true); replacer.value = ''; load() })
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over') })
    drop.addEventListener('dragleave', () => drop.classList.remove('over'))
    drop.addEventListener('drop', async e => { e.preventDefault(); drop.classList.remove('over'); for (const f of e.dataTransfer.files) await send(f, clean(f.name), false); load() })

    async function load() {
        const { items } = await api('/images')
        const t = Date.now()
        grid.replaceChildren(...items.map(it => {
            const url = `/api/images/file?name=${encodeURIComponent(it.name)}&t=${Math.round(it.mtime)}`
            return el('div', { class: 'img' },
                el('div', { class: 'pic', onclick: () => openModal([el('h3', {}, it.name), el('img', { class: 'big', src: url }), el('div', { class: 'row', style: 'margin-top:12px' }, el('span', { class: 'spacer' }), el('button', { class: 'btn', onclick: closeModal }, 'Tutup'))], true) },
                    el('img', { src: url, loading: 'lazy', alt: it.name })),
                el('div', { class: 'meta' }, el('b', {}, it.name), el('span', { class: 'muted' }, fmtBytes(it.size) + ' · ' + fmtDate(it.mtime))),
                el('div', { class: 'acts' },
                    el('button', { class: 'btn sm', title: 'Ganti isi (nama tetap)', onclick: () => { replaceName = it.name; replacer.click() } }, '🔁 Ganti'),
                    el('a', { class: 'btn sm', href: url + '&dl=1' }, '⬇'),
                    el('button', { class: 'btn sm', onclick: async () => { const n = await promptBox('Nama baru', it.name); if (n && n !== it.name) { await api('/images/rename', { method: 'POST', body: { from: it.name, to: n } }); load() } } }, '✏️'),
                    el('button', { class: 'btn sm danger', onclick: async () => { if (await confirmBox(`Hapus ${it.name}? Fitur bot yang memakainya bisa error.`, 'Hapus')) { await api('/images/delete', { method: 'POST', body: { name: it.name } }); load() } } }, '🗑'))
            )
        }))
        if (!items.length) grid.replaceChildren(el('p', { class: 'muted' }, 'Belum ada gambar.'))
    }
    box.append(el('div', { class: 'top' }, el('h2', {}, '🖼️ Gambar bot'), el('span', { class: 'muted small' }, 'assets/image/')), drop, pick, replacer,
        el('p', { class: 'muted small' }, 'Tip: tombol 🔁 Ganti mempertahankan nama file, jadi fitur bot yang memakainya langsung ikut berubah. Format file pengganti harus sama dengan nama file (png ↔ png).'), grid)
    load()
}

// ------------------------------------------------------------ files
views.files = async box => {
    let cwd = ''
    const crumbs = el('div', { class: 'crumbs' })
    const listBox = el('div', { class: 'flist' })
    const progBox = el('div')
    const pick = el('input', { type: 'file', multiple: true, hidden: true })

    const join = (a, b) => a ? a + '/' + b : b
    const dlUrl = p => '/api/fs/download?path=' + encodeURIComponent(p)

    async function sendOne(file, overwrite) {
        const bar = el('i'), line = el('div', {}, el('span', { class: 'small' }, file.name), el('div', { class: 'prog' }, bar))
        progBox.append(line)
        try {
            await upload(`/api/fs/upload?dir=${encodeURIComponent(cwd)}&name=${encodeURIComponent(file.name)}&overwrite=${overwrite ? 1 : 0}`, file, f => bar.style.width = Math.round(f * 100) + '%')
            toast('✅ ' + file.name, 'ok')
        } catch (e) {
            if (e.status === 409 && await confirmBox(`"${file.name}" sudah ada. Timpa?`, 'Timpa')) { line.remove(); return sendOne(file, true) }
            if (e.status !== 409) toast(file.name + ': ' + e.message, 'err')
        }
        line.remove()
    }
    pick.addEventListener('change', async () => { for (const f of pick.files) await sendOne(f, false); pick.value = ''; load(cwd) })

    async function edit(p) {
        const { text } = await api('/fs/read?path=' + encodeURIComponent(p))
        const ta = el('textarea', { class: 'code', spellcheck: 'false' }, text)
        openModal([el('h3', {}, '✏️ ' + p), el('p', { class: 'muted small' }, 'File .js dicek syntax-nya sebelum disimpan.'), ta,
            el('div', { class: 'row', style: 'margin-top:12px' }, el('span', { class: 'spacer' }),
                el('button', { class: 'btn', onclick: closeModal }, 'Tutup'),
                el('button', { class: 'btn primary', onclick: async () => { await api('/fs/write', { method: 'PUT', body: { path: p, text: ta.value } }); toast('✅ Tersimpan', 'ok'); closeModal() } }, '💾 Simpan'))], true)
    }

    async function load(p) {
        let r
        try { r = await api('/fs/list?path=' + encodeURIComponent(p)) } catch { return }
        cwd = r.path === '.' ? '' : r.path
        const parts = cwd ? cwd.split('/') : []
        crumbs.replaceChildren(el('button', { onclick: () => load('') }, '🏠 root'), ...parts.flatMap((seg, i) => [el('span', { class: 'muted' }, '/'), el('button', { onclick: () => load(parts.slice(0, i + 1).join('/')) }, seg)]))
        listBox.replaceChildren(...r.items.map(it => {
            const full = join(cwd, it.name)
            const acts = el('div', { class: 'acts' })
            if (!it.dir) acts.append(el('a', { class: 'btn sm', href: dlUrl(full), title: 'Unduh' }, '⬇'))
            if (it.text) acts.append(el('button', { class: 'btn sm', title: 'Edit', onclick: () => edit(full) }, '✏️'))
            if (it.zip) acts.append(el('button', { class: 'btn sm', title: 'Ekstrak zip', onclick: async () => {
                if (!await confirmBox(`Ekstrak ${it.name} ke folder ini? File yang sama akan ditimpa.`, 'Ekstrak')) return
                const r2 = await api('/fs/unzip', { method: 'POST', body: { path: full } }); toast(`✅ ${r2.files} file diekstrak`, 'ok'); load(cwd)
            } }, '📦'))
            if (!it.protected) {
                acts.append(el('button', { class: 'btn sm', title: 'Ganti nama', onclick: async () => { const n = await promptBox('Nama baru', it.name); if (n && n !== it.name) { await api('/fs/rename', { method: 'POST', body: { from: full, to: join(cwd, n) } }); load(cwd) } } }, '✂️'),
                    el('button', { class: 'btn sm danger', title: 'Hapus', onclick: async () => { if (await confirmBox(`Hapus ${it.dir ? 'folder' : 'file'} "${it.name}"${it.dir ? ' beserta isinya' : ''}?`, 'Hapus')) { await api('/fs/delete', { method: 'POST', body: { path: full } }); load(cwd) } } }, '🗑'))
            }
            return el('div', { class: 'it' },
                el('span', {}, it.dir ? '📁' : '📄'),
                el('div', { class: 'nm' + (it.dir ? ' dir' : ''), onclick: () => it.dir ? load(full) : (it.text ? edit(full) : null) }, it.name),
                el('span', { class: 'sz' }, it.dir ? '' : fmtBytes(it.size)), acts)
        }))
        if (!r.items.length) listBox.replaceChildren(el('p', { class: 'muted' }, 'Folder kosong.'))
    }
    box.append(el('div', { class: 'top' }, el('h2', {}, '📁 File manager'), el('div', { class: 'row' },
        el('button', { class: 'btn', onclick: async () => { const n = await promptBox('Nama folder baru'); if (n) { await api('/fs/mkdir', { method: 'POST', body: { path: join(cwd, n) } }); load(cwd) } } }, '➕ Folder'),
        el('button', { class: 'btn primary', onclick: () => pick.click() }, '⬆️ Upload'))), pick,
        el('div', { class: 'card' }, crumbs, progBox, listBox),
        el('p', { class: 'muted small' }, 'Upload ke plugins/<folder>/ untuk menambah fitur baru (plugin terdeteksi otomatis). Zip bisa diekstrak langsung dengan tombol 📦. Folder node_modules, .git, dan sessions disembunyikan demi keamanan.'))
    load('')
}

// ------------------------------------------------------------ update
views.update = box => {
    const info = el('div', {}, el('p', { class: 'muted' }, 'Tekan "Cek update" untuk melihat versi terbaru di GitHub.'))
    const log = el('pre', { class: 'log hidden' })
    const optCfg = el('input', { type: 'checkbox' }), optPkg = el('input', { type: 'checkbox' })
    let polling = null

    async function check() {
        info.replaceChildren(el('p', { class: 'muted' }, '⏳ Memeriksa GitHub...'))
        try {
            const r = await api('/update/check', { quiet: true })
            info.replaceChildren(
                el('div', { class: 'grid' },
                    el('div', { class: 'stat' }, el('div', { class: 'k' }, 'Versi terpasang'), el('div', { class: 'v' }, r.local)),
                    el('div', { class: 'stat' }, el('div', { class: 'k' }, 'Versi di GitHub'), el('div', { class: 'v' }, r.remote || '?')),
                    el('div', { class: 'stat' }, el('div', { class: 'k' }, 'Repo'), el('div', { class: 'v', style: 'font-size:.95rem' }, `${r.repo}@${r.branch}`))),
                el('p', {}, r.hasUpdate ? el('span', { class: 'badge err' }, '🔔 Ada update') : el('span', { class: 'badge ok' }, '✅ Sudah terbaru (versi sama)')),
                r.commit && el('p', { class: 'small muted' }, `Commit terakhir ${r.commit.sha} oleh ${r.commit.author || '?'} · ${fmtDate(r.commit.date)} — ${r.commit.message}`),
                r.downloaded && el('p', { class: 'small muted' }, '📂 Ada hasil download di System/Script-Downloader/ (siap diterapkan).'))
        } catch (e) { info.replaceChildren(el('p', { style: 'color:var(--err)' }, e.message)) }
    }
    async function run(path, body) {
        log.classList.remove('hidden'); log.textContent = ''
        try { await api(path, { method: 'POST', body }) } catch { return }
        clearInterval(polling)
        const tick = async () => {
            const j = await api('/job', { quiet: true }).catch(() => null)
            if (!j) return
            log.textContent = j.lines.join('\n'); log.scrollTop = log.scrollHeight
            if (j.status !== 'running') {
                clearInterval(polling)
                if (j.status === 'done') { toast('✅ Selesai', 'ok'); if (j.type === 'download') check() }
                else toast('Proses gagal, lihat log.', 'err')
            }
        }
        polling = setInterval(tick, 1000); tick()
    }
    box.append(el('div', { class: 'top' }, el('h2', {}, '⬆️ Update dari GitHub'), el('button', { class: 'btn', onclick: check }, '🔍 Cek update')),
        el('div', { class: 'card' }, info),
        el('div', { class: 'card' }, el('h3', {}, 'Langkah update'),
            el('p', { class: 'muted small' }, '1) Download dari GitHub → 2) Terapkan → 3) Restart bot. File lama yang tertimpa otomatis dibackup ke System/Backup/. database, sessions, dan .env tidak pernah disentuh.'),
            el('div', { class: 'row' },
                el('button', { class: 'btn primary', onclick: () => run('/update/download') }, '📥 1. Download'),
                el('button', { class: 'btn primary', onclick: async () => { if (await confirmBox('Terapkan hasil download ke bot? File yang berbeda akan ditimpa (backup dibuat otomatis).', 'Terapkan')) run('/update/apply', { config: optCfg.checked, packageJson: optPkg.checked }) } }, '🚀 2. Terapkan'),
                el('button', { class: 'btn danger', onclick: restartBot }, '🔄 3. Restart')),
            el('div', { style: 'margin-top:12px' },
                el('label', { class: 'small row' }, optCfg, 'Ikut timpa config.js (default: config kamu dipertahankan)'),
                el('label', { class: 'small row' }, optPkg, 'Ikut timpa package.json (default: tidak; jalankan npm install manual bila dependensi berubah)')),
            log))
}

// ------------------------------------------------------------ akun
views.account = box => {
    const old = el('input', { type: 'password', autocomplete: 'current-password' })
    const user = el('input', { type: 'text', value: me.user || '', autocomplete: 'username' })
    const p1 = el('input', { type: 'password', autocomplete: 'new-password' })
    const p2 = el('input', { type: 'password', autocomplete: 'new-password' })
    box.append(el('div', { class: 'top' }, el('h2', {}, '👤 Akun panel')),
        el('div', { class: 'card', style: 'max-width:440px' },
            el('label', { class: 'f' }, el('span', {}, 'Password lama'), old),
            el('label', { class: 'f' }, el('span', {}, 'Username'), user),
            el('label', { class: 'f' }, el('span', {}, 'Password baru (min. 8 karakter)'), p1),
            el('label', { class: 'f' }, el('span', {}, 'Ulangi password baru'), p2),
            el('button', { class: 'btn primary', onclick: async () => {
                if (p1.value !== p2.value) return toast('Konfirmasi password tidak sama.', 'err')
                await api('/account', { method: 'POST', body: { oldPassword: old.value, username: user.value.trim(), password: p1.value } })
                toast('✅ Akun diperbarui, silakan login ulang.', 'ok'); setTimeout(boot, 800)
            } }, 'Simpan akun'),
            el('p', { class: 'muted small' }, 'Lupa password? Ketik .konfirm username, password baru di WhatsApp.')))
}

window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (me && me.auth && views[h] && h !== current) go(h) })
boot()
})()
