'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATABASE_DIR = path.join(ROOT_DIR, 'database');
const DATABASE_FILE = path.join(DATABASE_DIR, 'dataPlugins.json');

const SESSION_TIME = 5 * 60 * 1000;
const ROOM_LENGTH = 5;
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOT_KEY = 'Tictactoe Code Room';

function ensureDatabase() {
    if (!fs.existsSync(DATABASE_DIR)) {
        fs.mkdirSync(DATABASE_DIR, { recursive: true });
    }

    if (!fs.existsSync(DATABASE_FILE)) {
        fs.writeFileSync(
            DATABASE_FILE,
            JSON.stringify({ [ROOT_KEY]: {} }, null, 2),
            'utf8'
        );
    }
}

function readDatabase() {
    ensureDatabase();

    try {
        const raw = fs.readFileSync(DATABASE_FILE, 'utf8');
        if (!raw.trim()) return { [ROOT_KEY]: {} };

        const data = JSON.parse(raw);
        if (!data || typeof data !== 'object') {
            return { [ROOT_KEY]: {} };
        }

        if (!data[ROOT_KEY] || typeof data[ROOT_KEY] !== 'object') {
            data[ROOT_KEY] = {};
        }

        return data;
    } catch (error) {
        console.error('[TTT DB] JSON rusak:', error.message);

        try {
            fs.copyFileSync(
                DATABASE_FILE,
                `${DATABASE_FILE}.broken-${Date.now()}`
            );
        } catch {}

        const fresh = { [ROOT_KEY]: {} };
        writeDatabase(fresh);
        return fresh;
    }
}

function writeDatabase(data) {
    ensureDatabase();
    const temp = `${DATABASE_FILE}.tmp`;

    try {
        fs.writeFileSync(temp, JSON.stringify(data, null, 2), 'utf8');
        fs.renameSync(temp, DATABASE_FILE);
    } catch (error) {
        try {
            if (fs.existsSync(temp)) fs.unlinkSync(temp);
        } catch {}
        throw error;
    }
}

function normalizeRoomCode(code) {
    if (!code) return null;
    return String(code)
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
}

function generateRoomCode() {
    let code = '';
    for (let i = 0; i < ROOM_LENGTH; i++) {
        code += ROOM_CHARS[crypto.randomInt(0, ROOM_CHARS.length)];
    }
    return code;
}

function cleanupExpiredRooms() {
    const data = readDatabase();
    const now = Date.now();
    let changed = false;

    for (const code of Object.keys(data[ROOT_KEY])) {
        const room = data[ROOT_KEY][code];
        if (!room || Number(room.expiresAt) <= now) {
            delete data[ROOT_KEY][code];
            changed = true;
            console.log(`[TTT DB] Room ${code} dihapus karena expired.`);
        }
    }

    if (changed) writeDatabase(data);
    return data;
}

function createRoom(username, extra = {}) {
    const data = cleanupExpiredRooms();
    let code;

    do {
        code = generateRoomCode();
    } while (data[ROOT_KEY][code]);

    const createdAt = Date.now();
    const expiresAt = createdAt + SESSION_TIME;

    const room = {
        Username: String(username || 'Unknown'),
        'Code Room': code,
        'Sesi waktu': 300,
        createdAt,
        expiresAt,
        status: 'waiting',
        ...extra
    };

    data[ROOT_KEY][code] = room;
    writeDatabase(data);

    console.log(`[TTT DB] Room ${code} dibuat oleh ${room.Username}.`);
    return room;
}

function getRoom(code) {
    const normalized = normalizeRoomCode(code);
    if (!normalized) return null;

    const data = cleanupExpiredRooms();
    return data[ROOT_KEY][normalized] || null;
}

function hasRoom(code) {
    return Boolean(getRoom(code));
}

function updateRoom(code, updates = {}) {
    const normalized = normalizeRoomCode(code);
    if (!normalized) return null;

    const data = cleanupExpiredRooms();
    if (!data[ROOT_KEY][normalized]) return null;

    data[ROOT_KEY][normalized] = {
        ...data[ROOT_KEY][normalized],
        ...updates
    };

    writeDatabase(data);
    return data[ROOT_KEY][normalized];
}

function deleteRoom(code) {
    const normalized = normalizeRoomCode(code);
    if (!normalized) return false;

    const data = readDatabase();
    if (!data[ROOT_KEY][normalized]) return false;

    delete data[ROOT_KEY][normalized];
    writeDatabase(data);
    console.log(`[TTT DB] Room ${normalized} dihapus.`);
    return true;
}

function getRemainingTime(code) {
    const room = getRoom(code);
    if (!room) return 0;
    return Math.max(0, Number(room.expiresAt) - Date.now());
}

function getAllRooms() {
    return cleanupExpiredRooms()[ROOT_KEY];
}

ensureDatabase();

const cleanupTimer = setInterval(() => {
    try {
        cleanupExpiredRooms();
    } catch (error) {
        console.error('[TTT DB] Cleanup error:', error.message);
    }
}, 30 * 1000);

if (cleanupTimer.unref) cleanupTimer.unref();

module.exports = {
    ROOT_KEY,
    DATABASE_DIR,
    DATABASE_FILE,
    SESSION_TIME,
    ROOM_LENGTH,
    ROOM_CHARS,
    ensureDatabase,
    readDatabase,
    writeDatabase,
    normalizeRoomCode,
    generateRoomCode,
    cleanupExpiredRooms,
    createRoom,
    getRoom,
    hasRoom,
    updateRoom,
    deleteRoom,
    getRemainingTime,
    getAllRooms
};
