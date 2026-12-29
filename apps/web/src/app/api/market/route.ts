import { NextResponse } from 'next/server';
import { loadMarketFeed } from '@/lib/market-feed';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const feed = await loadMarketFeed();
    const etag = feed.etag ?? null;
    const headers: Record<string, string> = {
      'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
      'X-Content-Type-Options': 'nosniff',
    };
    if (etag) {
      headers.ETag = etag;
      const inm = req.headers.get('if-none-match');
      if (inm && inm.split(',').some((t) => t.trim() === etag || t.trim() === '*')) {
        return new Response(null, { status: 304, headers });
      }
    }
    return NextResponse.json(feed, { headers });
  } catch (err) {
    console.error('[api/market] failed:', err instanceof Error ? err.message.slice(0, 200) : 'unknown');
    return NextResponse.json(
      { error: 'Market feed temporarily unavailable.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
