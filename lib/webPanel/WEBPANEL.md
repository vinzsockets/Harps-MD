# Panel Web Harps-MD

Panel web untuk mengatur bot dari browser: **config**, **gambar**, **file manager (upload)**, dan **update resmi dari GitHub**.

## Pasang
1. Ekstrak zip ini ke folder bot (struktur `lib/webPanel/` dan `plugins/owner/web.js` otomatis menyatu).
2. Tidak perlu `npm install` tambahan (memakai `express`, `node-fetch`, `jszip` yang sudah ada di package.json).
3. Restart bot sekali, atau tunggu plugin terdeteksi otomatis.

## Pakai (dari WhatsApp, hanya Owner Utama)
| Perintah | Fungsi |
|---|---|
| `.web on` | Muncul 2 tombol: **Domain Sendiri** atau **Tunnel Random** |
| `.konfirm Alvin, Udin12345` | Buat/ganti akun login (username, password). Password min. 8 karakter. Kirim lewat chat pribadi |
| `.web domain panel.domainku.com TOKEN` | Simpan domain + token Cloudflare Tunnel, lalu langsung dinyalakan |
| `.web status` | Lihat status, URL, akun |
| `.web off` | Matikan server + tunnel + hapus semua sesi login |

### Tunnel Random
Tanpa setup. Bot mengunduh `cloudflared` otomatis (Linux, sekali saja ke `System/bin/`) dan membuat URL `https://xxxx.trycloudflare.com`. URL berubah setiap `.web on`.

### Domain Sendiri
1. Cloudflare Zero Trust → Networks → Tunnels → Create tunnel (Cloudflared) → salin **token**.
2. Public hostname: `panel.domainku.com` → Service `HTTP` `localhost:3100`.
3. Kirim `.web domain panel.domainku.com TOKEN` ke bot (chat pribadi). Hapus pesannya setelah itu.
Panel akan menyala otomatis lagi setelah bot restart (URL tetap).

## Fitur panel
- **Dashboard**: status bot, RAM, uptime, restart bot.
- **Config**: edit `config.js` lewat form (teks/angka/switch/daftar). API key disamarkan. Ada mode mentah dengan cek syntax + backup `config.js.bak`. Bot membaca ulang config otomatis.
- **Gambar**: upload / ganti / unduh / rename / hapus isi `assets/image/` (validasi isi file asli gambar).
- **File**: jelajah folder bot, upload (progress bar), edit teks, rename, hapus, ekstrak zip, buat folder.
- **Update**: cek versi di GitHub → download → terapkan → restart. File lama yang tertimpa dibackup ke `System/Backup/`. `database`, `sessions`, `.env`, `package.json`, dan `config.js` tidak ditimpa kecuali dicentang.

## Config opsional (config.js)
```js
global.webPort = 3100                          // port panel (default 3100)
global.webMaxUploadMB = 100                    // batas upload per file
global.webUpdateRepo = 'vinzsockets/Harps-MD'   // repo sumber update
global.webUpdateBranch = 'main'
```

## Keamanan
- Server hanya listen di `127.0.0.1`; akses luar hanya lewat tunnel.
- Password di-hash (scrypt). Login dibatasi 5 percobaan lalu kunci 10 menit. Cookie HttpOnly + SameSite=Strict, proteksi CSRF.
- File manager tidak bisa keluar dari folder bot; `node_modules`, `.git`, `sessions`, `.env` dan file akun panel disembunyikan/diblok. File inti bot tidak bisa dihapus dari panel.
- Panel punya kuasa tulis file (= bisa menjalankan kode lewat plugin). Pakai password kuat dan matikan dengan `.web off` saat tidak dipakai.
