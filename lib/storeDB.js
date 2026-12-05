const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'database', 'store.json');

const defaultData = () => ({
    sc: [],
    panel: [],
    akunff: {
        prime1: [], prime2: [], prime3: [], prime4: [],
        prime5: [], prime6: [], prime7: [], prime8: []
    },
    akunml: []
});

const PRIME_KEYS = Object.keys(defaultData().akunff);

function ensureDB() {
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(DB_PATH)) fs.writeFileSync(DB_PATH, JSON.stringify(defaultData(), null, 2));
}

function readDB() {
    ensureDB();
    try {
        const raw = fs.readFileSync(DB_PATH, 'utf-8');
        const data = JSON.parse(raw);
        // Merge sama default biar aman kalau ada field baru yang belum ada di file lama
        return {
            ...defaultData(),
            ...data,
            akunff: { ...defaultData().akunff, ...(data.akunff || {}) }
        };
    } catch (e) {
        return defaultData();
    }
}

function writeDB(data) {
    ensureDB();
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

function genId(prefix) {
    return `${prefix}_${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
}

module.exports = { readDB, writeDB, genId, PRIME_KEYS };
