(() => {
'use strict'

// ------------------------------------------------------------ Full-SVG Icon Factory
const SVG_NS = 'http://www.w3.org/2000/svg'
const ICONS = {
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M8 4h8"/><circle cx="9.5" cy="13.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="14.5" cy="13.5" r="1.2" fill="currentColor" stroke="none"/><path d="M9.5 17h5"/>',
    dash: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/>',
    config: '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2" fill="var(--bg)"/><circle cx="16" cy="12" r="2" fill="var(--bg)"/><circle cx="11" cy="18" r="2" fill="var(--bg)"/>',
    images: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5-4 4-3-3-6 6"/>',
    files: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
    update: '<path d="M12 16V4m0 0-4 4m4-4 4 4"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
    account: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    logout: '<path d="M10 17l5-5-5-5M15 12H3"/><path d="M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/>',
    restart: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>',
    trendUp: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
    trendDown: '<path d="m22 17-8.5-8.5-5 5L2 7"/><path d="M16 17h6v-6"/>',
    arrowUpRight: '<path d="M7 17 17 7M8 7h9v9"/>',
    arrowDownLeft: '<path d="M17 7 7 17M16 17H7V8"/>',
    chartArea: '<path d="M3 3v18h18"/><path d="M6 15c2.5-4 4.5-4 6.5-1s4-4 6.5-7"/>',
    chartBar: '<path d="M3 3v18h18"/><rect x="7" y="10" width="3" height="8" rx="1.5"/><rect x="12" y="6" width="3" height="12" rx="1.5"/><rect x="17" y="13" width="3" height="5" rx="1.5"/>',
    terminal: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m7 10 3 2.5L7 15M12 15h5"/>',
    send: '<path d="M22 2 11 13"/><path d="m22 2-7 20-4-9-9-4 20-7z"/>',
    activity: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
    play: '<polygon points="6 4 20 12 6 20 6 4"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1.5"/><rect x="14" y="4" width="4" height="16" rx="1.5"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    check: '<path d="m5 12 5 5L20 7"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
    code: '<path d="m8 18-6-6 6-6M16 6l6 6-6 6"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
    upload: '<path d="M12 16V4m0 0-4 4m4-4 4 4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
    download: '<path d="M12 4v12m0 0-4-4m4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2.5"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14 21 3"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>',
    moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>',
    chevronRight: '<path d="m9 18 6-6-6-6"/>',
    home: '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V10z"/><path d="M9 22V12h6v10"/>',
    net: '<path d="M7 4v16m0 0-4-4m4 4 4-4"/><path d="M17 20V4m0 0-4 4m4-4 4 4"/>',
    ram: '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 7V4M12 7V4M17 7V4M7 17v3M12 17v3M17 17v3M7 11h2M11 11h2M15 11h2"/>',
    rom: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/><path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/>'
}

function svgIcon(name, size = 18, cls = '') {
    const svg = document.createElementNS(SVG_NS, 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('width', String(size))
    svg.setAttribute('height', String(size))
    svg.setAttribute('fill', 'none')
    svg.setAttribute('stroke', 'currentColor')
    svg.setAttribute('stroke-width', '2')
    svg.setAttribute('stroke-linecap', 'round')
    svg.setAttribute('stroke-linejoin', 'round')
    svg.setAttribute('class', 'ico' + (cls ? ' ' + cls : ''))
    svg.innerHTML = ICONS[name] || '<circle cx="12" cy="12" r="9"/>'
    return svg
}

// ------------------------------------------------------------ DOM & Format Helpers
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

const pad2 = n => String(n).padStart(2, '0')
const fmtBytes = b => b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : b < 1073741824 ? (b / 1048576).toFixed(1) + ' MB' : (b / 1073741824).toFixed(2) + ' GB'
const fmtRate = b => fmtBytes(Math.max(0, b || 0)) + '/s'
const fmtDur = s => { const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return [d && d + 'h', h && h + 'j', m + 'm'].filter(Boolean).join(' ') || '0m' }
const fmtDate = t => t ? new Date(t).toLocaleString('id-ID') : '-'
const fmtTime = t => t ? new Date(t).toLocaleTimeString('id-ID', { hour12: false }) : '--:--:--'
const fmtShortTime = t => t ? new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) : ''
const fmtDayDMY = t => {
    if (!t) return ''
    const d = new Date(t)
    return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`
}
const fmtHourHM = t => {
    if (!t) return ''
    const d = new Date(t)
    return `${pad2(d.getHours())}:00`
}

function toast(msg, type = '') {
    const ic = type === 'ok' ? 'check' : type === 'err' ? 'alert' : 'activity'
    const t = el('div', { class: 'toast ' + type }, svgIcon(ic, 17), el('span', {}, msg))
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
    openModal([
        el('p', {}, msg),
        el('div', { class: 'row' },
            el('span', { class: 'spacer' }),
            el('button', { class: 'btn', onclick: () => { closeModal(); res(false) } }, 'Batal'),
            el('button', { class: 'btn primary', onclick: () => { closeModal(); res(true) } }, svgIcon('check', 16), okText)
        )
    ])
})

const promptBox = (title, value = '') => new Promise(res => {
    const inp = el('input', { type: 'text', value })
    const done = v => { closeModal(); res(v) }
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') done(inp.value.trim()) })
    openModal([
        el('h3', {}, title),
        inp,
        el('div', { class: 'row', style: 'margin-top:12px' },
            el('span', { class: 'spacer' }),
            el('button', { class: 'btn', onclick: () => done(null) }, 'Batal'),
            el('button', { class: 'btn primary', onclick: () => done(inp.value.trim()) }, svgIcon('check', 16), 'OK')
        )
    ])
    setTimeout(() => { inp.focus(); inp.select() }, 30)
})

// ------------------------------------------------------------ Theme & Shell (Menu Button Atas Kiri Pojok)
const app = document.getElementById('app')
let me = null
let timer = null
let theme = localStorage.getItem('hp_theme') || 'dark'
document.documentElement.setAttribute('data-theme', theme)

const NAV = [
    ['dash', 'dash', 'Dashboard'],
    ['config', 'config', 'Config Bot'],
    ['images', 'images', 'Gambar'],
    ['files', 'files', 'File Manager'],
    ['update', 'update', 'Update'],
    ['account', 'account', 'Akun']
]
const views = {}
let current = 'dash'
let shellEl = null
let menuBtnIconHost = null
let crumbTitleEl = null
let topStatusPill = null

function isMobile() { return window.innerWidth <= 860 }

function syncMenuButtonIcon() {
    if (!shellEl || !menuBtnIconHost) return
    const open = isMobile() ? shellEl.classList.contains('drawer-open') : !shellEl.classList.contains('side-collapsed')
    menuBtnIconHost.replaceChildren(svgIcon(isMobile() && open ? 'x' : 'menu', 20))
}

function toggleMenu() {
    if (!shellEl) return
    if (isMobile()) {
        shellEl.classList.toggle('drawer-open')
    } else {
        const collapsed = shellEl.classList.toggle('side-collapsed')
        localStorage.setItem('hp_side_collapsed', collapsed ? '1' : '0')
    }
    syncMenuButtonIcon()
}

function closeMobileDrawer() {
    if (shellEl && shellEl.classList.contains('drawer-open')) {
        shellEl.classList.remove('drawer-open')
        syncMenuButtonIcon()
    }
}

function go(name) {
    current = name
    clearInterval(timer)
    location.hash = name
    app.querySelectorAll('.nav button').forEach(b => b.classList.toggle('on', b.dataset.k === name))
    const found = NAV.find(x => x[0] === name)
    if (crumbTitleEl && found) crumbTitleEl.textContent = found[2]
    closeMobileDrawer()
    const box = document.getElementById('view')
    box.replaceChildren()
    views[name](box)
}

function renderShell() {
    menuBtnIconHost = el('span', { style: 'display:inline-flex' }, svgIcon('menu', 20))
    crumbTitleEl = el('span', {}, 'Dashboard')
    topStatusPill = el('span', { class: 'live-pill' }, el('span', { class: 'pulse-dot' }), 'Memuat...')

    const themeIconHost = el('span', { style: 'display:inline-flex' }, svgIcon(theme === 'dark' ? 'sun' : 'moon', 17))
    const toggleTheme = () => {
        theme = theme === 'dark' ? 'light' : 'dark'
        localStorage.setItem('hp_theme', theme)
        document.documentElement.setAttribute('data-theme', theme)
        themeIconHost.replaceChildren(svgIcon(theme === 'dark' ? 'sun' : 'moon', 17))
    }

    const topbar = el('header', { class: 'topbar' },
        el('button', {
            id: 'menu-btn',
            class: 'menu-btn',
            title: 'Menu Navigasi',
            'aria-label': 'Menu Navigasi',
            onclick: toggleMenu
        }, menuBtnIconHost),
        el('div', { class: 'top-brand' },
            el('div', { class: 'logo-box' }, svgIcon('bot', 19)),
            el('span', {}, 'Harps-MD')
        ),
        el('div', { class: 'top-crumb' }, svgIcon('chevronRight', 15), crumbTitleEl),
        el('div', { class: 'top-right' },
            topStatusPill,
            el('button', { class: 'menu-btn', title: 'Ganti Tema', onclick: toggleTheme }, themeIconHost)
        )
    )

    const side = el('aside', { class: 'side' },
        el('nav', { class: 'nav' }, NAV.map(([k, ic, title]) =>
            el('button', { 'data-k': k, title, onclick: () => go(k) },
                svgIcon(ic, 18),
                el('span', { class: 'nav-lbl' }, title)
            )
        )),
        el('div', { class: 'side-foot' },
            el('button', {
                class: 'btn sm danger',
                style: 'width:100%',
                title: 'Keluar',
                onclick: async () => { await api('/logout', { method: 'POST' }); boot() }
            }, svgIcon('logout', 16), el('span', { class: 'nav-lbl' }, 'Keluar'))
        )
    )

    shellEl = el('div', { class: 'shell' },
        side,
        el('div', { class: 'backdrop', onclick: closeMobileDrawer }),
        el('main', { class: 'main', id: 'view' })
    )

    if (!isMobile() && localStorage.getItem('hp_side_collapsed') === '1') {
        shellEl.classList.add('side-collapsed')
    }

    app.replaceChildren(topbar, shellEl)
    syncMenuButtonIcon()

    const h = location.hash.slice(1)
    go(views[h] ? h : 'dash')
}

window.addEventListener('resize', syncMenuButtonIcon)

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
        el('div', { class: 'row', style: 'margin-bottom:14px' },
            el('div', { class: 'logo-box', style: 'width:40px;height:40px;border-radius:12px;background:var(--tx-soft);color:var(--accent);display:flex;align-items:center;justify-content:center' }, svgIcon('bot', 22)),
            el('div', {}, el('h2', { style: 'margin:0' }, 'Harps-MD Panel'), el('span', { class: 'muted small' }, 'Control & Trafic Simple'))
        ),
        hasCreds ? el('p', { class: 'muted small' }, 'Masuk untuk mengatur dan memantau bot.')
            : el('p', { class: 'small' }, 'Akun belum dibuat. Ketik di WhatsApp (chat pribadi ke bot): ', el('code', {}, '.konfirm username, password')),
        el('label', { class: 'f' }, u),
        el('label', { class: 'f' }, p),
        msg,
        el('button', { class: 'btn primary', style: 'width:100%', onclick: submit, disabled: !hasCreds }, svgIcon('account', 17), 'Masuk')
    )))
}

async function boot() {
    clearInterval(timer)
    try {
        me = await api('/me', { quiet: true })
        me.auth ? renderShell() : renderLogin(me.hasCreds)
    } catch { app.replaceChildren(el('p', { style: 'padding:20px' }, 'Panel tidak bisa dihubungi.')) }
}
onUnauth = () => { toast('Sesi berakhir, silakan login lagi.', 'err'); boot() }

// ------------------------------------------------------------ Smooth Fluid Trafic Simple Chart Builder
function formatAxisLabel(bucket, timeframe) {
    if (timeframe === '28d') return bucket.label || fmtDayDMY(bucket.ts)
    if (timeframe === '24h') return bucket.label || fmtHourHM(bucket.ts)
    return fmtShortTime(bucket.ts)
}

function formatTooltipTitle(bucket, timeframe) {
    if (timeframe === '28d') return 'Tanggal · ' + (bucket.label || fmtDayDMY(bucket.ts))
    if (timeframe === '24h') return `${fmtDayDMY(bucket.ts)} · ${bucket.label || fmtHourHM(bucket.ts)}`
    return 'Waktu · ' + fmtTime(bucket.ts)
}

function renderTraficChartSVG(svgEl, scrollEl, tipEl, series, opts, animate = false) {
    const outerW = Math.max(320, scrollEl.clientWidth || 360)
    const minW = opts.timeframe === '28d' ? 1480 : opts.timeframe === '24h' ? 860 : outerW
    const W = Math.max(outerW, minW)
    const H = window.innerWidth <= 600 ? 325 : 350

    const padL = 46
    const padR = 24
    const padT = 30
    const padB = 38
    const plotW = W - padL - padR
    const plotH = H - padT - padB
    const n = series.length

    svgEl.classList.toggle('anim-enter', !!animate)
    svgEl.style.width = W + 'px'
    svgEl.style.height = H + 'px'
    svgEl.setAttribute('viewBox', `0 0 ${W} ${H}`)
    while (svgEl.firstChild) svgEl.removeChild(svgEl.firstChild)

    const ns = (tag, attrs) => {
        const node = document.createElementNS(SVG_NS, tag)
        for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, String(v))
        return node
    }

    // Soft Gradients & Glow Filter
    const defs = ns('defs')

    const barTxGrad = ns('linearGradient', { id: 'barTxGrad', x1: '0', y1: '0', x2: '0', y2: '1' })
    barTxGrad.append(
        ns('stop', { offset: '0%', 'stop-color': '#38bdf8', 'stop-opacity': '0.95' }),
        ns('stop', { offset: '100%', 'stop-color': '#0284c7', 'stop-opacity': '0.28' })
    )
    const barRxGrad = ns('linearGradient', { id: 'barRxGrad', x1: '0', y1: '0', x2: '0', y2: '1' })
    barRxGrad.append(
        ns('stop', { offset: '0%', 'stop-color': '#34d399', 'stop-opacity': '0.95' }),
        ns('stop', { offset: '100%', 'stop-color': '#059669', 'stop-opacity': '0.28' })
    )

    const areaTxGrad = ns('linearGradient', { id: 'areaTxGrad', x1: '0', y1: '0', x2: '0', y2: '1' })
    areaTxGrad.append(
        ns('stop', { offset: '0%', 'stop-color': '#38bdf8', 'stop-opacity': '0.32' }),
        ns('stop', { offset: '100%', 'stop-color': '#38bdf8', 'stop-opacity': '0.01' })
    )
    const areaRxGrad = ns('linearGradient', { id: 'areaRxGrad', x1: '0', y1: '0', x2: '0', y2: '1' })
    areaRxGrad.append(
        ns('stop', { offset: '0%', 'stop-color': '#10b981', 'stop-opacity': '0.32' }),
        ns('stop', { offset: '100%', 'stop-color': '#10b981', 'stop-opacity': '0.01' })
    )

    defs.append(barTxGrad, barRxGrad, areaTxGrad, areaRxGrad)
    svgEl.append(defs)

    if (!n) return

    let maxVal = 4
    for (const b of series) {
        if (opts.showTx) maxVal = Math.max(maxVal, b.tx || 0)
        if (opts.showRx) maxVal = Math.max(maxVal, b.rx || 0)
    }
    maxVal = Math.ceil(maxVal * 1.2)
    if (maxVal < 4) maxVal = 4

    const isBar = opts.chartType === 'bar'
    const slotW = plotW / Math.max(1, n)
    const xAt = i => isBar
        ? padL + slotW * (i + 0.5)
        : padL + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW)
    const yAt = v => padT + plotH - (Math.max(0, v) / maxVal) * plotH

    // Ultra-soft Horizontal Gridlines
    const steps = 4
    for (let s = 0; s <= steps; s++) {
        const val = Math.round((maxVal / steps) * s)
        const y = yAt(val)
        svgEl.append(ns('line', {
            x1: padL, y1: y.toFixed(1), x2: W - padR, y2: y.toFixed(1),
            stroke: 'rgba(148, 163, 184, 0.13)', 'stroke-width': '1',
            'stroke-dasharray': s === 0 ? 'none' : '3 5'
        }))
        const lbl = ns('text', {
            x: padL - 10, y: (y + 4).toFixed(1),
            fill: '#7d8ca8', 'font-size': '11.5', 'font-weight': '600', 'text-anchor': 'end',
            'font-family': '"JetBrains Mono", ui-monospace, monospace'
        })
        lbl.textContent = String(val)
        svgEl.append(lbl)
    }

    // X-Axis Labels
    if (opts.timeframe === '28d' || opts.timeframe === '24h') {
        const stepIdx = 2
        for (let i = 0; i < n; i++) {
            const isLast = i === n - 1
            if (i % stepIdx !== 0 && !isLast) continue
            const x = xAt(i)
            const lbl = ns('text', {
                x: x.toFixed(1), y: H - 11,
                fill: isLast ? '#eef2fa' : '#7d8ca8',
                'font-size': '11.5',
                'font-weight': isLast ? '700' : '500',
                'text-anchor': 'middle',
                'font-family': '"JetBrains Mono", ui-monospace, monospace'
            })
            lbl.textContent = formatAxisLabel(series[i], opts.timeframe)
            svgEl.append(lbl)
        }
    } else {
        const tickCount = Math.min(6, n)
        for (let t = 0; t < tickCount; t++) {
            const idx = Math.round((t / Math.max(1, tickCount - 1)) * (n - 1))
            const x = xAt(idx)
            const lbl = ns('text', {
                x: x.toFixed(1), y: H - 11,
                fill: '#7d8ca8', 'font-size': '11.5', 'font-weight': '500',
                'text-anchor': t === 0 ? 'start' : t === tickCount - 1 ? 'end' : 'middle',
                'font-family': '"JetBrains Mono", ui-monospace, monospace'
            })
            lbl.textContent = formatAxisLabel(series[idx], opts.timeframe)
            svgEl.append(lbl)
        }
    }

    // Smooth Catmull-Rom curve
    const buildSmoothPath = pts => {
        if (!pts.length) return ''
        if (pts.length === 1) return `M ${pts[0][0]} ${pts[0][1]}`
        let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`
        for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[Math.max(0, i - 1)]
            const p1 = pts[i]
            const p2 = pts[i + 1]
            const p3 = pts[Math.min(pts.length - 1, i + 2)]
            const cp1x = p1[0] + (p2[0] - p0[0]) / 6
            const cp1y = p1[1] + (p2[1] - p0[1]) / 6
            const cp2x = p2[0] - (p3[0] - p1[0]) / 6
            const cp2y = p2[1] - (p3[1] - p1[1]) / 6
            d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`
        }
        return d
    }

    if (isBar) {
        const both = opts.showRx && opts.showTx
        const barW = Math.max(6, Math.min(20, slotW * (both ? 0.34 : 0.52)))
        const radius = Math.min(7, barW / 2)
        const baseY = padT + plotH

        for (let i = 0; i < n; i++) {
            const b = series[i]
            const cx = xAt(i)
            const delayMs = Math.min(240, i * 8)

            if (opts.showRx) {
                const bx = both ? cx - barW - 2 : cx - barW / 2
                const val = b.rx || 0
                const topY = yAt(val)
                const h = Math.max(val > 0 ? 6 : 4, baseY - topY)
                // Soft track slot so 0 values still look rhythmic & balanced
                svgEl.append(ns('rect', {
                    x: bx.toFixed(1), y: padT,
                    width: barW.toFixed(1), height: plotH,
                    fill: 'rgba(148, 163, 184, 0.03)', rx: String(radius)
                }))
                svgEl.append(ns('rect', {
                    class: 'bar-shape',
                    style: `animation-delay:${delayMs}ms`,
                    x: bx.toFixed(1), y: (baseY - h).toFixed(1),
                    width: barW.toFixed(1), height: h.toFixed(1),
                    fill: val > 0 ? 'url(#barRxGrad)' : 'rgba(148, 163, 184, 0.14)',
                    rx: String(radius)
                }))
                if (val > 0 && slotW >= 22) {
                    const numLbl = ns('text', {
                        x: (bx + barW / 2).toFixed(1), y: (baseY - h - 6).toFixed(1),
                        fill: '#34d399', 'font-size': '10.5', 'font-weight': '700',
                        'text-anchor': 'middle', 'font-family': '"JetBrains Mono", monospace'
                    })
                    numLbl.textContent = String(val)
                    svgEl.append(numLbl)
                }
            }

            if (opts.showTx) {
                const bx = both ? cx + 2 : cx - barW / 2
                const val = b.tx || 0
                const topY = yAt(val)
                const h = Math.max(val > 0 ? 6 : 4, baseY - topY)
                svgEl.append(ns('rect', {
                    x: bx.toFixed(1), y: padT,
                    width: barW.toFixed(1), height: plotH,
                    fill: 'rgba(148, 163, 184, 0.03)', rx: String(radius)
                }))
                svgEl.append(ns('rect', {
                    class: 'bar-shape',
                    style: `animation-delay:${delayMs + 25}ms`,
                    x: bx.toFixed(1), y: (baseY - h).toFixed(1),
                    width: barW.toFixed(1), height: h.toFixed(1),
                    fill: val > 0 ? 'url(#barTxGrad)' : 'rgba(148, 163, 184, 0.14)',
                    rx: String(radius)
                }))
                if (val > 0 && slotW >= 22) {
                    const numLbl = ns('text', {
                        x: (bx + barW / 2).toFixed(1), y: (baseY - h - 6).toFixed(1),
                        fill: '#7dd3fc', 'font-size': '10.5', 'font-weight': '700',
                        'text-anchor': 'middle', 'font-family': '"JetBrains Mono", monospace'
                    })
                    numLbl.textContent = String(val)
                    svgEl.append(numLbl)
                }
            }
        }
    } else {
        const drawAreaSeries = (key, strokeCol, gradId) => {
            const pts = series.map((b, i) => [xAt(i), yAt(b[key] || 0)])
            const lineD = buildSmoothPath(pts)
            const baseY = (padT + plotH).toFixed(1)
            const areaD = `${lineD} L ${pts[pts.length - 1][0].toFixed(1)} ${baseY} L ${pts[0][0].toFixed(1)} ${baseY} Z`
            svgEl.append(ns('path', { d: areaD, fill: `url(#${gradId})` }))
            svgEl.append(ns('path', {
                d: lineD, fill: 'none', stroke: strokeCol,
                'stroke-width': '2.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round'
            }))
            if (opts.timeframe !== '5m') {
                for (let i = 0; i < pts.length; i++) {
                    if ((series[i][key] || 0) > 0 || i === pts.length - 1) {
                        svgEl.append(ns('circle', {
                            cx: pts[i][0].toFixed(1), cy: pts[i][1].toFixed(1),
                            r: i === pts.length - 1 ? '4.8' : '3.4',
                            fill: strokeCol, stroke: '#090d16', 'stroke-width': '1.8'
                        }))
                    }
                }
            } else {
                const last = pts[pts.length - 1]
                svgEl.append(ns('circle', { cx: last[0].toFixed(1), cy: last[1].toFixed(1), r: '8', fill: strokeCol, opacity: '0.22' }))
                svgEl.append(ns('circle', { cx: last[0].toFixed(1), cy: last[1].toFixed(1), r: '4', fill: strokeCol, stroke: '#090d16', 'stroke-width': '1.8' }))
            }
        }
        if (opts.showRx) drawAreaSeries('rx', '#10b981', 'areaRxGrad')
        if (opts.showTx) drawAreaSeries('tx', '#38bdf8', 'areaTxGrad')
    }

    // Soft Hover Highlight Band + Crosshair
    const hoverBand = ns('rect', {
        x: 0, y: padT, width: Math.max(18, slotW * 0.86).toFixed(1), height: plotH,
        fill: 'rgba(56, 189, 248, 0.06)', rx: '8', visibility: 'hidden'
    })
    const crossLine = ns('line', {
        x1: 0, y1: padT, x2: 0, y2: padT + plotH,
        stroke: 'rgba(148, 163, 184, 0.45)', 'stroke-width': '1.2', 'stroke-dasharray': '3 3', visibility: 'hidden'
    })
    const dotTx = ns('circle', { r: '5.5', fill: '#38bdf8', stroke: '#090d16', 'stroke-width': '2', visibility: 'hidden' })
    const dotRx = ns('circle', { r: '5.5', fill: '#10b981', stroke: '#090d16', 'stroke-width': '2', visibility: 'hidden' })
    svgEl.append(hoverBand, crossLine, dotTx, dotRx)

    const onMove = clientX => {
        const rect = svgEl.getBoundingClientRect()
        if (!rect.width) return
        const svgX = ((clientX - rect.left) / rect.width) * W
        let idx
        if (isBar) {
            idx = Math.floor((svgX - padL) / slotW)
        } else {
            const ratio = (svgX - padL) / Math.max(1, plotW)
            idx = Math.round(ratio * (n - 1))
        }
        idx = Math.max(0, Math.min(n - 1, idx))
        const b = series[idx]
        const cx = xAt(idx)
        const bandW = Math.max(18, slotW * 0.86)

        hoverBand.setAttribute('x', (cx - bandW / 2).toFixed(1))
        hoverBand.setAttribute('visibility', 'visible')
        crossLine.setAttribute('x1', cx.toFixed(1))
        crossLine.setAttribute('x2', cx.toFixed(1))
        crossLine.setAttribute('visibility', 'visible')

        if (opts.showTx) {
            dotTx.setAttribute('cx', cx.toFixed(1))
            dotTx.setAttribute('cy', yAt(b.tx || 0).toFixed(1))
            dotTx.setAttribute('visibility', 'visible')
        } else dotTx.setAttribute('visibility', 'hidden')
        if (opts.showRx) {
            dotRx.setAttribute('cx', cx.toFixed(1))
            dotRx.setAttribute('cy', yAt(b.rx || 0).toFixed(1))
            dotRx.setAttribute('visibility', 'visible')
        } else dotRx.setAttribute('visibility', 'hidden')

        const totalSlot = (b.rx || 0) + (b.tx || 0)
        tipEl.replaceChildren(
            el('div', { class: 'mono', style: 'font-weight:700;color:#cbd5e1;font-size:.78rem' }, formatTooltipTitle(b, opts.timeframe)),
            el('div', { class: 'chart-tip-row' }, el('span', { style: 'color:#34d399;font-weight:600' }, 'Masuk (RX)'), el('b', { class: 'mono' }, `${b.rx || 0} pesan`)),
            el('div', { class: 'chart-tip-row' }, el('span', { style: 'color:#38bdf8;font-weight:600' }, 'Keluar (TX)'), el('b', { class: 'mono' }, `${b.tx || 0} pesan`)),
            el('div', { class: 'chart-tip-row', style: 'border-top:1px solid rgba(255,255,255,.1);padding-top:5px;margin-top:6px' },
                el('span', { style: 'color:#94a3b8' }, 'Total'),
                el('b', { class: 'mono', style: 'color:#f8fafc' }, `${totalSlot} pesan`)
            )
        )
        tipEl.hidden = false
        const outerRect = scrollEl.getBoundingClientRect()
        const relX = clientX - outerRect.left
        const tipW = 205
        const clampedX = Math.max(12, Math.min(outerRect.width - tipW - 12, relX > outerRect.width * 0.55 ? relX - tipW - 14 : relX + 14))
        tipEl.style.left = '0px'
        tipEl.style.right = 'auto'
        tipEl.style.transform = `translateX(${Math.round(clampedX)}px)`
    }

    const onLeave = () => {
        hoverBand.setAttribute('visibility', 'hidden')
        crossLine.setAttribute('visibility', 'hidden')
        dotTx.setAttribute('visibility', 'hidden')
        dotRx.setAttribute('visibility', 'hidden')
        tipEl.hidden = true
    }

    svgEl.onmousemove = e => onMove(e.clientX)
    svgEl.ontouchmove = e => { if (e.touches[0]) onMove(e.touches[0].clientX) }
    svgEl.onmouseleave = onLeave
    svgEl.ontouchend = onLeave
}


// ------------------------------------------------------------ Live Resource Chart Builder (In-Memory Only)
function renderResourceChartSVG(svgEl, tipEl, points, metricKey, isLarge = false) {
    const rectW = Math.max(260, svgEl.parentElement?.clientWidth ? svgEl.parentElement.clientWidth - 28 : 340)
    const W = rectW
    const H = isLarge ? (window.innerWidth <= 600 ? 265 : 300) : (window.innerWidth <= 600 ? 165 : 175)

    const padL = metricKey === 'net' ? 58 : 44
    const padR = 16
    const padT = 16
    const padB = 26
    const plotW = W - padL - padR
    const plotH = H - padT - padB
    const n = points.length

    svgEl.setAttribute('viewBox', `0 0 ${W} ${H}`)
    while (svgEl.firstChild) svgEl.removeChild(svgEl.firstChild)

    const ns = (tag, attrs) => {
        const node = document.createElementNS(SVG_NS, tag)
        for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, String(v))
        return node
    }

    const PALETTE = {
        netRx: { col: '#10b981', id: 'resGradNetRx_' + (isLarge ? 'L' : 'S') },
        netTx: { col: '#38bdf8', id: 'resGradNetTx_' + (isLarge ? 'L' : 'S') },
        cpu:   { col: '#a78bfa', id: 'resGradCpu_' + (isLarge ? 'L' : 'S') },
        ram:   { col: '#f59e0b', id: 'resGradRam_' + (isLarge ? 'L' : 'S') },
        rom:   { col: '#fb7185', id: 'resGradRom_' + (isLarge ? 'L' : 'S') }
    }

    const defs = ns('defs')
    for (const cfg of Object.values(PALETTE)) {
        const g = ns('linearGradient', { id: cfg.id, x1: '0', y1: '0', x2: '0', y2: '1' })
        g.append(
            ns('stop', { offset: '0%', 'stop-color': cfg.col, 'stop-opacity': '0.32' }),
            ns('stop', { offset: '100%', 'stop-color': cfg.col, 'stop-opacity': '0.01' })
        )
        defs.append(g)
    }
    svgEl.append(defs)

    if (!n) return

    let maxVal = 100
    if (metricKey === 'net') {
        maxVal = 1024 // minimal 1 KB/s skala agar rapi saat idle
        for (const p of points) {
            maxVal = Math.max(maxVal, p.rxRate || 0, p.txRate || 0)
        }
        maxVal = Math.ceil(maxVal * 1.25)
    }

    const xAt = i => padL + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW)
    const yAt = v => padT + plotH - (Math.max(0, Math.min(maxVal, v)) / maxVal) * plotH

    // Horizontal Gridlines
    const steps = isLarge ? 4 : 3
    for (let s = 0; s <= steps; s++) {
        const val = (maxVal / steps) * s
        const y = yAt(val)
        svgEl.append(ns('line', {
            x1: padL, y1: y.toFixed(1), x2: W - padR, y2: y.toFixed(1),
            stroke: 'rgba(148, 163, 184, 0.12)', 'stroke-width': '1',
            'stroke-dasharray': s === 0 ? 'none' : '3 5'
        }))
        const lbl = ns('text', {
            x: padL - 8, y: (y + 3.5).toFixed(1),
            fill: '#7d8ca8', 'font-size': '10.5', 'font-weight': '600', 'text-anchor': 'end',
            'font-family': '"JetBrains Mono", ui-monospace, monospace'
        })
        lbl.textContent = metricKey === 'net' ? fmtBytes(Math.round(val)) : `${Math.round(val)}%`
        svgEl.append(lbl)
    }

    // X-Axis Time Labels
    const tickCount = isLarge ? 5 : 3
    for (let t = 0; t < tickCount; t++) {
        const idx = Math.round((t / Math.max(1, tickCount - 1)) * (n - 1))
        const x = xAt(idx)
        const lbl = ns('text', {
            x: x.toFixed(1), y: H - 7,
            fill: '#7d8ca8', 'font-size': '10.5', 'font-weight': '500',
            'text-anchor': t === 0 ? 'start' : t === tickCount - 1 ? 'end' : 'middle',
            'font-family': '"JetBrains Mono", ui-monospace, monospace'
        })
        lbl.textContent = fmtShortTime(points[idx].ts)
        svgEl.append(lbl)
    }

    const buildSmoothPath = pts => {
        if (!pts.length) return ''
        if (pts.length === 1) return `M ${pts[0][0]} ${pts[0][1]}`
        let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`
        for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[Math.max(0, i - 1)]
            const p1 = pts[i]
            const p2 = pts[i + 1]
            const p3 = pts[Math.min(pts.length - 1, i + 2)]
            const cp1x = p1[0] + (p2[0] - p0[0]) / 6
            const cp1y = p1[1] + (p2[1] - p0[1]) / 6
            const cp2x = p2[0] - (p3[0] - p1[0]) / 6
            const cp2y = p2[1] - (p3[1] - p1[1]) / 6
            d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`
        }
        return d
    }

    const drawSeries = (getter, pal) => {
        const pts = points.map((p, i) => [xAt(i), yAt(getter(p))])
        const lineD = buildSmoothPath(pts)
        const baseY = (padT + plotH).toFixed(1)
        const areaD = `${lineD} L ${pts[pts.length - 1][0].toFixed(1)} ${baseY} L ${pts[0][0].toFixed(1)} ${baseY} Z`
        svgEl.append(ns('path', { d: areaD, fill: `url(#${pal.id})` }))
        svgEl.append(ns('path', {
            d: lineD, fill: 'none', stroke: pal.col,
            'stroke-width': isLarge ? '2.6' : '2.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round'
        }))
        const last = pts[pts.length - 1]
        svgEl.append(ns('circle', { cx: last[0].toFixed(1), cy: last[1].toFixed(1), r: '6.5', fill: pal.col, opacity: '0.24' }))
        svgEl.append(ns('circle', { cx: last[0].toFixed(1), cy: last[1].toFixed(1), r: '3.4', fill: pal.col, stroke: '#090d16', 'stroke-width': '1.6' }))
    }

    if (metricKey === 'net') {
        drawSeries(p => p.rxRate || 0, PALETTE.netRx)
        drawSeries(p => p.txRate || 0, PALETTE.netTx)
    } else if (metricKey === 'cpu') {
        drawSeries(p => p.cpuPct || 0, PALETTE.cpu)
    } else if (metricKey === 'ram') {
        drawSeries(p => p.ramPct || 0, PALETTE.ram)
    } else if (metricKey === 'rom') {
        drawSeries(p => p.romPct || 0, PALETTE.rom)
    }

    // Crosshair Hover Overlay
    const crossLine = ns('line', {
        x1: 0, y1: padT, x2: 0, y2: padT + plotH,
        stroke: 'rgba(148, 163, 184, 0.45)', 'stroke-width': '1.1', 'stroke-dasharray': '3 3', visibility: 'hidden'
    })
    const dotA = ns('circle', { r: '4.5', fill: '#38bdf8', stroke: '#090d16', 'stroke-width': '1.6', visibility: 'hidden' })
    const dotB = ns('circle', { r: '4.5', fill: '#10b981', stroke: '#090d16', 'stroke-width': '1.6', visibility: 'hidden' })
    svgEl.append(crossLine, dotA, dotB)

    const onMove = clientX => {
        const rect = svgEl.getBoundingClientRect()
        if (!rect.width) return
        const svgX = ((clientX - rect.left) / rect.width) * W
        const ratio = (svgX - padL) / Math.max(1, plotW)
        const idx = Math.max(0, Math.min(n - 1, Math.round(ratio * (n - 1))))
        const p = points[idx]
        const cx = xAt(idx)

        crossLine.setAttribute('x1', cx.toFixed(1))
        crossLine.setAttribute('x2', cx.toFixed(1))
        crossLine.setAttribute('visibility', 'visible')

        if (metricKey === 'net') {
            dotA.setAttribute('fill', '#38bdf8')
            dotA.setAttribute('cx', cx.toFixed(1))
            dotA.setAttribute('cy', yAt(p.txRate || 0).toFixed(1))
            dotA.setAttribute('visibility', 'visible')

            dotB.setAttribute('fill', '#10b981')
            dotB.setAttribute('cx', cx.toFixed(1))
            dotB.setAttribute('cy', yAt(p.rxRate || 0).toFixed(1))
            dotB.setAttribute('visibility', 'visible')

            tipEl.replaceChildren(
                el('div', { class: 'mono', style: 'font-weight:700;color:#cbd5e1' }, fmtTime(p.ts)),
                el('div', { style: 'color:#34d399;margin-top:3px' }, `Download (RX): ${fmtRate(p.rxRate)}`),
                el('div', { style: 'color:#38bdf8;margin-top:2px' }, `Upload (TX): ${fmtRate(p.txRate)}`)
            )
        } else if (metricKey === 'cpu') {
            dotA.setAttribute('fill', '#a78bfa')
            dotA.setAttribute('cx', cx.toFixed(1))
            dotA.setAttribute('cy', yAt(p.cpuPct || 0).toFixed(1))
            dotA.setAttribute('visibility', 'visible')
            dotB.setAttribute('visibility', 'hidden')

            tipEl.replaceChildren(
                el('div', { class: 'mono', style: 'font-weight:700;color:#cbd5e1' }, fmtTime(p.ts)),
                el('div', { style: 'color:#c4b5fd;margin-top:3px' }, `CPU Load: ${(p.cpuPct || 0).toFixed(1)}%`)
            )
        } else if (metricKey === 'ram') {
            dotA.setAttribute('fill', '#f59e0b')
            dotA.setAttribute('cx', cx.toFixed(1))
            dotA.setAttribute('cy', yAt(p.ramPct || 0).toFixed(1))
            dotA.setAttribute('visibility', 'visible')
            dotB.setAttribute('visibility', 'hidden')

            tipEl.replaceChildren(
                el('div', { class: 'mono', style: 'font-weight:700;color:#cbd5e1' }, fmtTime(p.ts)),
                el('div', { style: 'color:#fbbf24;margin-top:3px' }, `RAM: ${(p.ramPct || 0).toFixed(1)}% (${fmtBytes(p.ramUsed || 0)})`),
                el('div', { class: 'muted', style: 'margin-top:2px' }, `Bot RSS: ${fmtBytes(p.ramRss || 0)}`)
            )
        } else {
            dotA.setAttribute('fill', '#fb7185')
            dotA.setAttribute('cx', cx.toFixed(1))
            dotA.setAttribute('cy', yAt(p.romPct || 0).toFixed(1))
            dotA.setAttribute('visibility', 'visible')
            dotB.setAttribute('visibility', 'hidden')

            tipEl.replaceChildren(
                el('div', { class: 'mono', style: 'font-weight:700;color:#cbd5e1' }, fmtTime(p.ts)),
                el('div', { style: 'color:#fda4af;margin-top:3px' }, `ROM: ${(p.romPct || 0).toFixed(1)}% (${fmtBytes(p.romUsed || 0)} / ${fmtBytes(p.romTotal || 0)})`)
            )
        }

        tipEl.hidden = false
        const boxRect = svgEl.parentElement.getBoundingClientRect()
        const relX = clientX - boxRect.left
        tipEl.style.left = relX > boxRect.width * 0.55 ? 'auto' : '14px'
        tipEl.style.right = relX > boxRect.width * 0.55 ? '14px' : 'auto'
    }

    const onLeave = () => {
        crossLine.setAttribute('visibility', 'hidden')
        dotA.setAttribute('visibility', 'hidden')
        dotB.setAttribute('visibility', 'hidden')
        tipEl.hidden = true
    }

    svgEl.onmousemove = e => onMove(e.clientX)
    svgEl.ontouchmove = e => { if (e.touches[0]) onMove(e.touches[0].clientX) }
    svgEl.onmouseleave = onLeave
    svgEl.ontouchend = onLeave
}

