# Torn Forums Post (`Tools & Userscripts`)

> Copy everything inside the BBCode block below and paste it directly into your Torn Forums thread. All screenshots are committed under [`docs/forum/`](./docs/forum/) and linked directly via GitHub raw URLs.

---

```bbcode
[b][size=18]torn.travel — Free Travel Planner + BETA 2-Way Trading[/size][/b]

[url=https://torn-travel-free.vercel.app/][b][size=14]Open torn.travel (100% Free, No Ads, No Paywall)[/size][/b][/url]
Source code (public): [url=https://github.com/like-rounak/torn-travel-free]github.com/like-rounak/torn-travel-free[/url]
[i](TL;DR at the very bottom if you just want the quick summary!)[/i]

Hey everyone,

I built a free, open-source Torn travel planner and wanted to share it properly with the latest updates.

First — huge credit to [url=https://www.torn.com/profiles.php?XID=2132482][b]TheMrMiku [2132482][/b][/url] and [url=https://www.torntravel.com/][b]torntravel.com[/b][/url]. That site is the whole inspiration behind this — including the timeline layout and pausing for restock waves. I genuinely used his services a ton regularly... until I decided an end to capitalism (jk — seriously, massive respect to him for pioneering it). I just wanted a version that stays completely free for everyone, adds [b]BETA 2-way outbound trading[/b], and keeps API keys strictly in your own browser.

[img]https://raw.githubusercontent.com/like-rounak/torn-travel-free/main/docs/forum/classic-timeline.png[/img]
[i](Classic mode — stock-aware timeline, restock curves, pauses, and short filler trips)[/i]

[img]https://raw.githubusercontent.com/like-rounak/torn-travel-free/main/docs/forum/beta-two-way.png[/img]
[i](BETA 2-way mode — live City Shop outbound sales + return load, Fly $0 mug-safe option)[/i]

[b][size=14]How to use it[/size][/b]
[list]
[*][b]No API key required to try it.[/b] Set your capacity, travel method (Std / Airstrip / WLT / BCT), departure window, and filters manually right away.
[*][b]Optional API key (local-only):[/b] Click [i]API key[/i] in the top right. Your key stays in your browser's localStorage and calls [i]api.torn.com[/i] directly — never sent to my server or saved in any database.
  - [i]Public:[/i] location, basic status, and live Torn City Shop stock checks in BETA.
  - [i]Minimal (sweet spot for most folks):[/i] exact flight timer, cooldowns/bars, auto-detected capacity, perks, OC & ranked war markers.
  - [i]Limited access:[/i] adds auto wallet cash and live travel bag valuation (no need for a Full key).
[*][b]Classic mode (default):[/b] Use the [i]Fly with cash[/i] slider (or type [i]10k[/i], [i]100k[/i], [i]1.5m[/i], [i]250000[/i], [i]0[/i], or leave blank for ∞). Pick your countries/categories, hit [i]Edit prices[/i] for custom sell sources, and follow the timeline at the top.
[*][b]BETA mode (toggle in the navbar):[/b] Turns on [b]2-way trading[/b] — what's genuinely new here! Under [i]Torn buy budget[/i] you get:
  - [b]Buy in Torn City shops only[/b] (default [b]ON[/b]): avoids misleading Item Market prices that sell out instantly. Uses your API key ([i]Public[/i] works) to check live City Shop stock.
  - [b]Include weapons & armor[/b] (default [b]OFF[/b]): lets you opt in to Arms Dealer weapons and armor when selling abroad.
  - Turn off [i]City shops only[/i] to include Item Market / Bazaar — ALL market items (Trench Coat, clothing, weapons, armor, etc.) are checked against live Item Market listings while you're in Torn on an active tab, and capped to [b]1x[/b] safely when unverified so a single cheap listing never looks like 29x.
  - Click any outbound Torn link to buy, and when you switch back to this tab it automatically refreshes your live Torn cash, City Shop stock, and market listings.
  - Set [i]Fly with cash[/i] to [b]$0[/b] to fly mug-safe and fund your return load from outbound sale revenue.
[*][b]Pauses & filler trips:[/b] Just like torntravel.com, pausing for a better restock wave is built in (and enabled by default under [i]Respect abroad stock[/i]), plus long gaps automatically slot in profitable nearby round trips instead of sitting idle.
[/list]

[img]https://raw.githubusercontent.com/like-rounak/torn-travel-free/main/docs/forum/beta-settings.png[/img]
[i](BETA settings — Torn buy budget, Buy in Torn City shops only (ON), Include weapons & armor (OFF), and Fly with cash)[/i]

[b][size=14]How it's different from torntravel.com[/size][/b]
[list]
[*][b]BETA 2-way trading (new):[/b] calculates what to buy in Torn to sell abroad (with live Torn City Shop stock checks, live Item Market depth checks, Black Market prices, 100/day cap, outbound blacklist, reload-on-return, and Torn-vs-flight cash split) alongside predicted return loads.
[*][b]100% free & open source[/b] — predictions, stock-aware planning, and price tools aren't locked behind a subscription.
[*][b]More price sources[/b] — City Shop, Flight Club, [url=https://tornexchange.com/]Torn Exchange[/url] top-20 trader average, [url=https://weav3r.dev/]Weav3r[/url] Bazaar average, Item Market (5% tax ticked by default; 0% on bazaar), and manual overrides with sorting.
[*][b]Privacy-first[/b] — API keys never touch any backend DB, strict CSP locks outbound calls, and anonymous trip accuracy sharing can be switched off anytime in the banner or profile modal.
[*][b]Transparent timeline icons[/b] — shows upcoming drug/med/booster cooldowns, OC ready, ranked war, and full energy/nerve bars as info icons even when you don't enforce them as hard limits.
[/list]

[b][size=14]Credits & Data[/size][/b]
[list]
[*]Inspiration & original concept (including timeline + restock pauses): [url=https://www.torn.com/profiles.php?XID=2132482][b]TheMrMiku [2132482][/b][/url] — [url=https://www.torntravel.com/]torntravel.com[/url]
[*]Live stock & price feeds: Prombot, YATA, Weav3r, Torn Exchange, and Flight Club
[/list]

[b][size=14]Support / Bugs / Suggestions[/size][/b]
Drop bug reports, weird routes, or feature ideas right in this thread — I read everything and push updates pretty actively.

No paywalls and no ads, so if the tool saves you some wasted flights or nets you extra cash and you feel like tossing a Xanax or any item my way, it's always appreciated (totally optional): [url=https://www.torn.com/profiles.php?XID=3815420][b]Lithium69 [3815420][/b][/url].

[b][size=14]TL;DR[/size][/b]
[list]
[*]Free, open-source travel planner inspired by [b]TheMrMiku [2132482][/b] / [url=https://www.torntravel.com/]torntravel.com[/url] (credit to him for timeline + restock pauses): [url=https://torn-travel-free.vercel.app/]torn-travel-free.vercel.app[/url]
[*]What's new here: [b]BETA 2-way outbound trading[/b] with live City Shop stock (default ON), optional weapons & armor (default OFF), live Item Market depth checks, auto-refresh when returning from Torn, and Fly $0 mug-safe planning.
[*]API key is optional & 100% browser-only (Public works for City Shop stock; Limited access adds cash & bag tracking).
[*]Optional Xan/item donations to keep it free: [url=https://www.torn.com/profiles.php?XID=3815420][b]Lithium69 [3815420][/b][/url].
[/list]

Happy flying!
```

---

## Preview of Included Screenshots (GitHub View)

1. **Classic timeline** (`docs/forum/classic-timeline.png`)
![Classic timeline](./docs/forum/classic-timeline.png)

2. **BETA 2-way outbound trading** (`docs/forum/beta-two-way.png`)
![BETA 2-way](./docs/forum/beta-two-way.png)

3. **BETA settings (`Torn buy budget`, `Buy in Torn City shops only`, `Include weapons & armor`, `Fly with cash`)** (`docs/forum/beta-settings.png`)
![BETA settings](./docs/forum/beta-settings.png)
