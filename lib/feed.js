// Dotsink — turns GeckoTerminal pool lists for Solana into the coin list the agents read.
// Used by the server (api/coins.js) and, as a fallback, directly by the page.

export const GT = 'https://api.geckoterminal.com/api/v2/networks/solana/';
export const LISTS = ['trending_pools?page=1', 'trending_pools?page=2', 'trending_pools?page=3'];

const num = v => { if (v == null || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/; // base58, case sensitive
// Wrapped assets, stablecoins and tokenized stocks are not coins the desk argues about.
const isMajor = t => /usd|btc|^(w|we|st|wst)?eth$|^(w|jito|m|b|bb|bn|j|jup|d|st|h|v|c)?sol$|^(dai|eurc|zec|jlp)$/i.test(t.symbol || '') || /xstock/i.test(t.name || '');
const pairName = s => (/^W?SOL$/i.test(s || '') ? 'SOL' : String(s || '').slice(0, 16) || null);

export function normalize(payloads, now = Date.now()) {
  const inc = new Map(), pools = new Map();
  for (const p of payloads) {
    for (const x of p?.included || []) inc.set(x.type + ':' + x.id, x.attributes || {});
    for (const x of p?.data || []) pools.set(x.id, x);
  }
  const ref = (p, k, type) => { const d = p.relationships?.[k]?.data; return d ? inc.get(type + ':' + d.id) : null; };
  const out = new Map();
  for (const p of pools.values()) {
    const a = p.attributes || {}, base = ref(p, 'base_token', 'token'), quote = ref(p, 'quote_token', 'token'), dex = ref(p, 'dex', 'dex');
    const ca = String(base?.address || '');
    if (!ADDR.test(ca) || !base.symbol || isMajor(base)) continue;
    const mc = num(a.market_cap_usd) || num(a.fdv_usd), liq = num(a.reserve_in_usd), vol = num(a.volume_usd?.h24) || 0;
    if (!mc || !liq || liq < 5000 || mc / liq > 2000) continue; // dust pools and made-up valuations
    const born = Date.parse(a.pool_created_at), age = Number.isFinite(born) ? Math.max(0, (now - born) / 36e5) : null;
    const row = {
      ca, sym: String(base.symbol).replace(/^\$+(?=.)/, '').slice(0, 16), name: String(base.name || base.symbol).slice(0, 40), pair: pairName(quote?.symbol),
      mc, liq, vol, ch: num(a.price_change_percentage?.h24), tr: num(a.transactions?.h24?.unique_traders), age,
      dex: String(dex?.name || '').slice(0, 30) || null,
      pool: ADDR.test(a.address || '') ? a.address : null,
      img: /^https:\/\//.test(base.image_url || '') ? base.image_url : null,
    };
    row.top = liq;
    const prev = out.get(ca);
    if (!prev) { out.set(ca, row); continue; }
    // Same coin, several pools: the deepest pool sets the price data; volume and liquidity add up.
    const main = row.liq > prev.top ? row : prev;
    out.set(ca, { ...main, top: Math.max(row.liq, prev.top), vol: prev.vol + vol, liq: prev.liq + liq, tr: Math.max(prev.tr || 0, row.tr || 0) || null, age: Math.max(prev.age ?? 0, age ?? 0), img: prev.img || row.img });
  }
  return [...out.values()].map(({ top, ...t }) => t).sort((x, y) => y.vol - x.vol).slice(0, 60);
}

export async function readCoins(fetcher = fetch) {
  const got = await Promise.allSettled(LISTS.map(async l => {
    const r = await fetcher(GT + l + '&include=base_token,quote_token,dex', { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('geckoterminal ' + r.status);
    return r.json();
  }));
  const ok = got.filter(x => x.status === 'fulfilled').map(x => x.value);
  return ok.length ? normalize(ok) : [];
}
