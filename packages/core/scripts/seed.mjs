// One-shot seed script: fetches live Prombot, YATA, and Weav3r data and ingests
// into Supabase via the bounded RPCs (safe to re-run; persistent dedupe skips unchanged rows).
import { EXTERNAL_APIS, mergeStockSources, normalizeWeav3rPrices } from '../dist/index.js';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SECRET_KEY environment variables.');
  process.exit(1);
}

async function rpc(name, body) {
  const headers = {
    apikey: SUPABASE_KEY,
    'Content-Type': 'application/json',
    'User-Agent': 'TornTravelPlanner/2.0',
  };
  // Only legacy JWT keys belong on Authorization: Bearer ...
  if (!SUPABASE_KEY.startsWith('sb_')) {
    headers.Authorization = `Bearer ${SUPABASE_KEY}`;
  }
  const res = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`RPC ${name} failed (${res.status}): ${await res.text()}`);
  }
  return res.json();
}

async function run() {
  const t0 = Date.now();
  const headers = { 'User-Agent': 'TornTravelPlanner/2.0' };
  const [promRes, yataRes, weavRes] = await Promise.all([
    fetch(EXTERNAL_APIS.PROMBOT_TRAVEL, { headers }),
    fetch(EXTERNAL_APIS.YATA_TRAVEL, { headers }),
    fetch(EXTERNAL_APIS.WEAV3R_MARKET, { headers }),
  ]);

  const promJson = promRes.ok ? await promRes.json() : null;
  const yataJson = yataRes.ok ? await yataRes.json() : null;
  const weavJson = weavRes.ok ? await weavRes.json() : null;

  const mergedStocks = mergeStockSources(promJson, yataJson);
  const marketPrices = normalizeWeav3rPrices(weavJson);

  console.log(`Fetched ${mergedStocks.length} merged foreign stocks and ${marketPrices.length} market prices.`);

  const stockResult = await rpc('ingest_stock_snapshot', {
    p_items: mergedStocks,
    p_duration_ms: Date.now() - t0,
  });
  console.log('Stocks RPC result:', stockResult);

  if (marketPrices.length > 0) {
    const marketResult = await rpc('upsert_market_prices', {
      p_items: marketPrices,
      p_duration_ms: Date.now() - t0,
    });
    console.log('Market RPC result:', marketResult);
  }

  const health = await rpc('get_db_health', {});
  console.log('DB Size:', (health.db_bytes / 1024 / 1024).toFixed(2), 'MB / 500 MB');
  console.log('Counts:', health.exact_counts);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
