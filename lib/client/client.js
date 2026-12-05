'use strict';

// ==========================================================================
// CLIENT.JS — WebSocket client buat game Tic-Tac-Toe multiplayer
// ==========================================================================
// File ini jalan di BROWSER (bukan Node.js). Tinggal load pakai:
//   <script src="/lib/client/client.js"></script>
// lalu dipakai lewat `window.TicTacToeClient` (atau `require()` kalau
// di-bundle pakai bundler, karena ini di-wrap UMD).
//
// Fitur:
//   - Auto-reconnect kalau koneksi putus (exponential backoff, max 10 detik)
//   - Auto-resume: playerId & kode room disimpan di localStorage, jadi kalau
//     halaman di-reload / koneksi sempat putus, otomatis nyambung balik ke
//     room yang sama tanpa perlu bikin/join room ulang.
//   - Semua event dari server (papan berubah, lawan join, dll) real-time
//     lewat callback, gak perlu polling.
//
// CONTOH PAKAI:
//
//   const client = new TicTacToeClient({
//     url: 'wss://domain-kamu.com',   // opsional, default nebak dari lokasi halaman
//     username: 'Alvin',
//     onOpen:    () => console.log('tersambung ke server'),
//     onCreated: (msg) => console.log('room dibuat:', msg.room.codeRoom),
//     onJoined:  (msg) => console.log('berhasil join room:', msg.room),
//     onState:   (msg) => renderBoard(msg.room),   // dipanggil tiap ada update papan
//     onLeft:    (msg) => console.log('keluar dari room'),
//     onError:   (err) => console.error(err)
//   });
//
//   client.connect();
//   client.createRoom('Alvin');           // bikin room baru (jadi 'X')
//   // atau: client.joinRoom('AB12C', 'Alvin');   // gabung room yang ada (jadi 'O')
//   client.makeMove(4);                   // taruh simbol di kotak index 4
//   client.restart();                     // main ulang di room yang sama
//   client.leave();                       // keluar dari room
//   client.disconnect();                  // tutup koneksi manual (gak auto-reconnect)
// ==========================================================================

