export default function Loading() {
  return (
    <div className="min-h-screen bg-[#0b0c0e] text-[#eceef2]">
      <header className="border-b border-[#20242c] bg-[#0b0c0e]/92">
        <div className="mx-auto flex h-[52px] max-w-[1440px] items-center px-4 sm:px-6">
          <span className="text-[15px] font-semibold tracking-tight text-[#eceef2]">
            torn<span className="text-[#4c5463]">.</span>travel
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-[1440px] space-y-4 px-3 py-4 sm:px-6 sm:py-5">
        <div className="h-64 animate-pulse rounded-lg border border-[#20242c] bg-[#111317]" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[335px_1fr_390px]">
          <div className="h-72 animate-pulse rounded-lg border border-[#20242c] bg-[#111317]" />
          <div className="h-72 animate-pulse rounded-lg border border-[#20242c] bg-[#111317]" />
          <div className="h-72 animate-pulse rounded-lg border border-[#20242c] bg-[#111317]" />
        </div>
      </main>
    </div>
  );
}
