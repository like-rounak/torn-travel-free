import { TornTravelApp } from '@/components/TornTravelApp';
import { loadMarketFeed } from '@/lib/market-feed';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const feed = await loadMarketFeed();
  return (
    <TornTravelApp
      initialItems={feed.items}
      initialForeignCatalog={feed.foreignCatalog}
      initialDemandProfile={feed.demandHourProfile ?? null}
      initialDemandDowProfile={feed.demandDowHourProfile ?? null}
      initialBctPrice={feed.bctPrice}
      initialSource={feed.source}
      initialFetchedAtIso={feed.fetchedAtIso}
    />
  );
}
