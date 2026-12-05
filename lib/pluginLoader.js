'use strict';
// =====================================================================
// pluginLoader.js — pemuat plugin REKURSIF (folder per tag) + deteksi otomatis.
//
//   plugins/
//     ai/        AI-gpt3.js ...
//     bug/       bug-crasher.js ...
//     main/      menu.js ...
//     <tag baru> otomatis dikenali begitu foldernya dibuat
//
// Yang dikerjakan modul ini:
//  1. Baca SEMUA *.js di plugins/ sampai ke subfolder (kedalaman bebas).
//  2. Pantau perubahan: file baru / diedit / dihapus / dipindah antar folder,
//     dan FOLDER TAG baru, semuanya terdeteksi sendiri tanpa restart.
//  3. Kunci di global.plugins tetap NAMA FILE (mis. "menu.js") seperti sebelum
//     ada subfolder, jadi stat, menu, dan plugin lain yang membaca global.plugins
//     tidak perlu diubah. Kalau ada 2 file bernama sama di folder berbeda, yang
//     kedua memakai kunci "folder/nama.js" dan muncul peringatan di console.
//  4. KOMPATIBILITAS: plugin lama ditulis untuk letak datar (plugins/x.js), jadi
//     require('../lib/..'), path.join(__dirname,'../tmp') dan require('./saudara')
//     tetap bekerja walau file-nya sekarang di plugins/<tag>/x.js. Plugin yang
//     ditulis untuk kedalaman baru (require('../../lib/..')) juga tetap jalan.
//  5. folderFor(): tebak folder tag sebuah plugin dari handler.tags (atau awalan
//     nama file) -- dipakai panel & plugin postplugins untuk menaruh file baru.
// =====================================================================
const fs = require('fs');
const path = require('path');
const Module = require('module');

const isJs = f => /\.js$/i.test(f);
const SKIP_DIR = name => name.startsWith('.') || name === 'node_modules';

// ---------------------------------------------------------------- tag -> folder
const PREFIX_FOLDER = {
    tool: 'tools', tools: 'tools', game: 'game', fun: 'fun', group: 'group', rpg: 'rpg',
    rpgg: 'rpgg', rpgabsen: 'rpgabsen', owner: 'owner', info: 'info', upswgc: 'group',
    websocket: 'system', system: 'system'
};

function safeFolder(name) {
    return String(name || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
}

/** Tag pertama dari handler.tags / tags: [...] (teks sumber, tanpa menjalankan plugin). */
function firstTag(source) {
    const t = String(source || '');
    const m = t.match(/(?:handler|[A-Za-z_$][\w$]*)\.tags\s*=\s*\[([^\]]*)\]/) || t.match(/\btags\s*:\s*\[([^\]]*)\]/);
    if (!m) return '';
    const first = m[1].split(',').map(s => s.replace(/['"`\s]/g, '')).filter(Boolean)[0];
    return safeFolder(first);
}

/** Folder tag untuk sebuah plugin: tag di dalam file > awalan nama file > "lainnya". */
function folderFor(source, filename) {
    const byTag = firstTag(source);
    if (byTag) return byTag;
    const base = path.basename(String(filename || ''), path.extname(String(filename || '')));
    if (!base) return 'lainnya';
    if (base.startsWith('_')) return 'system'; // plugin event/otomatis (_antilink, _autosticker, ...)
    const prefix = safeFolder(base.split(/[-_.]/)[0]);
    return PREFIX_FOLDER[prefix] || prefix || 'lainnya';
}

// ------------------------------------------------------------------ util file
function walk(dir, out = []) {
    let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
    ents.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of ents) {
        if (SKIP_DIR(e.name)) continue;
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p, out);
        else if (e.isFile() && isJs(e.name)) out.push(p);
    }
    return out;
}