// ------------------------------------------------------------ Dashboard View
views.dash = box => {
    const chartOpts = { timeframe: '24h', chartType: 'bar', showTx: true, showRx: true }
    let latestTraffic = null
    let latestResources = null
    let resViewMode = 'all' // 'all' (4 grafik) | 'focus' (1 grafik besar)
    let resFocusKey = 'net' // 'net' | 'cpu' | 'ram' | 'rom'
    let lastActId = 0
    let actFilter = 'all'
    let actPaused = false
    let allActivities = []
    let userScrolledChart = false

    // --- Trafic Simple Header & Soft Flow Cards
    const rxNumEl = el('span', { class: 'flow-num mono' }, '0')
    const rxDeltaEl = el('span', { class: 'delta flat mono' }, '0.0%')
    const rxSubEl = el('div', { class: 'small muted' }, 'Total semua waktu: 0 pesan')

    const txNumEl = el('span', { class: 'flow-num mono' }, '0')
    const txDeltaEl = el('span', { class: 'delta flat mono' }, '0.0%')
    const txSubEl = el('div', { class: 'small muted' }, 'Total semua waktu: 0 pesan')

    const rxFlowCard = el('div', {
        class: 'flow-card rx-card',
        title: 'Ketuk untuk tampilkan / sembunyikan Pesan Masuk',
        onclick: () => { chartOpts.showRx = !chartOpts.showRx; rxFlowCard.classList.toggle('off', !chartOpts.showRx); redrawChart(false, true) }
    },
        el('div', { class: 'flow-ico' }, svgIcon('arrowDownLeft', 21)),
        el('div', { class: 'flow-body' },
            el('div', { class: 'flow-lbl' }, el('span', {}, 'Pesan Masuk (RX)'), rxDeltaEl),
            el('div', { class: 'flow-val' }, rxNumEl, el('span', { class: 'small muted' }, 'hari ini')),
            rxSubEl
        )
    )

    const txFlowCard = el('div', {
        class: 'flow-card tx-card',
        title: 'Ketuk untuk tampilkan / sembunyikan Pesan Keluar',
        onclick: () => { chartOpts.showTx = !chartOpts.showTx; txFlowCard.classList.toggle('off', !chartOpts.showTx); redrawChart(false, true) }
    },
        el('div', { class: 'flow-ico' }, svgIcon('arrowUpRight', 21)),
        el('div', { class: 'flow-body' },
            el('div', { class: 'flow-lbl' }, el('span', {}, 'Pesan Keluar (TX)'), txDeltaEl),
            el('div', { class: 'flow-val' }, txNumEl, el('span', { class: 'small muted' }, 'hari ini')),
            txSubEl
        )
    )

    const tfBtns = {}
    const setTimeframe = tf => {
        chartOpts.timeframe = tf
        userScrolledChart = false
        for (const [k, b] of Object.entries(tfBtns)) b.classList.toggle('on', k === tf)
        redrawChart(true, true)
    }
    tfBtns['5m'] = el('button', { class: 'seg-btn', onclick: () => setTimeframe('5m') }, '5 Menit')
    tfBtns['24h'] = el('button', { class: 'seg-btn on', onclick: () => setTimeframe('24h') }, '24 Jam')
    tfBtns['28d'] = el('button', { class: 'seg-btn', onclick: () => setTimeframe('28d') }, svgIcon('calendar', 14), '28 Hari')

    const modeBarBtn = el('button', {
        class: 'seg-btn on',
        onclick: () => { chartOpts.chartType = 'bar'; modeBarBtn.classList.add('on'); modeAreaBtn.classList.remove('on'); redrawChart(false, true) }
    }, svgIcon('chartBar', 15), 'Batang')

    const modeAreaBtn = el('button', {
        class: 'seg-btn',
        onclick: () => { chartOpts.chartType = 'area'; modeAreaBtn.classList.add('on'); modeBarBtn.classList.remove('on'); redrawChart(false, true) }
    }, svgIcon('chartArea', 15), 'Kurva')

    const traficSvg = document.createElementNS(SVG_NS, 'svg')
    traficSvg.setAttribute('class', 'trafic-svg')
    const chartScroll = el('div', {
        class: 'chart-scroll',
        onscroll: () => { userScrolledChart = true }
    }, traficSvg)
    const chartTip = el('div', { class: 'chart-tip', hidden: true })
    const chartRangeHint = el('span', {}, 'Rekap pesan tiap jam selama 24 jam terakhir.')

    const kpiToday = el('div', { class: 'v mono' }, '0 RX / 0 TX')
    const kpiRxTotal = el('div', { class: 'v mono' }, '0')
    const kpiTxTotal = el('div', { class: 'v mono' }, '0')
    const kpiRate = el('div', { class: 'v mono' }, '0 msg/mnt')

    const traficCard = el('section', { class: 'trafic-card' },
        el('div', { class: 'trafic-head' },
            el('div', {},
                el('div', { class: 'row' },
                    svgIcon('activity', 20),
                    el('h2', { style: 'margin:0' }, 'Trafic Simple'),
                    el('span', { class: 'badge ok' }, 'REALTIME')
                ),
                el('p', { class: 'muted small', style: 'margin:4px 0 0' }, 'Ringkasan pesan masuk & keluar secara sederhana — pilih tampilan 5 Menit, 24 Jam, atau 28 Hari.')
            ),
            el('div', { class: 'trafic-controls' },
                el('div', { class: 'seg-group' }, tfBtns['5m'], tfBtns['24h'], tfBtns['28d']),
                el('div', { class: 'seg-group' }, modeBarBtn, modeAreaBtn)
            )
        ),
        el('div', { class: 'flow-cards' }, rxFlowCard, txFlowCard),
        el('div', { class: 'chart-outer' }, chartScroll, chartTip),
        el('div', { class: 'chart-hint' },
            chartRangeHint,
            el('span', {}, 'Geser grafik atau sentuh batang untuk lihat detail.')
        ),
        el('div', { class: 'trafic-kpis' },
            el('div', { class: 'kpi' }, el('div', { class: 'k' }, 'Hari Ini'), kpiToday),
            el('div', { class: 'kpi' }, el('div', { class: 'k' }, 'Total Masuk'), kpiRxTotal),
            el('div', { class: 'kpi' }, el('div', { class: 'k' }, 'Total Keluar'), kpiTxTotal),
            el('div', { class: 'kpi' }, el('div', { class: 'k' }, 'Kecepatan'), kpiRate)
        )
    )

    function updateDeltaBadge(node, pct) {
        const cls = pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat'
        node.className = 'delta mono ' + cls
        node.replaceChildren(
            pct !== 0 ? svgIcon(pct > 0 ? 'trendUp' : 'trendDown', 12) : null,
            (pct > 0 ? '+' : '') + pct.toFixed(1) + '%'
        )
    }

    function redrawChart(autoScrollRight = false, animate = false) {
        if (!latestTraffic) return
        const series = chartOpts.timeframe === '28d'
            ? (latestTraffic.daily || [])
            : chartOpts.timeframe === '24h'
                ? (latestTraffic.hourly || [])
                : (latestTraffic.live || [])

        if (chartOpts.timeframe === '28d' && series.length) {
            chartRangeHint.textContent = `Periode 28 Hari: ${series[0].label} s/d ${series[series.length - 1].label}`
        } else if (chartOpts.timeframe === '24h' && series.length) {
            chartRangeHint.textContent = `Periode 24 Jam: ${series[0].label} s/d ${series[series.length - 1].label}`
        } else {
            chartRangeHint.textContent = 'Pantauan langsung 5 menit terakhir (diperbarui tiap 5 detik).'
        }

        renderTraficChartSVG(traficSvg, chartScroll, chartTip, series, chartOpts, animate)
        if (autoScrollRight || !userScrolledChart) {
            chartScroll.scrollLeft = chartScroll.scrollWidth
        }
    }

    if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => redrawChart(false, false))
        ro.observe(chartScroll)
    }


    // --- Live Resource Monitor (Bandwidth, CPU, RAM, ROM — RAM Only / Tidak Disimpan)
    const netPillVal = el('div', { class: 'res-pill-val mono' }, '0 B/s · 0 B/s')
    const netPillSub = el('div', { class: 'res-pill-sub mono' }, 'Sesi: ↓ 0 B · ↑ 0 B')

    const cpuPillVal = el('div', { class: 'res-pill-val mono' }, '0.0%')
    const cpuPillSub = el('div', { class: 'res-pill-sub mono' }, 'Load: 0.00 · 1 Core')

    const ramPillVal = el('div', { class: 'res-pill-val mono' }, '0 MB / 0 MB')
    const ramPillSub = el('div', { class: 'res-pill-sub mono' }, '0.0% · Bot RSS 0 MB')

    const romPillVal = el('div', { class: 'res-pill-val mono' }, '0 GB / 0 GB')
    const romPillSub = el('div', { class: 'res-pill-sub mono' }, '0.0% terpakai')

    const resPills = {}
    const selectResMetric = key => {
        resFocusKey = key
        for (const [k, node] of Object.entries(resPills)) {
            node.classList.toggle('active', resViewMode === 'focus' && k === key)
        }
        redrawResources()
    }

    resPills.net = el('div', { class: 'res-pill', onclick: () => { resViewMode = 'focus'; resModeAllBtn.classList.remove('on'); resModeFocusBtn.classList.add('on'); selectResMetric('net') } },
        el('div', { class: 'res-pill-ico net' }, svgIcon('net', 20)),
        el('div', { class: 'res-pill-body' },
            el('div', { class: 'res-pill-title' }, el('span', {}, 'Bandwidth'), el('span', { class: 'mono', style: 'color:#38bdf8' }, 'I/O')),
            netPillVal,
            netPillSub
        )
    )
    resPills.cpu = el('div', { class: 'res-pill', onclick: () => { resViewMode = 'focus'; resModeAllBtn.classList.remove('on'); resModeFocusBtn.classList.add('on'); selectResMetric('cpu') } },
        el('div', { class: 'res-pill-ico cpu' }, svgIcon('cpu', 20)),
        el('div', { class: 'res-pill-body' },
            el('div', { class: 'res-pill-title' }, el('span', {}, 'CPU Load'), el('span', { class: 'mono', style: 'color:#a78bfa' }, '%')),
            cpuPillVal,
            cpuPillSub
        )
    )
    resPills.ram = el('div', { class: 'res-pill', onclick: () => { resViewMode = 'focus'; resModeAllBtn.classList.remove('on'); resModeFocusBtn.classList.add('on'); selectResMetric('ram') } },
        el('div', { class: 'res-pill-ico ram' }, svgIcon('ram', 20)),
        el('div', { class: 'res-pill-body' },
            el('div', { class: 'res-pill-title' }, el('span', {}, 'RAM Memory'), el('span', { class: 'mono', style: 'color:#f59e0b' }, 'MEM')),
            ramPillVal,
            ramPillSub
        )
    )
    resPills.rom = el('div', { class: 'res-pill', onclick: () => { resViewMode = 'focus'; resModeAllBtn.classList.remove('on'); resModeFocusBtn.classList.add('on'); selectResMetric('rom') } },
        el('div', { class: 'res-pill-ico rom' }, svgIcon('rom', 20)),
        el('div', { class: 'res-pill-body' },
            el('div', { class: 'res-pill-title' }, el('span', {}, 'ROM Storage'), el('span', { class: 'mono', style: 'color:#fb7185' }, 'DISK')),
            romPillVal,
            romPillSub
        )
    )

    const resModeAllBtn = el('button', {
        class: 'seg-btn on',
        onclick: () => {
            resViewMode = 'all'
            resModeAllBtn.classList.add('on')
            resModeFocusBtn.classList.remove('on')
            for (const node of Object.values(resPills)) node.classList.remove('active')
            redrawResources()
        }
    }, svgIcon('dash', 14), 'Semua (4 Grafik)')

    const resModeFocusBtn = el('button', {
        class: 'seg-btn',
        onclick: () => {
            resViewMode = 'focus'
            resModeFocusBtn.classList.add('on')
            resModeAllBtn.classList.remove('on')
            selectResMetric(resFocusKey)
        }
    }, svgIcon('chartArea', 14), 'Fokus Besar')

    const miniCharts = {}
    const MINI_DEFS = [
        ['net', 'Bandwidth (RX / TX)', 'net', '#38bdf8'],
        ['cpu', 'CPU Load (%)', 'cpu', '#a78bfa'],
        ['ram', 'RAM Memory (%)', 'ram', '#f59e0b'],
        ['rom', 'ROM Storage (%)', 'rom', '#fb7185']
    ]
    for (const [key, title, ic, col] of MINI_DEFS) {
        const statSpan = el('span', { class: 'res-mini-stat mono', style: `color:${col}` }, '0')
        const svgNode = document.createElementNS(SVG_NS, 'svg')
        svgNode.setAttribute('class', 'res-svg')
        const tipNode = el('div', { class: 'res-tip', hidden: true })
        const boxNode = el('div', { class: 'res-mini-box' },
            el('div', { class: 'res-mini-head' },
                el('span', { class: 'res-mini-name' }, svgIcon(ic, 15), title),
                statSpan
            ),
            svgNode,
            tipNode
        )
        miniCharts[key] = { box: boxNode, svg: svgNode, tip: tipNode, stat: statSpan }
    }

    const resChartsHost = el('div', { class: 'res-grid-4' },
        miniCharts.net.box, miniCharts.cpu.box, miniCharts.ram.box, miniCharts.rom.box
    )

    const resCard = el('section', { class: 'res-card' },
        el('div', { class: 'trafic-head' },
            el('div', {},
                el('div', { class: 'row' },
                    svgIcon('cpu', 20),
                    el('h2', { style: 'margin:0' }, 'Trafic Resource Live'),
                    el('span', { class: 'badge tx' }, 'LIVE · RAM ONLY')
                ),
                el('p', { class: 'muted small', style: 'margin:4px 0 0' }, 'Pantauan real-time Bandwidth, CPU, RAM, dan ROM di memori (maks 60 titik, lewat batas / idle otomatis dihapus agar hemat RAM).')
            ),
            el('div', { class: 'trafic-controls' },
                el('div', { class: 'seg-group' }, resModeAllBtn, resModeFocusBtn)
            )
        ),
        el('div', { class: 'res-pills' }, resPills.net, resPills.cpu, resPills.ram, resPills.rom),
        resChartsHost
    )

    function redrawResources() {
        if (!latestResources || !Array.isArray(latestResources.points)) return
        const pts = latestResources.points
        const lat = latestResources.latest || {}

        if (lat.bandwidth) {
            miniCharts.net.stat.textContent = `↓ ${fmtRate(lat.bandwidth.rxRate)} · ↑ ${fmtRate(lat.bandwidth.txRate)}`
        }
        miniCharts.cpu.stat.textContent = `${(lat.cpuPct || 0).toFixed(1)}%`
        if (lat.ram) {
            miniCharts.ram.stat.textContent = `${lat.ram.pct.toFixed(1)}% (${fmtBytes(lat.ram.used)})`
        }
        if (lat.rom) {
            miniCharts.rom.stat.textContent = `${lat.rom.pct.toFixed(1)}% (${fmtBytes(lat.rom.used)})`
        }

        if (resViewMode === 'all') {
            resChartsHost.className = 'res-grid-4'
            resChartsHost.replaceChildren(miniCharts.net.box, miniCharts.cpu.box, miniCharts.ram.box, miniCharts.rom.box)
            for (const [k] of MINI_DEFS) {
                miniCharts[k].svg.classList.remove('large')
                renderResourceChartSVG(miniCharts[k].svg, miniCharts[k].tip, pts, k, false)
            }
        } else {
            resChartsHost.className = ''
            const activeItem = miniCharts[resFocusKey] || miniCharts.net
            resChartsHost.replaceChildren(activeItem.box)
            activeItem.svg.classList.add('large')
            renderResourceChartSVG(activeItem.svg, activeItem.tip, pts, resFocusKey, true)
        }
    }

    if (typeof ResizeObserver !== 'undefined') {
        const roRes = new ResizeObserver(() => redrawResources())
        roRes.observe(resChartsHost)
    }

    // --- CMD Console Card
    let cmdMode = 'bot'
    const cmdHistory = []
    let histIdx = -1
    const alsoWaCheck = el('input', { type: 'checkbox' })

    const termOut = el('div', { class: 'term-out' },
        el('div', { class: 'term-entry' },
            el('div', { class: 'term-cmd-line' }, svgIcon('terminal', 15), 'Harps-MD Console Siap'),
            el('pre', { class: 'term-res muted' }, 'Pilih mode BOT CMD (.menu, .ping, .runtime), EVAL JS (> kode), atau SHELL ($ perintah) lalu tekan Enter.')
        )
    )

    const cmdInput = el('input', {
        type: 'text',
        class: 'cmd-input',
        placeholder: 'Ketik perintah bot, misal: .menu atau .ping ...',
        autocomplete: 'off',
        spellcheck: 'false'
    })
    const sendBtn = el('button', { type: 'submit', class: 'btn primary' }, svgIcon('send', 16), 'Kirim')

    const modeButtons = {}
    const setCmdMode = m => {
        cmdMode = m
        for (const [k, btn] of Object.entries(modeButtons)) btn.classList.toggle('on', k === m)
        cmdInput.placeholder = m === 'bot'
            ? 'Ketik perintah bot, misal: .menu atau .ping ...'
            : m === 'eval'
                ? 'Ekspresi JS bot, misal: Object.keys(global.plugins).length'
                : 'Perintah shell server, misal: uptime atau free -h'
    }

    for (const [mKey, mLabel] of [['bot', 'BOT CMD'], ['eval', 'EVAL JS'], ['shell', 'SHELL']]) {
        modeButtons[mKey] = el('button', { type: 'button', class: 'seg-btn' + (mKey === 'bot' ? ' on' : ''), onclick: () => setCmdMode(mKey) }, mLabel)
    }

    const QUICK_CMDS = [
        ['.menu', 'bot'],
        ['.ping', 'bot'],
        ['.runtime', 'bot'],
        ['.web status', 'bot'],
        ['> Object.keys(global.plugins || {}).length', 'eval'],
        ['$ uptime', 'shell']
    ]

    async function submitCmd(rawText) {
        const text = (rawText !== undefined ? rawText : cmdInput.value).trim()
        if (!text) return
        if (rawText === undefined) cmdInput.value = ''
        cmdHistory.unshift(text)
        if (cmdHistory.length > 50) cmdHistory.pop()
        histIdx = -1

        const pendingEntry = el('div', { class: 'term-entry' },
            el('div', { class: 'term-cmd-line' },
                svgIcon('chevronRight', 14),
                el('span', {}, `[${cmdMode.toUpperCase()}] ${text}`),
                el('span', { class: 'muted small' }, fmtTime(Date.now()))
            ),
            el('pre', { class: 'term-res muted' }, 'Menjalankan perintah...')
        )
        termOut.append(pendingEntry)
        termOut.scrollTop = termOut.scrollHeight
        sendBtn.disabled = true

        try {
            const res = await api('/cmd', {
                method: 'POST',
                body: { mode: cmdMode, command: text, alsoSendWa: alsoWaCheck.checked },
                quiet: true
            })
            pendingEntry.classList.add(res.ok ? 'ok' : 'err')
            pendingEntry.replaceChildren(
                el('div', { class: 'term-cmd-line' },
                    svgIcon(res.ok ? 'check' : 'alert', 14),
                    el('span', {}, `[${String(res.mode || cmdMode).toUpperCase()}] ${res.command}`),
                    el('span', { class: 'badge ' + (res.ok ? 'ok' : 'err') }, `${res.elapsedMs}ms`)
                ),
                el('pre', { class: 'term-res' }, (res.outputs || []).join('\n\n'))
            )
        } catch (e) {
            pendingEntry.classList.add('err')
            pendingEntry.replaceChildren(
                el('div', { class: 'term-cmd-line' }, svgIcon('alert', 14), text),
                el('pre', { class: 'term-res', style: 'color:var(--err)' }, e.message)
            )
        } finally {
            sendBtn.disabled = false
            termOut.scrollTop = termOut.scrollHeight
            refreshDashboard()
        }
    }

    cmdInput.addEventListener('keydown', e => {
        if (e.key === 'ArrowUp') {
            if (histIdx + 1 < cmdHistory.length) {
                e.preventDefault()
                cmdInput.value = cmdHistory[++histIdx]
            }
        } else if (e.key === 'ArrowDown') {
            if (histIdx > 0) {
                e.preventDefault()
                cmdInput.value = cmdHistory[--histIdx]
            } else if (histIdx === 0) {
                histIdx = -1
                cmdInput.value = ''
            }
        }
    })

    const cmdCard = el('section', { class: 'cmd-card' },
        el('div', { class: 'row', style: 'justify-content:space-between' },
            el('div', { class: 'title-ico' }, svgIcon('terminal', 19), el('h3', { style: 'margin:0' }, 'Kirim CMD ke Bot')),
            el('div', { class: 'row' },
                el('div', { class: 'seg-group' }, modeButtons.bot, modeButtons.eval, modeButtons.shell),
                el('button', {
                    type: 'button',
                    class: 'btn sm',
                    title: 'Bersihkan layar terminal',
                    onclick: () => termOut.replaceChildren()
                }, svgIcon('trash', 14))
            )
        ),
        el('div', { class: 'quick-chips' },
            QUICK_CMDS.map(([c]) => el('button', { type: 'button', class: 'chip', onclick: () => submitCmd(c) }, c))
        ),
        termOut,
        el('form', { class: 'cmd-form', onsubmit: e => { e.preventDefault(); submitCmd() } },
            el('div', { class: 'cmd-input-wrap' },
                el('span', { class: 'cmd-prompt-tag' }, '>_'),
                cmdInput
            ),
            sendBtn
        ),
        el('label', { class: 'row small muted', style: 'margin-top:9px;cursor:pointer' },
            alsoWaCheck,
            'Kirim balasan CMD juga ke chat WhatsApp Owner'
        )
    )

    // --- Live Bot Activity Feed Card
    const actList = el('div', { class: 'act-list' })
    const pauseIconHost = el('span', { style: 'display:inline-flex' }, svgIcon('pause', 14))
    const pauseLabel = el('span', {}, 'Live')
    const pauseBtn = el('button', {
        type: 'button',
        class: 'btn sm',
        onclick: () => {
            actPaused = !actPaused
            pauseIconHost.replaceChildren(svgIcon(actPaused ? 'play' : 'pause', 14))
            pauseLabel.textContent = actPaused ? 'Jeda' : 'Live'
            if (!actPaused) renderActivityList()
        }
    }, pauseIconHost, pauseLabel)

    const filterButtons = {}
    const setActFilter = f => {
        actFilter = f
        for (const [k, btn] of Object.entries(filterButtons)) btn.classList.toggle('on', k === f)
        renderActivityList()
    }
    for (const [fKey, fLabel] of [['all', 'Semua'], ['rx', 'Masuk'], ['tx', 'Keluar'], ['cmd', 'CMD'], ['sys', 'Sistem']]) {
        filterButtons[fKey] = el('button', { type: 'button', class: 'seg-btn' + (fKey === 'all' ? ' on' : ''), onclick: () => setActFilter(fKey) }, fLabel)
    }

    function renderActivityList() {
        const filtered = actFilter === 'all' ? allActivities : allActivities.filter(a => a.type === actFilter)
        const recent = filtered.slice(-60).reverse()
        if (!recent.length) {
            actList.replaceChildren(el('p', { class: 'muted small', style: 'text-align:center;padding:24px 8px' }, 'Belum ada aktivitas tercatat pada filter ini.'))
            return
        }
        const icoMap = { rx: 'arrowDownLeft', tx: 'arrowUpRight', cmd: 'terminal', sys: 'activity' }
        actList.replaceChildren(...recent.map(it =>
            el('div', { class: 'act-item' },
                el('div', { class: 'act-ico ' + (it.type || 'sys') }, svgIcon(icoMap[it.type] || 'activity', 16)),
                el('div', { class: 'act-body' },
                    el('div', { class: 'act-top' },
                        el('span', { class: 'act-title' }, it.title),
                        el('span', { class: 'act-time mono' }, fmtTime(it.ts))
                    ),
                    it.detail ? el('div', { class: 'act-detail' }, it.detail) : null,
                    it.meta ? el('div', { class: 'act-meta' }, it.meta) : null
                )
            )
        ))
    }

    const actCard = el('section', { class: 'act-card' },
        el('div', { class: 'row', style: 'justify-content:space-between' },
            el('div', { class: 'title-ico' }, svgIcon('activity', 19), el('h3', { style: 'margin:0' }, 'Aktivitas Bot')),
            el('div', { class: 'row' },
                pauseBtn,
                el('button', {
                    type: 'button',
                    class: 'btn sm danger',
                    title: 'Hapus riwayat aktivitas',
                    onclick: async () => {
                        await api('/activity/clear', { method: 'POST' })
                        allActivities = []
                        lastActId = 0
                        renderActivityList()
                    }
                }, svgIcon('trash', 14))
            )
        ),
        el('div', { class: 'seg-group', style: 'margin-top:9px;align-self:flex-start;flex-wrap:wrap' },
            filterButtons.all, filterButtons.rx, filterButtons.tx, filterButtons.cmd, filterButtons.sys
        ),
        actList
    )

    // --- System & Bot Info Grid
    const grid = el('div', { class: 'grid' })
    const panelInfo = el('div')

    box.append(
        el('div', { class: 'top' },
            el('div', { class: 'title-ico' }, svgIcon('dash', 20), el('h2', { style: 'margin:0' }, 'Dashboard')),
            el('div', { class: 'row' },
                el('button', { class: 'btn danger', onclick: restartBot }, svgIcon('restart', 16), 'Restart Bot')
            )
        ),
        traficCard,
        resCard,
        el('div', { class: 'dash-work' }, cmdCard, actCard),
        grid,
        el('div', { class: 'card', style: 'margin-top:16px' }, panelInfo)
    )

    const stat = (ic, k, v) => el('div', { class: 'stat' },
        el('div', { class: 'k' }, svgIcon(ic, 15), k),
        el('div', { class: 'v' }, v)
    )

    let firstLoad = true
    async function refreshDashboard() {
        let d
        try { d = await api('/dashboard?since=' + lastActId, { quiet: true }) } catch { return }
        const s = d.status
        const tr = d.traffic
        const rs = d.resources
        const ac = d.activity

        if (topStatusPill && s?.bot) {
            topStatusPill.className = 'live-pill ' + (s.bot.online ? 'on' : 'off')
            topStatusPill.replaceChildren(el('span', { class: 'pulse-dot' }), s.bot.online ? 'Bot Online' : 'Bot Offline')
        }

        if (tr) {
            latestTraffic = tr
            const todayRx = tr.todayRecv ?? 0
            const todayTx = tr.todaySent ?? 0
            rxNumEl.textContent = todayRx.toLocaleString('id-ID')
            rxSubEl.textContent = `Total semua waktu: ${tr.totalRecv.toLocaleString('id-ID')} pesan`
            updateDeltaBadge(rxDeltaEl, tr.rxTrend)

            txNumEl.textContent = todayTx.toLocaleString('id-ID')
            txSubEl.textContent = `Total semua waktu: ${tr.totalSent.toLocaleString('id-ID')} pesan`
            updateDeltaBadge(txDeltaEl, tr.txTrend)

            kpiToday.textContent = `${todayRx} RX / ${todayTx} TX`
            kpiRxTotal.textContent = tr.totalRecv.toLocaleString('id-ID')
            kpiTxTotal.textContent = tr.totalSent.toLocaleString('id-ID')
            kpiRate.textContent = `${tr.rxPerMin + tr.txPerMin} msg/mnt`

            redrawChart(firstLoad, firstLoad)
            firstLoad = false
        }


        if (rs && rs.latest) {
            if (Array.isArray(rs.points) && rs.points.length > 60) {
                rs.points = rs.points.slice(-60)
            }
            latestResources = rs
            const lat = rs.latest
            if (lat.bandwidth) {
                netPillVal.textContent = `↓ ${fmtRate(lat.bandwidth.rxRate)} · ↑ ${fmtRate(lat.bandwidth.txRate)}`
                netPillSub.textContent = `Sesi: ↓ ${fmtBytes(lat.bandwidth.sessionRx)} · ↑ ${fmtBytes(lat.bandwidth.sessionTx)}`
            }
            cpuPillVal.textContent = `${(lat.cpuPct || 0).toFixed(1)}%`
            cpuPillSub.textContent = `Load: ${(lat.load1m || 0).toFixed(2)} · ${lat.cores || 1} Core`
            if (lat.ram) {
                ramPillVal.textContent = `${fmtBytes(lat.ram.used)} / ${fmtBytes(lat.ram.total)}`
                ramPillSub.textContent = `${lat.ram.pct.toFixed(1)}% · Bot RSS ${fmtBytes(lat.ram.rss)}`
            }
            if (lat.rom) {
                romPillVal.textContent = `${fmtBytes(lat.rom.used)} / ${fmtBytes(lat.rom.total)}`
                romPillSub.textContent = `${lat.rom.pct.toFixed(1)}% · Sisa ${fmtBytes(lat.rom.free)}`
            }
            redrawResources()
        }

        if (ac && Array.isArray(ac.items) && ac.items.length) {
            if (lastActId === 0) allActivities = ac.items
            else {
                for (const item of ac.items) {
                    if (!allActivities.some(x => x.id === item.id)) allActivities.push(item)
                }
                if (allActivities.length > 100) allActivities = allActivities.slice(-100)
            }
            lastActId = ac.latestId || lastActId
            if (!actPaused) renderActivityList()
        } else if (lastActId === 0) {
            renderActivityList()
        }

        if (s) {
            grid.replaceChildren(
                stat('bot', 'Status Bot', el('span', { class: 'badge ' + (s.bot.online ? 'ok' : 'err') }, s.bot.online ? 'Online' : 'Offline')),
                stat('account', 'Nomor Bot', s.bot.number || '-'),
                stat('update', 'Versi Script', s.bot.version || '-'),
                stat('clock', 'Uptime Bot', fmtDur(s.system.uptimeBot)),
                stat('clock', 'Uptime Server', fmtDur(s.system.uptimeOs)),
                stat('cpu', 'RAM Bot', fmtBytes(s.system.ramProc)),
                stat('cpu', 'RAM Server', `${fmtBytes(s.system.ramTotal - s.system.ramFree)} / ${fmtBytes(s.system.ramTotal)}`),
                stat('rom', 'ROM Storage', latestResources?.latest?.rom?.total ? `${fmtBytes(latestResources.latest.rom.used)} / ${fmtBytes(latestResources.latest.rom.total)}` : '-'),
                stat('activity', 'Load CPU', s.system.cpu.toFixed(2)),
                stat('files', 'Plugin Aktif', s.plugins ?? '-'),
                stat('code', 'Node.js', s.system.node),
                stat('globe', 'Platform', s.system.platform)
            )
            panelInfo.replaceChildren(
                el('div', { class: 'title-ico', style: 'margin-bottom:6px' }, svgIcon('globe', 17), el('h3', { style: 'margin:0' }, 'Informasi Panel Web')),
                el('p', { class: 'small', style: 'margin:4px 0' }, 'Mode: ', el('b', {}, s.panel.mode === 'domain' ? 'Domain sendiri' : 'Tunnel random'), ' · URL: ', el('b', {}, s.panel.url || '-')),
                el('p', { class: 'muted small', style: 'margin:0' }, 'Matikan panel kapan saja dengan mengetik ', el('code', {}, '.web off'), ' di WhatsApp.')
            )
        }
    }

    refreshDashboard()
    timer = setInterval(() => {
        if (!document.hidden) refreshDashboard()
    }, 2500)
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && location.hash !== '#/config' && location.hash !== '#/images' && location.hash !== '#/files' && location.hash !== '#/update') {
            refreshDashboard()
        }
    })
}

