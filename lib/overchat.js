// ==========================================
// OverChat.ai Helper (ported from Harps)
// Dipakai untuk chat AI: claudehaiku, gpt5, qwen3
// ==========================================
const fetch = require('node-fetch');
const crypto = require('crypto');

const API = 'https://api.overchat.ai/v1/chat/completions';
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Mobile Safari/537.36';

/**
 * Chat completion via overchat.ai (streaming SSE).
 * @param {string} prompt
 * @param {string} model - model id, misal 'claude-haiku-4-5-20251001'
 * @param {string} personaId
 * @returns {Promise<{status:boolean, answer?:string, error?:string}>}
 */
async function overchatCompletion(prompt, model, personaId) {
    const chatId = crypto.randomUUID();
    const deviceId = crypto.randomUUID();

    const body = {
        chatId,
        model,
        messages: [
            { id: crypto.randomUUID(), role: 'user', content: prompt },
            { id: crypto.randomUUID(), role: 'system', content: 'Ikuti bahasa user dan jawab dengan gaya natural, singkat, dan jelas.' }
        ],
        personaId,
        frequency_penalty: 0,
        max_tokens: 4000,
        presence_penalty: 0,
        stream: true,
        temperature: 0.5,
        top_p: 0.95
    };

    const headers = {
        'sec-ch-ua-platform': '"Android"',
        'x-device-uuid': deviceId,
        'x-device-language': 'id-ID',
        'x-device-platform': 'web',
        'x-device-version': '1.0.44',
        'user-agent': UA,
        accept: '*/*',
        'content-type': 'application/json',
        origin: 'https://overchat.ai',
        referer: 'https://overchat.ai/'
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
            if (!line.startsWith('data:')) continue;

            const data = line.slice(5).trim();
            if (!data || data === '[DONE]') continue;

            try {
                const json = JSON.parse(data);
                const content = json.choices?.[0]?.delta?.content;
                if (typeof content === 'string') answer += content;
            } catch (e) {}
        }
    }

    if (!answer) return { status: false, error: 'Tidak ada respon dari AI' };
    return { status: true, answer };
}

module.exports = { overchatCompletion };
