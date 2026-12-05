// index.js — pengendali panel web: nyalakan/matikan server + tunnel + monitor.
const http = require('http')
const store = require('./store')
const tunnel = require('./tunnel')
const monitor = require('./monitor')
const { createApp } = require('./server')

let server = null
let app = null
let state = { running: false, mode: null, url: null, port: null, startedAt: null, starting: false }

const basePort = () => Number(global.webPort) || 3100

// Pastikan monitor segera menempel ke global.conn bila sudah ada
monitor.ensureAttached()

function listen(application, mode) {
    return new Promise((resolve, reject) => {
        const candidates = mode === 'domain' ? [basePort()] : Array.from({ length: 20 }, (_, i) => basePort() + i)
        const tryNext = () => {
            const port = candidates.shift()
            if (port === undefined) return reject(new Error(mode === 'domain'
                ? `Port ${basePort()} sedang dipakai. Ubah global.webPort di config.js (dan arahkan service tunnel ke port itu).`
                : 'Tidak ada port kosong untuk panel web.'))
            const srv = http.createServer(application)
            srv.once('error', e => (e.code === 'EADDRINUSE' ? tryNext() : reject(e)))
            srv.listen(port, '127.0.0.1', () => { srv.removeAllListeners('error'); resolve({ srv, port }) })
        }
        tryNext()
    })
}

function restartBot() {
    if (process.send) process.send('reset')
    else process.exit(0)
}

async function start(mode, log = () => {}) {
    if (state.running || state.starting) throw new Error('Panel web sudah aktif / sedang dinyalakan.')
    if (mode !== 'random' && mode !== 'domain') throw new Error('Mode tidak dikenal.')
    let cfg = null
    if (mode === 'domain') {
        cfg = store.read().tunnel
        if (!cfg || !cfg.domain || !cfg.token) throw new Error('NO_DOMAIN_CONFIG')
    }
    state.starting = true
    try {
        monitor.ensureAttached()
        app = createApp({ status: () => ({ ...publicState() }), restart: restartBot })
        const { srv, port } = await listen(app, mode)
        server = srv
        log(`Server panel siap di port ${port}`)
        let url
        try {
            url = mode === 'random' ? await tunnel.startRandom(port, log) : await tunnel.startDomain(cfg.token, cfg.domain, log)
        } catch (e) {
            await closeServer()
            throw e
        }
        state = { running: true, mode, url, port, startedAt: Date.now(), starting: false }
        store.patch({ enabled: true, mode })
        monitor.pushActivity('sys', 'Panel Web Aktif', `Mode ${mode} · ${url}`, 'WebPanel')
        return url
    } finally {
        state.starting = false
    }
}

function closeServer() {
    return new Promise(resolve => {
        if (!server) return resolve()
        const s = server
        server = null
        s.close(() => resolve())
        if (s.closeAllConnections) s.closeAllConnections()
    })
}

async function stop() {
    tunnel.stop()
    if (app && app.locals.destroySessions) app.locals.destroySessions()
    await closeServer()
    app = null
    state = { running: false, mode: null, url: null, port: null, startedAt: null, starting: false }
    store.patch({ enabled: false })
    monitor.pushActivity('sys', 'Panel Web Dimatikan', 'Server & tunnel ditutup.', 'WebPanel')
}

function publicState() {
    return { running: state.running, mode: state.mode, url: state.url, port: state.port, startedAt: state.startedAt }
}

function saveDomain(domain, token) {
    domain = String(domain || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
    if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(domain)) throw new Error('Format domain tidak valid. Contoh: panel.domainku.com')
    token = String(token || '').trim()
    if (token.length < 40 || /\s/.test(token)) throw new Error('Token tunnel tidak valid (salah salin?).')
    store.patch({ tunnel: { domain, token } })
    return domain
}

module.exports = {
    start, stop, saveDomain, status: publicState,
    attachConn: monitor.attachConn,
    isRunning: () => state.running, isStarting: () => state.starting,
    hasDomainConfig: () => { const t = store.read().tunnel; return !!(t && t.domain && t.token) },
    getDomain: () => (store.read().tunnel || {}).domain || null,
    hasCredentials: store.hasCredentials,
    setCredentials: store.setCredentials,
    getUser: store.getUser,
    wasEnabled: () => { const d = store.read(); return { enabled: !!d.enabled, mode: d.mode } },
    port: basePort
}
