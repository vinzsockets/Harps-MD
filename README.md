<div align="center">

<img src="https://raw.githubusercontent.com/vinzsockets/Assets/refs/heads/main/Proyek%20Baru%20268%20%5BB4AFE48%5D.png?token=GHSAT0AAAAAAETEP6DGJJHSKPRRREKKX2HQ2YTULHA" alt="HARPS-MD Banner" width="100%" />

<br />

# 𝓦𝓮𝓵𝓬𝓸𝓶𝓮 𝓽𝓸 𝓗𝓐𝓡𝓟𝓢-𝓜𝓓
### *Next-Generation Multi-Device WhatsApp Bot Engine*

![NodeJS](https://img.shields.io/badge/Node.js-18.x%2B-green?style=for-the-badge&logo=node.js)
![Baileys](https://img.shields.io/badge/Baileys-Multi--Device%20Latest%20(v6.7%2B%20/%20v7)-blue?style=for-the-badge&logo=whatsapp)
![Database](https://img.shields.io/badge/Database-SQLite%20%7C%20MongoDB%20%7C%20LowDB-orange?style=for-the-badge)
![Status](https://img.shields.io/badge/Status-Active%20&%20Stable-brightgreen?style=for-the-badge)

*“Automasi cerdas, performa cepat, dan fitur lengkap dalam satu genggaman.”*

</div>

---

## 📖 Tentang Project

**HARPS-MD** adalah *source code* WhatsApp Bot berbasis **Node.js** yang dirancang dengan arsitektur modular (`Harps-Engine`, `Harps-Dispatcher`, `Harps-Client`). Bot ini menggabungkan stabilitas koneksi tingkat tinggi dengan ratusan fitur mulai dari kecerdasan buatan (AI), manipulasi gambar/canvas, sistem pembayaran otomatis, *multi-session* (Jadibot), hingga manajemen grup super lengkap.

---

## 🚀 Keunggulan & Teknologi Utama

* **⚡ Baileys Multi-Device Versi Terbaru (`@vinzsockets/baileys` v3.3.13 Support):**
  Menggunakan protokol WebSocket WhatsApp terbaru yang mendukung *Pairing Code*, pengiriman media berkecepatan tinggi, tombol interaktif, serta kestabilan sesi anti-putus.
* **📞 Dukungan VoIP & Call Handling:**
  Dilengkapi dengan *engine* manajemen panggilan (`Harps-Engine` & `Harps-Client`) yang mampu mendeteksi, menolak otomatis (*anti-call*), atau memproses interaksi berbasis protokol VoIP WhatsApp secara *real-time*.
* **✍️ Koleksi Font & Teks Tulisan Sambung (*Handwriting / Cursive*):**
  Tersedia puluhan aset *font* premium di direktori `src/font/` (seperti *99HandWritting, ASMelanieHandwritting, Edoms-Handwritting, MyHandsareHoldingYou, Angelina, Zahraaa, HARPS-MONO*, dll.) untuk kebutuhan pembuatan *canvas*, *fake story*, *welcome banner*, hingga stiker teks bergaya tulisan sambung estetik.
* **🗄️ Multi-Database Hybrid:**
  Mendukung penyimpanan fleksibel menggunakan **SQLite (`LowSQLiteAdapter`)**, **MongoDB**, **CloudDB**, maupun **JSON (LowDB)** dengan sistem *caching* cepat (`lib/db/cache.js`).
* **🤖 Sistem Jadibot & Panel Bridge:**
  Mendukung fitur *rent-bot* / *jadibot* terisolasi (`lib/jadibot/`) yang terintegrasi langsung dengan jembatan panel (`panelBridge.js`) dan konfigurasi per-bot.

---

## ✨ Daftar Fitur Lengkap

### 🧠 1. Artificial Intelligence & Image Style (`plugins/ai/`)
Ubah foto menjadi berbagai gaya artistik dan karakter secara instan menggunakan AI:
* **Anime & Kartun:** `.toanime`, `.tocartoon`, `.tochibi`, `.toghibli`, `.tomanga`, `.tojapanese`, `.tokorea`
* **3D & Digital Art:** `.to3d`, `.tocyberpunk`, `.tofigure`, `.tolego`, `.topixel`, `.tovintage`
* **Lukisan & Sketsa:** `.tooilpainting`, `.tosketch`, `.towatercolor`, `.toclay`
* **Kustomisasi Gaya & Karakter:** `.toastronaut`, `.tohijab`, `.tomodel`, `.topacar`, `.topasfoto`, `.tosuperhero`, `.totua`, `.towedding`
* **Auto AI & Unlimited AI:** Integrasi obrolan pintar otomatis (`Harps-autoAI.js`, `AIrich.js`, `unlimitedAI.js`).

### 🎨 2. Maker, Canvas & Stiker (`plugins/maker/`, `plugins/canvas/`)
* **Brat & Brat Video:** `.brat` dan `.bratvid` dengan dukungan *custom font* tulisan sambung.
* **Sticker Tools:** `.stickerpack`, konversi WebP ke MP4 (`webp2mp4.js`), dan pembuat EXIF stiker otomatis.
* **Canvas Generator:** Pembuatan *Fake Story Canvas*, *Story Video* (`.storyvideo`), *Invoice Maker*, dan *Leaderboard Template*.
* **Media Enhancer:** `.recolor` dan `.wink` untuk mempercantik kualitas gambar.

### 🛡️ 3. Manajemen & Keamanan Grup (`plugins/group/`)
* **Proteksi Grup:** `.antibot`, `.antilink`, `.antitagsw` (anti tag status WhatsApp), `.bungkam` / `.lepasbungkam`, dan sistem `.warning` / `.delwarn`.
* **Moderasi Member:** `.kick`, `.add`, `.promote`, `.demote`, `.acc`, `.joinapproval`, `.sider` (cek member pasif).
* **Interaksi & Utilitas Grup:**
  * Sistem **Absensi** (`.absenstart`, `.absen`, `.cekabsen`, `.hapusabsen`)
  * Sistem **Giveaway** (`.startgiveaway`, `.cekgiveaway`, `.deletegiveaway`)
  * **Pengingat Otomatis:** `.notifsholat`, `.remindersholat`, dan `.reminder_gempa` (info BMKG *real-time*).
  * **Statistik & Tag:** `.totalchat` (klasemen chat grup), `.tagall`, `.tagadmin`, `.upswgc` (upload status grup).
  * **Welcome & Bye:** Sambutan member masuk/keluar dengan *banner* gambar dinamis.

### 🎮 4. Mini Games & Hiburan (`plugins/game/`, `lib/`)
* **Multiplayer & RPG Games:** Werewolf (`werewolf.js`), Ular Tangga (`ular_tangga.js`), TicTacToe (`tictactoe.js`), Dino Game (`dino.js`), dan Sambung Kata (`sambung-kata.js` lengkap dengan kamus `kbbi.json`).
* **Fun Commands:** `.jodoh`, `.ship`, `.siapa`, `.pilih`, `.bagitim`, serta sistem *Levelling* & *XP*.

### 💳 5. Sistem Sewa, Premium & Pembayaran Otomatis (`lib/`)
* **QRIS Payment Gateway:** Pembayaran otomatis menggunakan QRIS (`qrisPayment.js`) lengkap dengan pembuatan struk/invoice (`invoiceMaker.js`).
* **Manajemen Akses:** Sistem Kode Redeem (`redeemCipher.js`, `redeemDB.js`), manajemen masa aktif Sewa Grup (`sewaDB.js`), dan User Premium (`userprem.js`).

### ⚙️ 6. Kontrol Owner & Sistem Canggih (`plugins/owner/`, `plugins/system/`)
* **Mode Bot Fleksibel:** `.self`, `.public`, `.uimode`, dan `.mainBotMode`.
* **System Monitor & Debugger:** Pengecekan performa server (`systemMonitor.js`, `speed.py`), *auto-fix typo* perintah (`Stypo.js`), sistem AFK otomatis (`Safk.js`), serta manajemen plugin dinamis (`.getplugins`, `.postplugins`, `.scanplugin`, `.FiturUpdate`).
* **Tools Tambahan:** Downloader TikTok (`.tiktok`), Deobfuscator kode JS (`.deobfucations`), dan Multi-Uploader file (`.uploader`).

---

## 📂 Struktur Direktori Utama

```text
HARPS-MD/
├── HARPSMD.mjs             # Entry point utama bot (ESM)
├── Harps-Dispatcher.js     # Pengatur lalu lintas pesan & command handler
├── Browser.js              # Konfigurasi identitas browser & koneksi sesi
├── Settings.js & config.js # Pengaturan global, nomor owner, & API key
├── server.js & run.js      # Runner & server monitoring
├── speed.py                # Script benchmark kecepatan sistem
├── assets/image/           # Aset gambar welcome, leaderboard, & system check
├── src/font/               # Koleksi 50+ font (Handwriting/Sambung, Roboto, Futura, HARPS-MONO)
├── lib/                    # Core engine (Harps-Engine, VoIP/Client, Baileys wrapper, DB, QRIS, Jadibot)
└── plugins/                # Direktori fitur modular (ai, canvas, game, group, info, main, maker, owner, system, tools)
```

---

## 🛠️ Cara Instalasi & Menjalankan

1. **Pastikan Environment Siap:**
   * Node.js versi `18.x` atau lebih baru
   * Python 3 (untuk fitur `speed.py`)
   * FFmpeg & ImageMagick (untuk pemrosesan stiker, video, dan canvas)

2. **Install Dependencies:**
   ```bash
   npm install
   ```

3. **Konfigurasi Bot:**
   Buka file `config.js` dan `Settings.js`, lalu sesuaikan nomor Owner, nama bot, serta konfigurasi database yang diinginkan.

4. **Jalankan Bot:**
   ```bash
   npm start
   # atau
   node run.js
   ```

---

<div align="center">

### 𝓣𝓮𝓻𝓲𝓶𝓪 𝓚𝓪𝓼𝓲𝓱 𝓽𝓮𝓵𝓪𝓱 𝓶𝓮𝓷𝓰𝓰𝓾𝓷𝓪𝓴𝓪𝓷 𝓗𝓐𝓡𝓟𝓢-𝓜𝓓

**Dibuat Dengan ❤**

</div>