async function restartBot() {
    if (!await confirmBox('Restart bot sekarang? Panel akan terputus beberapa detik. Pada tunnel random, panel mati dan perlu .web on lagi.', 'Restart')) return
    await api('/restart', { method: 'POST' })
    openModal([
        el('div', { class: 'title-ico' }, svgIcon('restart', 20), el('h3', { style: 'margin:0' }, 'Bot sedang restart...')),
        el('p', { class: 'muted' }, 'Tunggu sekitar 1 menit. Kalau panel tidak kembali, nyalakan lagi dengan .web on di WhatsApp.')
    ])
    setTimeout(() => location.reload(), 20000)
}

// ------------------------------------------------------------ Config View
views.config = async box => {
    let fields = []
    const changes = {}
    const list = el('div')
    const search = el('input', { type: 'text', placeholder: 'Cari pengaturan config.js...', oninput: () => render() })
    const saveBtn = el('button', { class: 'btn primary', disabled: true, onclick: save }, svgIcon('save', 16), 'Simpan')
    const count = () => {
        const n = Object.keys(changes).length
        saveBtn.disabled = !n
        saveBtn.replaceChildren(svgIcon('save', 16), n ? `Simpan (${n})` : 'Simpan')
    }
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
            const i = el('input', { type: 'password', placeholder: 'Tersimpan — isi untuk mengganti', autocomplete: 'off' })
            i.addEventListener('input', () => { i.value ? changes[f.key] = i.value : delete changes[f.key]; mark(f, i, f.key in changes) })
            const eye = el('button', { class: 'btn sm', title: 'Lihat nilai', onclick: async () => {
                if (i.type === 'text') { i.type = 'password'; return }
                const r = await api('/config/reveal', { method: 'POST', body: { key: f.key } })
                i.type = 'text'; i.placeholder = r.value || '(kosong)'
                if (!i.value) { i.value = ''; toast('Nilai sekarang: ' + r.value) }
            } }, svgIcon('eye', 15))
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
        list.replaceChildren(...(out.length ? out : [el('p', { class: 'muted' }, 'Tidak ada pengaturan yang cocok.')]))
        count()
    }

    async function save() {
        if (!Object.keys(changes).length) return
        const r = await api('/config', { method: 'PUT', body: { changes } })
        toast(`${r.changed} pengaturan disimpan (bot membaca ulang config otomatis)`, 'ok')
        if ('BotUtama' in changes) toast('BotUtama berubah — bot restart otomatis.', '')
        for (const k of Object.keys(changes)) delete changes[k]
        fields = (await api('/config')).fields
        render()
    }

    async function raw() {
        const { text } = await api('/config/raw')
        const ta = el('textarea', { class: 'code', spellcheck: 'false' }, text)
        openModal([
            el('div', { class: 'title-ico' }, svgIcon('code', 18), el('h3', { style: 'margin:0' }, 'config.js (Mode Mentah)')),
            el('p', { class: 'muted small' }, 'Syntax dicek sebelum disimpan; backup otomatis ke config.js.bak.'),
            ta,
            el('div', { class: 'row', style: 'margin-top:12px' },
                el('span', { class: 'spacer' }),
                el('button', { class: 'btn', onclick: closeModal }, 'Tutup'),
                el('button', { class: 'btn primary', onclick: async () => { await api('/config/raw', { method: 'PUT', body: { text: ta.value } }); toast('config.js disimpan', 'ok'); closeModal(); views.config(box.replaceChildren() || box) } }, svgIcon('save', 16), 'Simpan')
            )
        ], true)
    }

    box.append(
        el('div', { class: 'top' },
            el('div', { class: 'title-ico' }, svgIcon('config', 20), el('h2', { style: 'margin:0' }, 'Config Bot')),
            el('div', { class: 'row' },
                el('button', { class: 'btn', onclick: raw }, svgIcon('code', 16), 'Mode Mentah'),
                saveBtn
            )
        ),
        el('div', { class: 'card' }, search, list)
    )
    try { fields = (await api('/config')).fields; render() } catch {}
}

