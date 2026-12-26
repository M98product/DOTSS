// Dotsink — live coins on Ink (chain 57073) for the agents.
// GET /api/ink → { ok, at, tokens:[{ca,sym,name,pair,mc,liq,vol,ch,tr,hold,age,dex,pool,img}] }
// Prices, volume and liquidity: GeckoTerminal public API. Holder counts: Ink's explorer. No key needed.

import { readInk } from '../lib/ink-feed.js';

const EXPLORER = 'https://explorer.inkonchain.com/api/v2/tokens/';
const holders = new Map(); // ca → { n, at }
let last = null; // last good answer, served if GeckoTerminal is rate limiting

async function addHolders(tokens) {
  const now = Date.now();
  const todo = tokens.filter(t => !(holders.get(t.ca)?.at > now - 6e5)).slice(0, 15); // refreshed every 10 minutes
  await Promise.allSettled(todo.map(async t => {
    const r = await fetch(EXPLORER + t.ca, { signal: AbortSignal.timeout(3500) });
    if (!r.ok) return;
    const n = Number((await r.json()).holders_count);
    if (Number.isFinite(n) && n > 0) holders.set(t.ca, { n, at: now });
  }));
  for (const t of tokens) t.hold = holders.get(t.ca)?.n ?? null;
}

export default async function handler(req, res) {
  try {
    const tokens = await readInk((u, o) => fetch(u, { ...o, signal: AbortSignal.timeout(6000) }));
    if (tokens.length) {
      await addHolders(tokens);
      last = { ok: true, at: Date.now(), tokens };
    }
  } catch (e) { /* fall through to the last good answer */ }
  if (!last) return res.status(502).json({ ok: false, error: 'feed unavailable' });
  res.setHeader('Cache-Control', 's-maxage=45, stale-while-revalidate=120');
  return res.status(200).json(last);
}
