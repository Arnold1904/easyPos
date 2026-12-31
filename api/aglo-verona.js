// Envía las solicitudes de caja a AGLO.
module.exports = async function handler(req, res) {
    const { EASYPOS_ORIGIN: origin, EASYPOS_BRIDGE_ORIGIN: bridge } = process.env;
    const end = (status, body = { ok: false }) => {
        res.statusCode = status;
        res.end(JSON.stringify(body));
    };
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Las pestañas anteriores también deben respetar la pausa de caja.
    const pausaVerona = true;
    if (pausaVerona || process.env.EASYPOS_AGLO_ENABLED !== 'true' || process.env.VERCEL_ENV === 'preview') return end(404);
    const https = v => /^https:\/\/[a-z0-9.-]+$/.test(v || '');
    if (!https(origin) || !https(bridge) || origin === bridge) return end(404);
    if (req.method !== 'POST') return end(405);
    if (req.headers.origin !== origin) return end(403);
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return end(415);
    if (!/^Bearer [a-zA-Z0-9._~-]{1,6000}$/.test(req.headers.authorization || '')) return end(401);
    const body = JSON.stringify(req.body || {});
    if (Buffer.byteLength(body) > 16384) return end(413);
    try {
        const upstream = await fetch(bridge + '/aglo-verona/operacion', {
            method: 'POST', body, headers: {
                'Content-Type': 'application/json', Authorization: req.headers.authorization, Origin: origin
            },
            redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(21000)
        });
        if (![200, 401, 403, 409, 429].includes(upstream.status)) return end(503);
        return end(upstream.status, await upstream.json());
    } catch {
        return end(503);
    }
};
