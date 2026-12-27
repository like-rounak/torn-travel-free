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
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load market feed' },
      { status: 500 },
    );
  }
}
