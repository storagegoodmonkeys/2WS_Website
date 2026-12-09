// Contact form endpoint -> stores submissions in Supabase (contact_messages table).
//
// Spam protection, in order:
//   1. only accepts requests sent from the 2wstudio.com website (Origin check)
//   2. hidden "website" field (honeypot): people never see it, bots fill it in
//   3. forms sent faster than a person could fill them in are dropped
//   4. length limits on every field, checked here and not only in the browser
//   5. Cloudflare Turnstile, when TURNSTILE_SECRET_KEY is set in Vercel
//
// Supabase key: uses SUPABASE_SECRET_KEY from Vercel's environment variables when it
// is set (then the public key no longer needs permission to write to the table).
// Until then it falls back to the public key.

const SUPABASE_URL = 'https://xkxskiilahsnnuvtmhzp.supabase.co';
const SUPABASE_PUBLIC_KEY = 'sb_publishable_cQV3fJVnRX7fo8IM1iRzqw_QPyyQ-cT';

const ALLOWED_ORIGINS = ['https://www.2wstudio.com', 'https://2wstudio.com'];
const MIN_FILL_MS = 3000;
const LIMITS = { name: 100, email: 200, phone: 40, message: 5000 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function allowedOrigin(origin) {
    if (!origin) return false;
    if (ALLOWED_ORIGINS.includes(origin)) return true;
    // Vercel preview deployments of this project
    return /^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin);
}

async function turnstileOk(token, ip) {
    const secret = process.env.TURNSTILE_SECRET_KEY;
    if (!secret) return true; // not switched on yet
    if (!token || typeof token !== 'string') return false;
    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.append('remoteip', ip);
    try {
        const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
        const data = await r.json();
        return data.success === true;
    } catch (e) {
        console.error('turnstile verify failed', e);
        return false;
    }
}

const str = (v) => (typeof v === 'string' ? v.trim() : '');

export default async function handler(req, res) {
    const origin = req.headers.origin;
    if (allowedOrigin(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') { res.status(204).end(); return; }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    if (!allowedOrigin(origin)) return res.status(403).json({ error: 'Forbidden' });

    try {
        const b = req.body || {};

        // honeypot: quietly pretend success so bots don't learn anything
        if (str(b.website)) return res.status(200).json({ success: true });

        // too fast to be a person
        const elapsed = Number(b.elapsed);
        if (!Number.isFinite(elapsed) || elapsed < MIN_FILL_MS) return res.status(200).json({ success: true });

        const name = str(b.name), email = str(b.email), phone = str(b.phone), message = str(b.message);
        if (!name || !email) return res.status(400).json({ error: 'Name and email are required' });
        if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Invalid email format' });
        if (name.length > LIMITS.name || email.length > LIMITS.email ||
            phone.length > LIMITS.phone || message.length > LIMITS.message) {
            return res.status(400).json({ error: 'Too long' });
        }
        if (phone && !/^[+()\d\s-]+$/.test(phone)) return res.status(400).json({ error: 'Invalid phone' });

        const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
        if (!(await turnstileOk(b.turnstileToken, ip))) {
            return res.status(400).json({ error: 'Verification failed' });
        }

        const key = process.env.SUPABASE_SECRET_KEY || SUPABASE_PUBLIC_KEY;
        const r = await fetch(`${SUPABASE_URL}/rest/v1/contact_messages`, {
            method: 'POST',
            headers: {
                'apikey': key,
                'Authorization': `Bearer ${key}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=minimal'
            },
            body: JSON.stringify({ name, email, phone: phone || null, message })
        });
        if (!r.ok) {
            const t = await r.text();
            console.error('Supabase insert failed:', r.status, t);
            return res.status(500).json({ error: 'Failed to store message' });
        }
        return res.status(200).json({ success: true });
    } catch (e) {
        console.error('contact error', e);
        return res.status(500).json({ error: 'Server error' });
    }
}
