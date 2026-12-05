// tunnel.js — mengelola cloudflared (Cloudflare Tunnel).
//   random : "quick tunnel" -> URL acak https://xxxx.trycloudflare.com (tanpa akun/domain)
//   domain : "named tunnel" -> domain sendiri, pakai token dari Cloudflare Zero Trust
const fs = require('fs')
const path = require('path')
const os = require('os')
const { spawn, execFile } = require('child_process')
const fetch = require('node-fetch')
const store = require('./store')

const ROOT = path.resolve(__dirname, '..', '..')
const BIN_DIR = path.join(ROOT, 'System', 'bin')
const LOCAL_BIN = path.join(BIN_DIR, process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared')

let proc = null

function run(cmd, args) {
    return new Promise(resolve => {
        execFile(cmd, args, { timeout: 8000 }, (err, stdout) => resolve(err ? null : String(stdout)))
    })
}

async function findBinary() {
    if (fs.existsSync(LOCAL_BIN)) return LOCAL_BIN
    if (await run('cloudflared', ['--version'])) return 'cloudflared'
    return null
}

async function ensureBinary(log = () => {}) {
    const found = await findBinary()
    if (found) return found
    if (process.platform !== 'linux') {
        throw new Error('cloudflared belum terpasang. Install manual dari https://github.com/cloudflare/cloudflared/releases lalu coba lagi.')
    }
    const archMap = { x64: 'amd64', arm64: 'arm64', arm: 'arm', ia32: '386' }
    const arch = archMap[process.arch]
    if (!arch) throw new Error(`Arsitektur ${process.arch} tidak didukung untuk unduh otomatis cloudflared.`)
    const url = `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${arch}`
    log('Mengunduh cloudflared (sekali saja)...')
    fs.mkdirSync(BIN_DIR, { recursive: true })
    const res = await fetch(url, { redirect: 'follow' })
    if (!res.ok) throw new Error(`Gagal unduh cloudflared (HTTP ${res.status}).`)
    const tmp = LOCAL_BIN + '.part'
    await new Promise((resolve, reject) => {
        const ws = fs.createWriteStream(tmp)
        res.body.pipe(ws)
        res.body.on('error', reject)
        ws.on('finish', resolve)
        ws.on('error', reject)
    })
    fs.chmodSync(tmp, 0o755)
    fs.renameSync(tmp, LOCAL_BIN)
    return LOCAL_BIN
}

// Bunuh cloudflared sisa proses lama (mis. bot restart paksa).
function killStale() {
    const pid = store.read().tunnelPid
    if (!pid) return
    try {
        if (process.platform === 'linux') {
            const cmd = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8')
            if (!/cloudflared/i.test(cmd)) { store.patch({ tunnelPid: null }); return }
        }
        process.kill(pid, 'SIGTERM')
    } catch {}
    store.patch({ tunnelPid: null })
}

function stop() {
    if (proc) {
        try { proc.kill('SIGTERM') } catch {}
        proc = null
    }
    store.patch({ tunnelPid: null })
}

function isRunning() { return !!proc && proc.exitCode === null }

function launch(bin, args, env, { match, timeoutMs, onLine }) {
    return new Promise((resolve, reject) => {
        let finished = false
        const child = spawn(bin, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
        proc = child
        store.patch({ tunnelPid: child.pid })
        const done = (err, val) => {
            if (finished) return
            finished = true
            clearTimeout(timer)
            err ? reject(err) : resolve(val)
        }
        const timer = setTimeout(() => {
            stop()
            done(new Error('Tunnel tidak merespons dalam waktu yang ditentukan. Cek koneksi internet server.'))
        }, timeoutMs)
        let buf = ''
        const feed = chunk => {
            buf += chunk.toString()
            const lines = buf.split('\n')
            buf = lines.pop()
            for (const line of lines) {
                onLine && onLine(line)
                const v = match(line)
                if (v) done(null, v)
            }
        }
        child.stdout.on('data', feed)
        child.stderr.on('data', feed)
        child.on('error', e => done(e))
        child.on('exit', code => {
            if (proc === child) { proc = null; store.patch({ tunnelPid: null }) }
            done(new Error(`cloudflared berhenti (kode ${code}).`))
        })
    })
}

async function startRandom(port, log) {
    killStale()
    const bin = await ensureBinary(log)
    log('Membuat tunnel acak...')
    return launch(bin, ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', `http://127.0.0.1:${port}`], {}, {
        timeoutMs: 60000,
        match: line => (line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i) || [])[0]
    })
}

async function startDomain(token, domain, log) {
    killStale()
    const bin = await ensureBinary(log)
    log('Menyambungkan tunnel ke domain Anda...')
    // Token lewat env supaya tidak terlihat di daftar proses (ps).
    await launch(bin, ['tunnel', '--no-autoupdate', '--protocol', 'http2', 'run'], { TUNNEL_TOKEN: token }, {
        timeoutMs: 45000,
        match: line => /Registered tunnel connection/i.test(line) ? true : null
    })
    return `https://${domain}`
}

process.on('exit', () => { try { proc && proc.kill('SIGTERM') } catch {} })

module.exports = { startRandom, startDomain, stop, isRunning, killStale, findBinary }
