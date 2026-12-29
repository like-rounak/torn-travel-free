# Torn Forums Post (`Tools & Userscripts`)

> Copy everything inside the BBCode block below and paste it directly into your Torn Forums thread (replace the `[img]...[/img]` placeholders with your uploaded screenshot URLs from Imgur/Postimages/Torn upload).

---

```bbcode
[b][size=18]torn.travel — Free Travel Planner + BETA 2-Way Trading[/size][/b]

[url=https://torn-travel-free.vercel.app/][b][size=14]Open torn.travel (100% Free, No Ads, No Paywall)[/size][/b][/url]
Source code (public): [url=https://github.com/like-rounak/torn-travel-free]github.com/like-rounak/torn-travel-free[/url]

Hey everyone,

I built a free, open-source Torn travel planner and wanted to share it properly now that the big updates are in.

First — huge credit to [url=https://www.torn.com/profiles.php?XID=2132482][b]TheMrMiku [2132482][/b][/url] and [url=https://www.torntravel.com/][b]torntravel.com[/b][/url]. That site is the whole inspiration behind this. I genuinely used his services a ton regularly... until I decided an end to capitalism (jk — seriously, massive respect to him for pioneering the timeline planner idea). I just wanted a version that stays completely free for everyone, runs faster, lets you test new trading ideas, and keeps API keys strictly in your own browser.

[img]REPLACE_WITH_CLASSIC_TIMELINE_SCREENSHOT_URL[/img]
[i](Classic mode — live stock-aware timeline with restock curves, pauses, and short filler trips)[/i]

[img]REPLACE_WITH_BETA_2WAY_SCREENSHOT_URL[/img]
[i](BETA 2-way mode — pack profitable items in Torn to sell abroad, then buy the return load)[/i]

[b][size=14]How to use it[/size][/b]
[list]
[*][b]No API key required to try it.[/b] You can set your capacity, travel method (Std / Airstrip / WLT / BCT), departure window, and filters manually right away.
[*][b]Optional API key (local-only):[/b] Click [i]API key[/i] in the top right. Your key is stored only in your browser's localStorage and called directly against [i]api.torn.com[/i] — never sent to my server or saved in any database.
  - [i]Public Only:[/i] location & basic status.
  - [i]Minimal (sweet spot for most folks):[/i] exact flight timer, cooldowns/bars, auto-detected capacity, perks, OC & ranked war markers.
  - [i]Limited:[/i] adds auto wallet cash and live travel bag valuation (no need for a Full key).
[*][b]Classic mode (default):[/b] Use the [i]Fly with cash[/i] slider (or just type [i]10k[/i], [i]100k[/i], [i]1.5m[/i], [i]250000[/i], [i]0[/i], or leave blank for ∞). Pick your countries/categories, hit [i]Edit prices[/i] if you want custom sell sources, and follow the timeline at the top.
[*][b]BETA mode (toggle in the navbar):[/b] Turns on 2-way trading. Now you get both [i]Torn buy budget[/i] (cash spent at home packing outbound items to sell to foreign shops/black markets) and [i]Fly with cash[/i] (set it to [b]$0[/b] to fly mug-safe and fund your return load purely from outbound sale revenue).
[*][b]Pauses + short filler trips:[/b] Enabled by default under [i]Respect abroad stock[/i]. If waiting a bit catches a much bigger restock wave, it waits — and if there's enough gap for a quick round trip (like Mexico/Cayman/Canada on Airstrip), it slots those in automatically instead of leaving you sitting idle in Torn.
[/list]

[img]REPLACE_WITH_SETTINGS_CASH_INPUTS_SCREENSHOT_URL[/img]
[i](BETA settings — typeable Torn buy budget & Fly with cash inputs supporting 10k / 1.5m / raw numbers)[/i]

[b][size=14]How it's different from torntravel.com[/size][/b]
[list]
[*][b]100% free & open source[/b] — predictions, stock-aware planning, and price tools aren't locked behind a subscription.
[*][b]BETA 2-way trading[/b] — calculates what to buy in Torn (with live Black Market sellback prices, City Shop 100/day cap, outbound blacklist, and exact Torn-vs-flight cash split) alongside predicted return loads.
[*][b]Smarter pause handling[/b] — instead of sitting idle for 40–70 minutes waiting on a Japan/SA restock, it packs profitable nearby round trips into the gap without missing the target wave.
[*][b]Semi-Markov restock engine[/b] — models OOS cooldown quantiles, 24h UTC demand curves, and Torn's random ±3% flight-time variance. Conservative by default so you stop flying into empty shops.
[*][b]More price sources[/b] — City Shop, Flight Club, [url=https://tornexchange.com/]Torn Exchange[/url] top-20 trader average, [url=https://weav3r.dev/]Weav3r[/url] Bazaar average, Item Market (5% tax ticked by default; 0% on bazaar), and manual overrides with sorting.
[*][b]Privacy-first[/b] — API keys never touch any backend DB, strict CSP locks outbound calls, and anonymous trip accuracy sharing can be switched off anytime in the banner or profile modal.
[*][b]Transparent timeline icons[/b] — shows your upcoming drug/med/booster cooldowns, OC ready, ranked war, and full energy/nerve bars as info icons even when you don't enforce them as hard limits.
[/list]

[b][size=14]Credits & Data[/size][/b]
[list]
[*]Inspiration & original concept: [url=https://www.torn.com/profiles.php?XID=2132482][b]TheMrMiku [2132482][/b][/url] — [url=https://www.torntravel.com/]torntravel.com[/url]
[*]Live stock & price feeds: Prombot, YATA, Weav3r, Torn Exchange, and Flight Club
[/list]

[b][size=14]Support / Bugs / Suggestions[/size][/b]
Drop bug reports, weird routes, or feature ideas right in this thread — I read everything and push updates pretty actively.

No paywalls and no ads, so if the tool saves you some wasted flights or nets you a bit of extra cash and you feel like tossing a Xanax or any item my way, it's always appreciated (totally optional): [url=https://www.torn.com/profiles.php?XID=3815420][b]Lithium69 [3815420][/b][/url].

Happy flying!
```

---

## Suggested Screenshots to Attach
1. **Classic timeline** (non-BETA): showing the summary KPI icons (`Net profit`, `Rate / hr`, `Total cash`), circular flags, amber pause badge, and short filler trips filling long waits.
2. **BETA 2-way plan**: showing `Pack outbound (sell)` + `Bring back (predicted)` + `Fly $0` / `Here $X` cash split.
3. **Settings panel in BETA**: showing `Torn buy budget` + `Fly with cash` with typed shorthand values (`1.5m`, `0`, etc.) and `Include pauses for next trip` ticked.
