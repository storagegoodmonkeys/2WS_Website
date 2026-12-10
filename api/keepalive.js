// Keep-alive for the contact form's Supabase project.
//
// Supabase pauses a free project after about 7 days without database activity,
// and then the contact form cannot save messages. Vercel Cron calls this once a
// day (see "crons" in vercel.json), and a weekly check calls it to report status.
//
// It only reads: it asks for at most one row id and returns nothing from it.
// Nothing is written, so no test messages appear in the table.

const SUPABASE_URL = 'https://xkxskiilahsnnuvtmhzp.supabase.co';

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

    const key = process.env.SUPABASE_SECRET_KEY;
    if (!key) return res.status(500).json({ ok: false, supabase: 'no key configured' });

    try {
        const r = await fetch(`${SUPABASE_URL}/rest/v1/contact_messages?select=id&limit=1`, {
            headers: { apikey: key, Authorization: `Bearer ${key}` }
        });
        if (!r.ok) {
            console.error('keepalive: Supabase answered', r.status);
            return res.status(503).json({ ok: false, supabase: 'error', status: r.status });
        }
        return res.status(200).json({ ok: true, supabase: 'awake', checkedAt: new Date().toISOString() });
    } catch (e) {
        console.error('keepalive: Supabase unreachable', e);
        return res.status(503).json({ ok: false, supabase: 'unreachable' });
    }
}
