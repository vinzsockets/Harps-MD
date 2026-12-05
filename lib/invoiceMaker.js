let Jimp = null;
try { Jimp = require('jimp'); } catch (e) { Jimp = null; }

/**
 * Generate struk/invoice dalam bentuk gambar PNG.
 * Kalau Jimp gak keinstall atau ada error, return null (nanti fallback ke teks biasa).
 * @param {{invoice:string, date:string, product:string, amount:number}} invData
 * @returns {Promise<Buffer|null>}
 */
async function generateInvoice(invData) {
    if (!Jimp) return null;
    try {
        const width = 640;
        const height = 420;
        const image = new Jimp(width, height, '#101828');

        const fontTitle = await Jimp.loadFont(Jimp.FONT_SANS_32_WHITE);
        const fontBody = await Jimp.loadFont(Jimp.FONT_SANS_16_WHITE);
        const fontSmall = await Jimp.loadFont(Jimp.FONT_SANS_14_WHITE);

        // Garis aksen atas
        image.scan(0, 0, width, 6, function (x, y, idx) {
            this.bitmap.data[idx + 0] = 34;
            this.bitmap.data[idx + 1] = 197;
            this.bitmap.data[idx + 2] = 94;
            this.bitmap.data[idx + 3] = 255;
        });

        image.print(fontTitle, 30, 30, 'VINZHOSTING STORE');
        image.print(fontSmall, 30, 75, 'Invoice Pembayaran');

        let y = 130;
        const line = (label, value) => {
            image.print(fontBody, 30, y, `${label}`);
            image.print(fontBody, 220, y, `: ${value}`);
            y += 34;
        };

        line('Invoice', invData.invoice || '-');
        line('Tanggal', invData.date || '-');
        line('Produk', invData.product || '-');
        line('Total', `Rp${Number(invData.amount || 0).toLocaleString('id-ID')}`);

        image.print(fontSmall, 30, height - 50, 'Terima kasih sudah belanja di VinzHosting Store!');
        image.print(fontSmall, 30, height - 30, `© ${new Date().getFullYear()} VinzHosting`);

        return await image.getBufferAsync(Jimp.MIME_PNG);
    } catch (e) {
        return null;
    }
}

module.exports = { generateInvoice };
