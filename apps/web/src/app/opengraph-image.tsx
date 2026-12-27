import { ImageResponse } from 'next/og';

export const alt = 'torn.travel — Free Torn City Travel 2.0 Route Planner';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: '#0b0c0e',
          padding: 72,
          color: '#eceef2',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 12,
              background: '#16191f',
              border: '2px solid #282d38',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <svg width="30" height="30" viewBox="0 0 64 64">
              <path d="M16 44L32 14l16 30-16-8z" fill="#4ade80" />
            </svg>
          </div>
          <div style={{ display: 'flex', fontSize: 38, fontWeight: 700, letterSpacing: -1 }}>
            <span>torn</span>
            <span style={{ color: '#4c5463' }}>.</span>
            <span>travel</span>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ display: 'flex', flexDirection: 'column', fontSize: 64, fontWeight: 700, lineHeight: 1.08, letterSpacing: -2 }}>
            <span>Minimal Torn City</span>
            <div style={{ display: 'flex', gap: 16 }}>
              <span style={{ color: '#4ade80' }}>Travel 2.0</span>
              <span>Route Planner</span>
            </div>
          </div>
          <div style={{ display: 'flex', fontSize: 26, color: '#9aa3b2' }}>
            Stock predictions · Live two-way routes · Local-only API key privacy
          </div>
        </div>

        <div style={{ display: 'flex', gap: 24, fontSize: 20, color: '#7c8596' }}>
          <span>100% Free</span>
          <span>·</span>
          <span>No ads</span>
          <span>·</span>
          <span>No DB key storage</span>
          <span>·</span>
          <span>11 destinations</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
