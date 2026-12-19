// V16 verified accounts, premium requests and owner admin API (POST /.netlify/functions/account).
// Data lives in Netlify Database (tables created by the add_v16_accounts_and_premium migration).
// Optional settings: RESEND_API_KEY + MAIL_FROM for email, OWNER_PASSWORD_HASH for the admin login,
// APP_ORIGIN to pin the canonical origin (otherwise the request's own origin is used, e.g. on deploy previews).
import { getDatabase } from '@netlify/database';
import { createHandler } from '../../server/core.mjs';

const env = (k) => globalThis.Netlify?.env?.get(k) || process.env[k];
const handlers = new Map();

function handlerFor(origin) {
  let h = handlers.get(origin);
  if (h) return h;
  const pool = getDatabase().pool;
  const db = {
    query: (q, p) => pool.query(q, p),
    transaction: async (fn) => {
      const c = await pool.connect();
      try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; }
      catch (e) { await c.query('ROLLBACK'); throw e; }
      finally { c.release(); }
    },
  };
  const mail = async (to, subject, text) => {
    const key = env('RESEND_API_KEY'), from = env('MAIL_FROM');
    if (!key || !from) throw Error('Mail not configured');
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, text }),
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw Error('Mail failed');
  };
  h = createHandler({ db, mail, origin, ownerHash: env('OWNER_PASSWORD_HASH'), ownerSetup: env('OWNER_SETUP_BOOTSTRAP') });
  handlers.set(origin, h);
  return h;
}

export default async (req, context) => {
  try {
    const origin = (env('APP_ORIGIN') || new URL(req.url).origin).replace(/\/$/, '');
    return await handlerFor(origin)(req, context);
  } catch {
    return Response.json({ error: 'Account service not configured. Guest essential tools remain available.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
};
