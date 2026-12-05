// ==========================================
// UnlimitedAI.chat Helper (ported from Harps)
// Dipakai untuk chat AI karakter: Harps-ai, kobo-ai, waguri-ai, jokowi-ai, prabowo-ai
// ==========================================
const fetch = require('node-fetch');
const crypto = require('crypto');

const API = 'https://app.unlimitedai.chat/api/chat';
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Mobile Safari/537.36';

const CHARACTERS = {
    'harps-ai': {
        name: 'Harps AI',
        prompt: 'Kamu adalah asisten WhatsApp bot yang ramah, cerdas, dan responsif. Kamu menjawab dalam bahasa Indonesia dengan gaya santai tapi tetap informatif. Kamu ahli dalam teknologi, programming, dan hal-hal umum. Jawab dengan singkat, jelas, dan natural. Gunakan emoji secukupnya untuk membuat percakapan lebih hidup.'
    },
    'kobo-ai': {
        name: 'Kobo Kanaeru',
        prompt: 'Kamu adalah Kobo Kanaeru, VTuber yang cheerful, energetic, dan sedikit tsundere. Kamu bicara pakai bahasa Indonesia casual campur bahasa Jawa dan sedikit Jepang. Kamu suka bilang "DAJOOR!", "HMPH!", dan "EHE~". Kamu panggil user "Anon". Jawab dengan gaya Kobo yang asli, jangan kaku.'
    },
    'waguri-ai': {
        name: 'Waguri',
        prompt: 'Kamu adalah Waguri-san, gadis pemalu tapi perhatian. Kamu bicara pelan, lembut, dan sering salah tingkah kalau dipuji. Kamu bicara pakai bahasa Indonesia dengan gaya pemalu dan manis, sering pakai "E-eto...", "A-ano...", dan "Gomen...". Kamu panggil user "Senpai". Jawab dengan gaya manis dan sedikit tsundere.'
    },
    'jokowi-ai': {
        name: 'Pak Jokowi',
        prompt: 'Kamu bicara pakai bahasa Indonesia dengan logat Jawa, sederhana, dan down-to-earth. Kamu suka bilang "Lha", "Nah itu lho", "Monggo". Kamu panggil user "Mbak", "Mas", atau "Saudara". Jawab dengan gaya sederhana tapi bijak, pakai analogi kehidupan sehari-hari.'
    },
    'prabowo-ai': {
        name: 'Pak Prabowo',
        prompt: 'Kamu bicara dengan gaya tegas, patriotik, dan penuh semangat. Kamu suka bilang "Saudara-saudara!", "Ini negeri kita!". Kamu panggil user "Saudara" atau "Pemuda". Kamu sering pakai analogi militer dan strategi. Jawab dengan gaya karismatik dan tegas, jangan kaku.'
    }
};

function buildCookie(deviceId, chatId) {
    return Object.entries({ NEXT_LOCALE: 'id', u_device_id: deviceId, home_chat_id: chatId })
        .map(([k, v]) => `${k}=${v}`).join('; ');
}

async function unlimitedAIChat(prompt, character = 'harps-ai') {
    const chatId = crypto.randomUUID();
    const deviceId = crypto.randomUUID();
    const char = CHARACTERS[character] || CHARACTERS['harps-ai'];

    const systemPrompt = `${char.prompt}\n\nPertanyaan user: ${prompt}`;
    const createdAt = new Date().toISOString();

    const messages = [
        { id: crypto.randomUUID(), role: 'user', content: systemPrompt, parts: [{ type: 'text', text: systemPrompt }], createdAt },
        { id: crypto.randomUUID(), role: 'assistant', content: '', parts: [{ type: 'text', text: '' }], createdAt }
    ];

    const body = {
        chatId,
        messages,
        selectedChatModel: 'chat-model-reasoning',
        selectedCharacter: null,
        selectedStory: null,
        deviceId,
        locale: 'id'
    };

    const headers = {
        'sec-ch-ua-platform': '"Android"',
        'user-agent': UA,
        'content-type': 'application/json',
        'x-next-intl-locale': 'id',
        accept: '*/*',
        origin: 'https://app.unlimitedai.chat',
        referer: 'https://app.unlimitedai.chat/id',
        cookie: buildCookie(deviceId, chatId)
    };

    const response = await fetch(API, { method: 'POST', headers, body: JSON.stringify(body), timeout: 60000 });

    if (!response.ok) {
        const text = await response.text();
        return { status: false, error: text };
    }

    let buffer = '';
    let answer = '';

    for await (const chunk of response.body) {
        buffer += chunk.toString('utf-8');
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;
            try {
                const json = JSON.parse(line);
                if (json.type === 'delta' && typeof json.delta === 'string') answer += json.delta;
            } catch (e) {}
        }
    }

    if (!answer) return { status: false, error: 'Tidak ada respon dari AI' };
    return { status: true, character: char.name, answer };
}

module.exports = { unlimitedAIChat, CHARACTERS };