// ------------------------------------------------------------------- pemuat
function createLoader({ root, chalk, syntaxError, target }) {
    const ROOT = path.resolve(root);
    const paint = (fn, s) => (chalk && chalk[fn] ? chalk[fn](s) : s);
    const tag = (bg, text) => (chalk && chalk[bg] ? chalk[bg].black(` ${text} `) : `[ ${text} ]`);
    const say = (kind, ...parts) => console.log(kind + ' ' + parts.join(' '));

    fs.mkdirSync(ROOT, { recursive: true });
    const plugins = target || {};            // {kunci: modul}, ini yang dipakai sebagai global.plugins
    const keyOf = new Map();                 // path asli -> kunci
    const fileOf = new Map();                // kunci -> path asli
    const byBase = new Map();                // nama file -> path asli (buat require('./saudara'))
    const watchers = new Map();              // folder -> FSWatcher
    const timers = new Map();
    const under = abs => abs === ROOT || abs.startsWith(ROOT + path.sep);
    const nested = abs => under(abs) && path.dirname(abs) !== ROOT;
    const rel = abs => path.relative(ROOT, abs).split(path.sep).join('/');

    // -- Hook sekali jalan: file di subfolder dikompilasi seolah-olah ada di plugins/ (datar)
    if (!Module.__harpsPluginHook) {
        Module.__harpsPluginHook = true;
        const origJs = Module._extensions['.js'];
        Module._extensions['.js'] = function (module, filename) {
            const root0 = Module.__harpsPluginRoot;
            if (root0 && filename.startsWith(root0 + path.sep) && path.dirname(filename) !== root0) {
                const fake = path.join(root0, path.basename(filename));
                module.__pluginReal = filename;
                module.filename = fake;
                module.paths = Module._nodeModulePaths(path.dirname(fake));
                let src = fs.readFileSync(filename, 'utf8');
                if (src.charCodeAt(0) === 0xFEFF) src = src.slice(1);
                return module._compile(src, fake);
            }
            return origJs(module, filename);
        };
        const origResolve = Module._resolveFilename;
        Module._resolveFilename = function (request, parent, isMain, options) {
            try {
                return origResolve.call(this, request, parent, isMain, options);
            } catch (err) {
                const relative = typeof request === 'string' && /^\.{1,2}([\\/]|$)/.test(request);
                if (!err || err.code !== 'MODULE_NOT_FOUND' || !relative || !parent || !parent.__pluginReal) throw err;
                // 1) relatif ke letak ASLI file (plugin ditulis untuk kedalaman folder baru)
                try { return origResolve.call(this, path.resolve(path.dirname(parent.__pluginReal), request), parent, isMain, options); } catch { /* lanjut */ }
                // 2) plugin saudara di folder tag lain: cari lewat nama file
                const reg = Module.__harpsPluginIndex;
                const base = path.basename(request);
                const hit = reg && (reg.get(base) || reg.get(base + '.js'));
                if (hit) return hit;
                throw err;
            }
        };
    }
    Module.__harpsPluginRoot = ROOT;
    Module.__harpsPluginIndex = byBase;

    function assignKey(abs) {
        if (keyOf.has(abs)) return keyOf.get(abs);
        const base = path.basename(abs);
        let key = base;
        if (fileOf.has(key) && fileOf.get(key) !== abs) {
            key = rel(abs);
            say(tag('bgYellow', 'PLUGIN'), paint('yellow', 'Nama file kembar:'), paint('cyan', rel(abs)), paint('yellow', '(sudah ada ' + rel(fileOf.get(base)) + ') -> kunci ' + key));
        }
        keyOf.set(abs, key); fileOf.set(key, abs);
        if (!byBase.has(base)) byBase.set(base, abs);
        return key;
    }

    function drop(abs) {
        const key = keyOf.get(abs);
        if (key === undefined) return false;
        delete plugins[key];
        keyOf.delete(abs); fileOf.delete(key);
        const base = path.basename(abs);
        if (byBase.get(base) === abs) {
            byBase.delete(base);
            for (const [other, k] of keyOf) if (path.basename(other) === base) { byBase.set(base, other); break; }
        }
        delete require.cache[abs];
        return true;
    }

    function sortPlugins() {
        const sorted = Object.entries(plugins).sort(([a], [b]) => a.localeCompare(b));
        for (const k of Object.keys(plugins)) delete plugins[k];
        for (const [k, v] of sorted) plugins[k] = v;
    }

    function load(abs, { reload = false } = {}) {
        const key = assignKey(abs);
        const label = rel(abs);
        if (reload) {
            delete require.cache[abs];
            const err = syntaxError ? syntaxError(fs.readFileSync(abs), key) : null;
            if (err) { say(tag('bgRed', 'ERROR'), paint('red', 'Syntax Error di'), paint('cyan', label) + '\n' + err); return false; }
        }
        try {
            plugins[key] = require(abs);
            if (reload) say(tag('bgGreen', 'PLUGIN'), paint('green', '↻ Dimuat ulang:'), paint('cyan', label));
            return true;
        } catch (e) {
            say(tag('bgRed', 'ERROR'), paint('red', 'Gagal memuat'), paint('cyan', label), '➜', paint('yellow', e.message));
            delete plugins[key];
            return false;
        } finally { if (reload) sortPlugins(); }
    }

    function unloadUnder(abs) {
        const gone = [...keyOf.keys()].filter(f => f === abs || f.startsWith(abs + path.sep));
        for (const f of gone) { const label = rel(f); if (drop(f)) say(tag('bgRed', 'PLUGIN'), paint('red', '🗑️ Dihapus/dipindah:'), paint('yellow', label)); }
        if (gone.length) sortPlugins();
    }

    // -------------------------------------------------------- pemantau folder
    function watchDir(dir) {
        if (watchers.has(dir)) return;
        let w; try { w = fs.watch(dir, (ev, name) => onEvent(dir, name)); } catch { return; }
        w.on('error', () => { try { w.close(); } catch { /* sudah tertutup */ } watchers.delete(dir); });
        watchers.set(dir, w);
    }
    function watchTree(dir) {
        watchDir(dir);
        let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { /* hilang */ }
        for (const e of ents) if (e.isDirectory() && !SKIP_DIR(e.name)) watchTree(path.join(dir, e.name));
    }
    function closeTree(dir) {
        for (const [d, w] of [...watchers]) {
            if (d === dir || d.startsWith(dir + path.sep)) { try { w.close(); } catch { /* sudah tertutup */ } watchers.delete(d); }
        }
    }
    function onEvent(dir, name) {
        if (!name) { resyncAll(); return; }
        const abs = path.join(dir, String(name));
        clearTimeout(timers.get(abs));
        timers.set(abs, setTimeout(() => { timers.delete(abs); handle(abs); }, 120));
    }
    function handle(abs) {
        if (!under(abs)) return;
        let st = null; try { st = fs.statSync(abs); } catch { /* sudah tidak ada */ }
        if (!st) { closeTree(abs); unloadUnder(abs); return; }
        if (st.isDirectory()) {
            if (SKIP_DIR(path.basename(abs))) return;
            watchTree(abs);                                  // folder tag baru langsung dipantau
            const files = walk(abs);
            if (files.length) say(tag('bgCyan', 'PLUGIN'), paint('cyan', '📁 Folder terdeteksi:'), paint('white', rel(abs)) + ' (' + files.length + ' plugin)');
            for (const f of files) assignKey(f);
            for (const f of files) load(f, { reload: true });
            return;
        }
        if (st.isFile() && isJs(abs) && !SKIP_DIR(path.basename(abs))) {
            // file dipindah antar folder: kunci lama (path lama) dibersihkan oleh event "hilang" di folder asal
            load(abs, { reload: true });
        }
    }
    function resyncAll() {
        const now = new Set(walk(ROOT));
        for (const f of [...keyOf.keys()]) if (!now.has(f)) { drop(f); }
        for (const f of now) assignKey(f);
        for (const f of now) if (!plugins[keyOf.get(f)]) load(f, { reload: true });
        watchTree(ROOT); sortPlugins();
    }

    // ------------------------------------------------------------- API publik
    function loadAll() {
        const files = walk(ROOT);
        for (const f of files) assignKey(f);   // daftarkan semua nama dulu supaya require('./saudara') ketemu walau urutan muat beda
        for (const f of files) load(f);
        sortPlugins();
        return Object.keys(plugins).length;
    }
    /** Cari path asli plugin dari "menu.js", "menu", "plugins/menu.js", "main/menu.js". */
    function resolve(name) {
        let n = String(name || '').trim().replace(/\\/g, '/').replace(/^\.?\/*/, '').replace(/^plugins\//, '');
        if (!n) return null;
        const cands = [n, n + '.js'];
        for (const c of cands) {
            const direct = path.resolve(ROOT, c);
            if (under(direct) && fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
            if (fileOf.has(c)) return fileOf.get(c);
            if (byBase.has(c)) return byBase.get(c);
        }
        return null;
    }
    /** Tulis plugin baru ke folder tag yang sesuai (dibuat otomatis kalau belum ada). */
    function place(filename, buffer) {
        const base = path.basename(String(filename));
        const folder = folderFor(Buffer.isBuffer(buffer) ? buffer.toString('utf8') : String(buffer), base);
        const dir = path.join(ROOT, folder);
        fs.mkdirSync(dir, { recursive: true });
        const dest = path.join(dir, base);
        fs.writeFileSync(dest, buffer);
        return { folder, path: dest, rel: rel(dest) };
    }
    function reload(event, filename) { // kompatibel dengan global.reload(event, filename) lama
        if (!filename) { resyncAll(); return; }
        handle(path.resolve(ROOT, String(filename)));
    }
    function start() {
        const n = loadAll();
        watchTree(ROOT);
        return n;
    }
    return { start, loadAll, reload, resolve, place, files: () => walk(ROOT), root: ROOT, plugins, rel, resync: resyncAll };
}

module.exports = { createLoader, folderFor, firstTag, walk, isJs, safeFolder };