(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.TicTacToeClient = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const STORAGE_KEY_PLAYER = 'ttt_player_id';
    const STORAGE_KEY_ROOM = 'ttt_room_code';

    function noop() {}

    function safeLocalStorageGet(key) {
        try {
            return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
        } catch {
            return null;
        }
    }

    function safeLocalStorageSet(key, value) {
        try {
            if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
        } catch {
            // localStorage gak tersedia (mis. private mode) — abaikan aja,
            // fitur resume otomatis cuma gak jalan, sisanya tetap normal.
        }
    }

    function makeFallbackId() {
        return 'p-' + Date.now() + '-' + Math.random().toString(16).slice(2);
    }

    function loadOrCreatePlayerId() {
        let id = safeLocalStorageGet(STORAGE_KEY_PLAYER);
        if (!id) {
            id = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
                ? crypto.randomUUID()
                : makeFallbackId();
            safeLocalStorageSet(STORAGE_KEY_PLAYER, id);
        }
        return id;
    }

    function defaultUrl() {
        if (typeof window === 'undefined' || !window.location) return 'ws://localhost:3001';
        const proto = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
        return proto + window.location.host;
    }

    class TicTacToeClient {
        constructor(options = {}) {
            this.url = options.url || defaultUrl();
            this.username = options.username || 'Player';
            this.playerId = options.playerId || loadOrCreatePlayerId();
            this.code = options.code || safeLocalStorageGet(STORAGE_KEY_ROOM) || null;
            this.symbol = null;
            this.room = null;

            this.maxReconnectDelay = options.maxReconnectDelay || 10000;
            this.reconnectAttempts = 0;
            this._manualClose = false;
            this.ws = null;

            this.onOpen = options.onOpen || noop;
            this.onClose = options.onClose || noop;
            this.onError = options.onError || noop;
            this.onCreated = options.onCreated || noop;
            this.onJoined = options.onJoined || noop;
            this.onResumed = options.onResumed || noop;
            this.onState = options.onState || noop;
            this.onLeft = options.onLeft || noop;
        }

        // Buka koneksi WebSocket. Kalau sebelumnya udah pernah gabung room
        // (tersimpan di localStorage), otomatis kirim 'resume' begitu konek.
        connect() {
            this._manualClose = false;
            this.ws = new WebSocket(this.url);

            this.ws.addEventListener('open', () => {
                this.reconnectAttempts = 0;
                this.onOpen();

                const savedCode = this.code || safeLocalStorageGet(STORAGE_KEY_ROOM);
                if (savedCode && this.playerId) {
                    this._send({ type: 'resume', code: savedCode, playerId: this.playerId });
                }
            });

            this.ws.addEventListener('message', (event) => {
                let msg;
                try {
                    msg = JSON.parse(event.data);
                } catch {
                    return;
                }
                this._handleMessage(msg);
            });

            this.ws.addEventListener('close', () => {
                this.onClose();
                if (!this._manualClose) this._scheduleReconnect();
            });

            this.ws.addEventListener('error', (err) => {
                this.onError(err);
            });
        }

        _scheduleReconnect() {
            const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), this.maxReconnectDelay);
            this.reconnectAttempts++;
            setTimeout(() => {
                if (!this._manualClose) this.connect();
            }, delay);
        }

        _send(payload) {
            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                this.ws.send(JSON.stringify(payload));
            }
        }

        _handleMessage(msg) {
            switch (msg.type) {
                case 'created':
                    this.code = msg.room && msg.room.codeRoom;
                    this.symbol = msg.symbol;
                    if (msg.playerId) {
                        this.playerId = msg.playerId;
                        safeLocalStorageSet(STORAGE_KEY_PLAYER, this.playerId);
                    }
                    this.room = msg.room;
                    safeLocalStorageSet(STORAGE_KEY_ROOM, this.code || '');
                    this.onCreated(msg);
                    break;

                case 'joined':
                    this.code = msg.room && msg.room.codeRoom;
                    this.symbol = msg.symbol;
                    this.room = msg.room;
                    safeLocalStorageSet(STORAGE_KEY_ROOM, this.code || '');
                    this.onJoined(msg);
                    break;

                case 'resumed':
                    this.symbol = msg.symbol;
                    this.room = msg.room;
                    this.onResumed(msg);
                    break;

                case 'state':
                    this.room = msg.room;
                    if (msg.symbol) this.symbol = msg.symbol;
                    if (msg.deleted) safeLocalStorageSet(STORAGE_KEY_ROOM, '');
                    this.onState(msg);
                    break;

                case 'left':
                    safeLocalStorageSet(STORAGE_KEY_ROOM, '');
                    this.room = null;
                    this.code = null;
                    this.onLeft(msg);
                    break;

                case 'pong':
                    break;

                case 'error':
                    this.onError(new Error(msg.error));
                    break;

                default:
                    break;
            }
        }

        // Bikin room baru. Pemain ini otomatis jadi simbol 'X'.
        createRoom(username) {
            this.username = username || this.username;
            this._send({ type: 'create', username: this.username, playerId: this.playerId });
        }

        // Gabung ke room yang udah ada pakai kode 5 karakter. Jadi simbol 'O'.
        joinRoom(code, username) {
            this.username = username || this.username;
            this._send({ type: 'join', code: String(code || '').toUpperCase(), username: this.username, playerId: this.playerId });
        }

        // Taruh simbol di kotak `index` (0-8).
        makeMove(index) {
            this._send({ type: 'move', code: this.code, playerId: this.playerId, index });
        }

        // Main ulang di room yang sama (papan direset).
        restart() {
            this._send({ type: 'restart', code: this.code, playerId: this.playerId });
        }

        // Keluar dari room. Kalau kamu pembuat room (X), room ikut dibubarkan.
        leave() {
            this._send({ type: 'leave', code: this.code, playerId: this.playerId });
        }

        // Tutup koneksi secara sengaja (gak akan auto-reconnect).
        disconnect() {
            this._manualClose = true;
            if (this.ws) this.ws.close();
        }
    }

    return TicTacToeClient;
}));