// ------------------------------------------------------------ Images View
views.images = async box => {
    const grid = el('div', { class: 'imgs' })
    const pick = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', multiple: true, hidden: true })
    const clean = n => n.replace(/[^\w .()\-]/g, '_').slice(-80)
    const drop = el('div', { class: 'drop', onclick: () => pick.click() },
        svgIcon('upload', 20),
        el('span', {}, 'Tap atau seret gambar ke sini untuk upload (png, jpg, webp, gif · maks 15 MB)')
    )
    let replaceName = null
    const replacer = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true })

    async function send(file, name, overwrite) {
        try { await upload(`/api/images/upload?name=${encodeURIComponent(name)}&overwrite=${overwrite ? 1 : 0}`, file); toast(name + ' berhasil diupload', 'ok') }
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
        grid.replaceChildren(...items.map(it => {
            const url = `/api/images/file?name=${encodeURIComponent(it.name)}&t=${Math.round(it.mtime)}`
            return el('div', { class: 'img' },
                el('div', { class: 'pic', onclick: () => openModal([
                    el('h3', {}, it.name),
                    el('img', { class: 'big', src: url }),
                    el('div', { class: 'row', style: 'margin-top:12px' }, el('span', { class: 'spacer' }), el('button', { class: 'btn', onclick: closeModal }, 'Tutup'))
                ], true) }, el('img', { src: url, loading: 'lazy', alt: it.name })),
                el('div', { class: 'meta' }, el('b', {}, it.name), el('span', { class: 'muted' }, fmtBytes(it.size) + ' · ' + fmtDate(it.mtime))),
                el('div', { class: 'acts' },
                    el('button', { class: 'btn sm', title: 'Ganti isi (nama tetap)', onclick: () => { replaceName = it.name; replacer.click() } }, svgIcon('restart', 14), 'Ganti'),
                    el('a', { class: 'btn sm', href: url + '&dl=1', title: 'Unduh' }, svgIcon('download', 14)),
                    el('button', { class: 'btn sm', title: 'Rename', onclick: async () => { const n = await promptBox('Nama baru', it.name); if (n && n !== it.name) { await api('/images/rename', { method: 'POST', body: { from: it.name, to: n } }); load() } } }, svgIcon('edit', 14)),
                    el('button', { class: 'btn sm danger', title: 'Hapus', onclick: async () => { if (await confirmBox(`Hapus ${it.name}? Fitur bot yang memakainya bisa error.`, 'Hapus')) { await api('/images/delete', { method: 'POST', body: { name: it.name } }); load() } } }, svgIcon('trash', 14))
                )
            )
        }))
        if (!items.length) grid.replaceChildren(el('p', { class: 'muted' }, 'Belum ada gambar di assets/image/.'))
    }

    box.append(
        el('div', { class: 'top' },
            el('div', { class: 'title-ico' }, svgIcon('images', 20), el('h2', { style: 'margin:0' }, 'Gambar Bot')),
            el('span', { class: 'badge' }, 'assets/image/')
        ),
        drop, pick, replacer,
        el('p', { class: 'muted small' }, 'Tombol Ganti mempertahankan nama file agar fitur bot yang memakainya langsung ikut berubah. Format pengganti harus sesuai nama file.'),
        grid
    )
    load()
}

