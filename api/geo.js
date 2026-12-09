// Returns the visitor's country (ISO code) from Vercel's IP geolocation header.
// Used by the contact form to preselect the phone country code. Nothing is stored.
export default function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    const country = String(req.headers['x-vercel-ip-country'] || '').toUpperCase();
    res.status(200).json({ country: /^[A-Z]{2}$/.test(country) ? country : '' });
}
