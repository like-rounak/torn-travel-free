import { NextResponse } from 'next/server';
import { loadMarketFeed } from '@/lib/market-feed';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const feed = await loadMarketFeed();
    return NextResponse.json(feed, {
      headers: {
        'Cache-Control': 'public, s-maxage=20, stale-while-revalidate=60',
      },
    });
  } catch (err) {
    console.error('[api/market] failed:', err instanceof Error ? err.message.slice(0, 200) : 'unknown');
    return NextResponse.json(
      { error: 'Market feed temporarily unavailable.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