// ------------------------------------------------------------ File Manager View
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
            toast(file.name + ' diupload', 'ok')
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
        openModal([
            el('div', { class: 'title-ico' }, svgIcon('edit', 18), el('h3', { style: 'margin:0' }, p)),
            el('p', { class: 'muted small' }, 'File .js dicek syntax-nya sebelum disimpan.'),
            ta,
            el('div', { class: 'row', style: 'margin-top:12px' },
                el('span', { class: 'spacer' }),
                el('button', { class: 'btn', onclick: closeModal }, 'Tutup'),
                el('button', { class: 'btn primary', onclick: async () => { await api('/fs/write', { method: 'PUT', body: { path: p, text: ta.value } }); toast('Tersimpan', 'ok'); closeModal() } }, svgIcon('save', 16), 'Simpan')
            )
        ], true)
    }

    async function load(p) {
        let r
        try { r = await api('/fs/list?path=' + encodeURIComponent(p)) } catch { return }
        cwd = r.path === '.' ? '' : r.path
        const parts = cwd ? cwd.split('/') : []
        crumbs.replaceChildren(
            el('button', { onclick: () => load('') }, svgIcon('home', 14), 'root'),
            ...parts.flatMap((seg, i) => [
                el('span', { class: 'muted' }, '/'),
                el('button', { onclick: () => load(parts.slice(0, i + 1).join('/')) }, seg)
            ])
        )
        listBox.replaceChildren(...r.items.map(it => {
            const full = join(cwd, it.name)
            const acts = el('div', { class: 'acts' })
            if (!it.dir) acts.append(el('a', { class: 'btn sm', href: dlUrl(full), title: 'Unduh' }, svgIcon('download', 14)))
            if (it.text) acts.append(el('button', { class: 'btn sm', title: 'Edit', onclick: () => edit(full) }, svgIcon('edit', 14)))
            if (it.zip) acts.append(el('button', { class: 'btn sm', title: 'Ekstrak zip', onclick: async () => {
                if (!await confirmBox(`Ekstrak ${it.name} ke folder ini? File yang sama akan ditimpa.`, 'Ekstrak')) return
                const r2 = await api('/fs/unzip', { method: 'POST', body: { path: full } }); toast(`${r2.files} file diekstrak`, 'ok'); load(cwd)
            } }, svgIcon('archive', 14)))
            if (!it.protected) {
                acts.append(
                    el('button', { class: 'btn sm', title: 'Ganti nama', onclick: async () => { const n = await promptBox('Nama baru', it.name); if (n && n !== it.name) { await api('/fs/rename', { method: 'POST', body: { from: full, to: join(cwd, n) } }); load(cwd) } } }, svgIcon('code', 14)),
                    el('button', { class: 'btn sm danger', title: 'Hapus', onclick: async () => { if (await confirmBox(`Hapus ${it.dir ? 'folder' : 'file'} "${it.name}"${it.dir ? ' beserta isinya' : ''}?`, 'Hapus')) { await api('/fs/delete', { method: 'POST', body: { path: full } }); load(cwd) } } }, svgIcon('trash', 14))
                )
            }
            return el('div', { class: 'it' },
                svgIcon(it.dir ? 'files' : 'file', 17),
                el('div', { class: 'nm' + (it.dir ? ' dir' : ''), onclick: () => it.dir ? load(full) : (it.text ? edit(full) : null) }, it.name),
                el('span', { class: 'sz mono' }, it.dir ? '' : fmtBytes(it.size)),
                acts
            )
        }))
        if (!r.items.length) listBox.replaceChildren(el('p', { class: 'muted' }, 'Folder kosong.'))
    }

    box.append(
        el('div', { class: 'top' },
            el('div', { class: 'title-ico' }, svgIcon('files', 20), el('h2', { style: 'margin:0' }, 'File Manager')),
            el('div', { class: 'row' },
                el('button', { class: 'btn', onclick: async () => { const n = await promptBox('Nama folder baru'); if (n) { await api('/fs/mkdir', { method: 'POST', body: { path: join(cwd, n) } }); load(cwd) } } }, svgIcon('plus', 16), 'Folder'),
                el('button', { class: 'btn primary', onclick: () => pick.click() }, svgIcon('upload', 16), 'Upload')
            )
        ),
        pick,
        el('div', { class: 'card' }, crumbs, progBox, listBox),
        el('p', { class: 'muted small' }, 'Upload ke plugins/<folder>/ untuk menambah fitur baru. Arsip .zip dapat diekstrak langsung. Folder sensitif disembunyikan demi keamanan.')
    )
    load('')
}

