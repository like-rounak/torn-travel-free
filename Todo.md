# Post-Launch & Setup TODO

- [ ] **Torn Forums feedback thread**: Create the official thread in *Tools & Userscripts* and add its link to `SiteFooter.tsx` and `/terms`.
- [ ] **Rotate previously chat-shared keys**: Regenerate Supabase secret key & test Torn API keys before public announcement (scrub unused `ENCRYPTION_SECRET`, `SESSION_SECRET`, and `SUPABASE_SECRET_KEY` from `apps/web/.env.local`).
- [ ] **Cloudflare Worker optional secrets** (`torn-poller-cloudflare`):
  - [ ] `TORN_PUBLIC_API_KEY` — enables daily `00:15 UTC` refresh of domestic City Shop & foreign shop catalogs.
  - [ ] `TORN_EXCHANGE_API_KEY` — enables 30m Torn Exchange trader price sync.
  - [ ] `RESEND_API_KEY` + `ALERT_EMAIL_TO` (and verified `ALERT_EMAIL_FROM`) — enables email alerts for 3× stock poller outages or DB > `400 MB`.
  - [ ] `ALLOWED_ORIGINS` — add custom production domain once attached to Vercel (e.g. `https://torn.travel`).
- [ ] **Vercel Hobby deployment**:
  - [ ] Import `https://github.com/like-rounak/torn-travel-free` with Root Directory `apps/web`.
  - [ ] Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_WORKER_TELEMETRY_URL`.
  - [ ] Optional: add `NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN` for cookieless Core Web Vitals & traffic stats.
- [ ] **Uptime monitoring**: Add free UptimeRobot / Better Stack pings on `https://torn-poller-cloudflare.rounaksaha13.workers.dev/health` and the production site URL.
- [ ] **Soft launch (48–72 hrs)**: Share with 5–10 faction mates, then query `public.v_prediction_accuracy` and `public.analytics_daily_events` to review hit/miss accuracy and tune the `±3%` variance buffer.
- [ ] **Google Analytics / Google Ads (deferred)**:
  - *Note*: Torn's community API guidelines strongly discourage third-party ad networks on tools using Torn API data, and Torn players often reject GA/AdSense trackers.
  - Prefer **Cloudflare Web Analytics** (free, cookieless) first; only add GA4 / AdSense after custom domain verification, `ads.txt`, GDPR consent mode, CSP updates (`googletagmanager.com` / `googlesyndication.com`), and Privacy Policy updates.
