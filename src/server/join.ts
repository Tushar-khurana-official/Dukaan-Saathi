/**
 * Self-join khata: each shop has a QR code / NFC tag that opens /j/<token>.
 * The customer fills their name, mobile and (optional) email, agrees to the khata terms, and the shop
 * gets a request. The owner taps "Accept", which creates the customer, and only types the amount.
 *
 * The token holds the shop id and a random key kept in the shop's profile (profile.join_key).
 * Making a new QR changes the key, so old printed codes stop working.
 * Requests are stored apart from the shop's synced data so a customer can never overwrite the khata.
 */
import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { AuthedRequest, requireRole } from './auth.js';
import { parseStatementToken } from '../lib/statement.js';
import { getStore } from './store.js';
import type { JoinRequest } from './types.js';

export const JOIN_SLOT = 'join';
const MAX_PENDING = 100;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

function mobile(raw: unknown): string | null {
  const d = String(raw ?? '').replace(/\D/g, '');
  const ten = d.length === 12 && d.startsWith('91') ? d.slice(2) : d.length === 11 && d.startsWith('0') ? d.slice(1) : d;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

/** Looks up the shop for a join token, or null when the token is wrong or turned off. */
async function shopForToken(token: string) {
  const parsed = parseStatementToken(token);
  if (!parsed || parsed.customerId !== JOIN_SLOT) return null;
  const store = await getStore();
  const shop = await store.getShop(parsed.shopId);
  if (!shop || shop.status === 'suspended') return null;
  const data = await store.getData(shop.id);
  const key = data?.profile.join_key;
  if (!key || key.length !== parsed.key.length || !crypto.timingSafeEqual(Buffer.from(key), Buffer.from(parsed.key))) return null;
  return { store, shop, data: data! };
}

export function registerJoinRoutes(app: Express) {
  const hits = new Map<string, { n: number; until: number }>();
  const limited = (req: Request, max: number) => {
    const now = Date.now();
    const k = req.ip ?? '';
    const h = hits.get(k);
    if (h && h.until > now) return ++h.n > max;
    hits.set(k, { n: 1, until: now + 15 * 60_000 });
    if (hits.size > 5000) for (const [key, v] of hits) if (v.until <= now) hits.delete(key);
    return false;
  };
  const gone = (res: Response) => res.status(404).json({ error: 'Yeh QR band hai ya galat hai. Dukaan se naya QR maangein.' });

  // Public: shop name for the form.
  app.get('/api/join/:token', async (req: Request, res: Response) => {
    if (limited(req, 120)) return res.status(429).json({ error: 'Thodi der baad koshish karein' });
    const found = await shopForToken(req.params.token);
    if (!found) return gone(res);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    return res.json({ shop: { name: found.shop.name, address: found.data.profile.address ?? '' } });
  });

  // Public: customer sends their details.
  app.post('/api/join/:token', async (req: Request, res: Response) => {
    if (limited(req, 20)) return res.status(429).json({ error: 'Bahut baar bheja. Thodi der baad koshish karein.' });
    const found = await shopForToken(req.params.token);
    if (!found) return gone(res);
    const name = clean(req.body?.name, 60);
    const phone = mobile(req.body?.phone);
    const email = clean(req.body?.email, 120).toLowerCase();
    const note = clean(req.body?.note, 120);
    const rupees = Number(req.body?.amount ?? 0);
    if (name.length < 2) return res.status(400).json({ error: 'Apna naam likhein' });
    if (!phone) return res.status(400).json({ error: '10 ankon ka mobile number likhein' });
    if (email && !EMAIL_RE.test(email)) return res.status(400).json({ error: 'Email sahi nahi hai' });
    if (req.body?.consent !== true) return res.status(400).json({ error: 'Khata ke liye sehmati zaroori hai' });
    if (!Number.isFinite(rupees) || rupees < 0 || rupees > 200000) return res.status(400).json({ error: 'Rashi sahi likhein' });

    const { store, shop, data } = found;
    const pending = await store.listJoins(shop.id);
    if (pending.length >= MAX_PENDING) return res.status(429).json({ error: 'Dukaan ke paas bahut requests hain. Dukaan par batayein.' });
    if (pending.some((j) => j.phone === phone)) return res.json({ ok: true, already: true, shop: shop.name });
    const existing = data.customers.some((c) => c.phone === phone);

    const j: JoinRequest = {
      id: `join_${crypto.randomBytes(8).toString('hex')}`,
      shop_id: shop.id,
      name,
      phone,
      email,
      consent: true,
      marketing_opt_in: req.body?.marketing === true,
      amount_paise: rupees > 0 ? Math.round(rupees * 100) : null,
      note,
      created_at: new Date().toISOString(),
    };
    await store.addJoin(j);
    console.log(JSON.stringify({ t: j.created_at, event: 'join_request', shop: shop.id, existing }));
    return res.json({ ok: true, shop: shop.name, existing });
  });

  const shopRole = requireRole('shop');

  // Owner: pending requests.
  app.get('/api/shop/joins', shopRole, async (req: AuthedRequest, res: Response) => {
    const store = await getStore();
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ joins: await store.listJoins(req.session!.sub) });
  });

  // Owner: remove requests (after accepting into the khata, or to dismiss).
  app.post('/api/shop/joins/done', shopRole, async (req: AuthedRequest, res: Response) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((x: unknown) => typeof x === 'string').slice(0, 200) : [];
    const store = await getStore();
    await store.deleteJoins(req.session!.sub, ids);
    return res.json({ ok: true });
  });
}