// ------------------------------------------------------------ Update View
views.update = box => {
    const info = el('div', {}, el('p', { class: 'muted' }, 'Tekan "Cek Update" untuk memeriksa versi terbaru di GitHub.'))
    const log = el('pre', { class: 'log hidden' })
    const optCfg = el('input', { type: 'checkbox' }), optPkg = el('input', { type: 'checkbox' })
    let polling = null

    async function check() {
        info.replaceChildren(el('p', { class: 'muted' }, 'Memeriksa GitHub...'))
        try {
            const r = await api('/update/check', { quiet: true })
            const gitUrl = r.gitUrl || `https://github.com/${r.repo}.git`
            const webUrl = r.webUrl || `https://github.com/${r.repo}`
            info.replaceChildren(
                el('div', { class: 'grid' },
                    el('div', { class: 'stat' }, el('div', { class: 'k' }, 'Versi Terpasang'), el('div', { class: 'v mono' }, r.local)),
                    el('div', { class: 'stat' }, el('div', { class: 'k' }, 'Versi GitHub'), el('div', { class: 'v mono' }, r.remote || '?')),
                    el('div', { class: 'stat' }, el('div', { class: 'k' }, 'Repository'), el('div', { class: 'v mono', style: 'font-size:.95rem' }, `${r.repo}@${r.branch}`))
                ),
                el('div', { class: 'row', style: 'margin-top:10px' },
                    el('a', { class: 'btn sm', href: webUrl, target: '_blank', rel: 'noopener' }, svgIcon('external', 14), gitUrl),
                    el('button', {
                        type: 'button',
                        class: 'btn sm',
                        title: 'Salin URL Git',
                        onclick: () => { navigator.clipboard?.writeText(gitUrl); toast('URL Git disalin: ' + gitUrl, 'ok') }
                    }, svgIcon('copy', 14), 'Salin URL')
                ),
                el('p', { style: 'margin-top:10px' },
                    r.hasUpdate
                        ? el('span', { class: 'badge err' }, svgIcon('alert', 14), 'Tersedia Update Baru')
                        : el('span', { class: 'badge ok' }, svgIcon('check', 14), 'Sudah Versi Terbaru')
                ),
                r.commit && el('p', { class: 'small muted' }, `Commit terakhir ${r.commit.sha} oleh ${r.commit.author || '?'} · ${fmtDate(r.commit.date)} — ${r.commit.message}`),
                r.downloaded && el('p', { class: 'small muted' }, 'Hasil download tersedia di System/Script-Downloader/ (siap diterapkan).')
            )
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
                if (j.status === 'done') { toast('Proses selesai', 'ok'); if (j.type === 'download') check() }
                else toast('Proses gagal, periksa log.', 'err')
            }
        }
        polling = setInterval(tick, 1000); tick()
    }

    box.append(
        el('div', { class: 'top' },
            el('div', { class: 'title-ico' }, svgIcon('update', 20), el('h2', { style: 'margin:0' }, 'Update dari GitHub')),
            el('button', { class: 'btn', onclick: check }, svgIcon('search', 16), 'Cek Update')
        ),
        el('div', { class: 'card' }, info),
        el('div', { class: 'card' },
            el('h3', {}, 'Langkah Update'),
            el('p', { class: 'muted small' }, '1) Download dari GitHub → 2) Terapkan → 3) Restart bot. File lama dibackup ke System/Backup/. database, sessions, dan .env tidak disentuh.'),
            el('div', { class: 'row' },
                el('button', { class: 'btn primary', onclick: () => run('/update/download') }, svgIcon('download', 16), '1. Download'),
                el('button', { class: 'btn primary', onclick: async () => { if (await confirmBox('Terapkan hasil download ke bot? File yang berbeda akan ditimpa (backup dibuat otomatis).', 'Terapkan')) run('/update/apply', { config: optCfg.checked, packageJson: optPkg.checked }) } }, svgIcon('check', 16), '2. Terapkan'),
                el('button', { class: 'btn danger', onclick: restartBot }, svgIcon('restart', 16), '3. Restart')
            ),
            el('div', { style: 'margin-top:12px' },
                el('label', { class: 'small row' }, optCfg, 'Ikut timpa config.js (default: config kamu dipertahankan)'),
                el('label', { class: 'small row' }, optPkg, 'Ikut timpa package.json (default: tidak)')
            ),
            log
        )
    )
    check()
}

