// Dotsink — live Solana coins for the agents.
// GET /api/coins → { ok, at, tokens:[{ca,sym,name,pair,mc,liq,vol,ch,tr,age,dex,pool,img}] }
// Source: GeckoTerminal public API (trending pools). No key needed.

import { readCoins } from '../lib/feed.js';

let last = null; // last good answer, served while GeckoTerminal is rate limiting

export default async function handler(req, res) {
  if (!last || Date.now() - last.at > 40000) {
    try {
      const tokens = await readCoins((u, o) => fetch(u, { ...o, signal: AbortSignal.timeout(6000) }));
      if (tokens.length) last = { ok: true, at: Date.now(), tokens };
    } catch (e) { /* fall through to the last good answer */ }
  }
  // Older than 10 minutes is not live any more: let the page read the source itself.
  if (!last || Date.now() - last.at > 6e5) return res.status(502).json({ ok: false, error: 'feed unavailable' });
  res.setHeader('Cache-Control', 's-maxage=50, stale-while-revalidate=120');
  return res.status(200).json(last);
}
