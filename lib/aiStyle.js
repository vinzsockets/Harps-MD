// ==========================================
// AI Image Style Helper (ported from Harps)
// Dipakai oleh plugin ai-to*.js untuk ubah gaya gambar
// ==========================================
const axios = require('axios');
// Ubah impor menggunakan uploadFile yang baru
const { uploadFile } = require('./uploadFile');

/**
 * Ubah gambar pakai prompt bebas via nano-banana (Gemini image edit).
 * @param {Buffer} buffer - buffer gambar asli
 * @param {string} prompt - prompt instruksi gaya
 * @returns {Promise<Buffer>} buffer gambar hasil
 */
async function styleByPrompt(buffer, prompt) {
    // Eksekusi universal uploader (prioritas: VinzHosting -> Catbox)
    const uploadResult = await uploadFile(buffer);
    const imgUrl = uploadResult?.url; // Ambil properti url dari hasil kembalian
    
    if (!imgUrl) throw new Error('Gagal upload gambar ke server penyedia');

    const res = await axios.get('https://api-faa.my.id/faa/nano-banana', {
        params: { url: imgUrl, prompt },
        responseType: 'arraybuffer',
        timeout: 120000
    });

    if (!res.data || res.data.length < 200) throw new Error('Hasil gambar tidak valid');
    return Buffer.from(res.data);
}

/**
 * Ubah gambar pakai endpoint spesifik di api-faa.my.id.
 * @param {Buffer} buffer - buffer gambar asli
 * @param {string} endpoint - nama endpoint (misal 'tohijab', 'toghibli')
 * @returns {Promise<Buffer>} buffer gambar hasil
 */
async function styleByEndpoint(buffer, endpoint) {
    // Eksekusi universal uploader (prioritas: VinzHosting -> Catbox)
    const uploadResult = await uploadFile(buffer);
    const imgUrl = uploadResult?.url; // Ambil properti url dari hasil kembalian
    
    if (!imgUrl) throw new Error('Gagal upload gambar ke server penyedia');

    const res = await axios.get(`https://api-faa.my.id/faa/${endpoint}`, {
        params: { url: imgUrl },
        responseType: 'arraybuffer',
        timeout: 120000
    });

    if (!res.data || res.data.length < 200) throw new Error('Hasil gambar tidak valid');
    return Buffer.from(res.data);
}

module.exports = { styleByPrompt, styleByEndpoint };