// ------------------------------------------------------------ Account View
views.account = box => {
    const old = el('input', { type: 'password', autocomplete: 'current-password' })
    const user = el('input', { type: 'text', value: me.user || '', autocomplete: 'username' })
    const p1 = el('input', { type: 'password', autocomplete: 'new-password' })
    const p2 = el('input', { type: 'password', autocomplete: 'new-password' })
    box.append(
        el('div', { class: 'top' }, el('div', { class: 'title-ico' }, svgIcon('account', 20), el('h2', { style: 'margin:0' }, 'Akun Panel'))),
        el('div', { class: 'card', style: 'max-width:440px' },
            el('label', { class: 'f' }, el('span', {}, 'Password lama'), old),
            el('label', { class: 'f' }, el('span', {}, 'Username'), user),
            el('label', { class: 'f' }, el('span', {}, 'Password baru (min. 8 karakter)'), p1),
            el('label', { class: 'f' }, el('span', {}, 'Ulangi password baru'), p2),
            el('button', { class: 'btn primary', onclick: async () => {
                if (p1.value !== p2.value) return toast('Konfirmasi password tidak sama.', 'err')
                await api('/account', { method: 'POST', body: { oldPassword: old.value, username: user.value.trim(), password: p1.value } })
                toast('Akun diperbarui, silakan login ulang.', 'ok'); setTimeout(boot, 800)
            } }, svgIcon('save', 16), 'Simpan Akun'),
            el('p', { class: 'muted small', style: 'margin-top:10px' }, 'Lupa password? Ketik .konfirm username, password baru di WhatsApp.')
        )
    )
}

window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (me && me.auth && views[h] && h !== current) go(h) })
boot()
})()
