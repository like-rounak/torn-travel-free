# Torn Forums Post (`Tools & Userscripts`)

> **Important:** Torn Forums uses a **WYSIWYG rich-text editor**, **not BBCode** (`[b]`, `[url]`, `[img]`, `[list]` will show up as raw text).
>
> **How to post cleanly:** Open this file on GitHub (`github.com/like-rounak/torn-travel-free/blob/main/forum.md`), highlight everything between the horizontal lines below, and **Copy → Paste** directly into Torn's editor. If any screenshot doesn't transfer automatically, right-click the image → **Copy Image** → **`Ctrl+V`** in Torn's editor (or click the Image icon and paste the direct `.png` URL listed at the bottom).

---

# **torn.travel — Free Travel Planner + BETA 2-Way Trading**

[**Open torn.travel (100% Free, No Ads, No Paywall)**](https://torn-travel-free.vercel.app/)
Source code (public): [github.com/like-rounak/torn-travel-free](https://github.com/like-rounak/torn-travel-free)
Userscript (Torn Web & Torn PDA): [torn-travel-free.vercel.app/userscript](https://torn-travel-free.vercel.app/userscript)
*(TL;DR at the very bottom if you just want the quick summary!)*

Hey everyone,

I built a free, open-source Torn travel planner and wanted to share it properly with the latest updates.

First — huge credit to [**TheMrMiku [2132482]**](https://www.torn.com/profiles.php?XID=2132482) and [**torntravel.com**](https://www.torntravel.com/). That site is the whole inspiration behind this — including the timeline layout and pausing for restock waves. I genuinely used his services a ton regularly... until I decided an end to capitalism (jk — seriously, massive respect to him for pioneering it). I just wanted a version that stays completely free for everyone, adds **BETA 2-way outbound trading**, and keeps API keys strictly in your own browser.

![Classic timeline — stock-aware timeline, restock curves, pauses, and short filler trips](https://raw.githubusercontent.com/like-rounak/torn-travel-free/main/docs/forum/classic-timeline.png)
*(Classic mode — stock-aware timeline, restock curves, pauses, and short filler trips)*

![BETA 2-way mode — live outbound sales + return load, Fly $0 mug-safe option](https://raw.githubusercontent.com/like-rounak/torn-travel-free/main/docs/forum/beta-two-way.png)
*(BETA 2-way mode — live outbound sales + return load, Fly $0 mug-safe option)*

### **How to use it**

- **No API key required to try it.** Set your capacity, travel method (Std / Airstrip / WLT / BCT), departure window, and filters manually right away.
- **Optional API key (local-only):** Click *API key* in the top right. Your key stays in your browser's `localStorage` and calls `api.torn.com` directly — never sent to my server or saved in any database.
  - *Public:* location, basic status, and live Torn City Shop / Item Market checks in BETA.
  - *Minimal (sweet spot for most folks):* exact flight timer, cooldowns/bars, auto-detected capacity, perks, OC & ranked war markers.
  - *Limited access:* adds auto wallet cash and live travel bag valuation (no need for a Full key).
- **Classic mode (default):** Use the *Fly with cash* slider (or type `10k`, `100k`, `1.5m`, `250000`, `0`, or leave blank for ∞). Pick your countries/categories, hit *Edit prices* for custom sell sources, and follow the timeline at the top.
- **BETA mode (toggle in the navbar):** Turns on **2-way trading** — what's genuinely new here! Pick your *Buy* source right on the plan header (*Best bulk*, *Bazaar avg*, *Market*, *Lowest*, or *City shop*):
  - Uses your API key (*Public* works) to check live City Shop stock and verify live Item Market listing depth for ALL market items (Trench Coat, clothing, weapons, armor, etc.) while you're in Torn on an active tab — capping unverified market buys to **1×** safely so a single cheap listing never looks like 29×.
  - **Include weapons & armor** (default **OFF**): lets you opt in to Arms Dealer weapons and armor when selling abroad.
  - Click any outbound Torn link to buy, and when you switch back to this tab it automatically refreshes your live Torn cash, City Shop stock, and market listings.
  - Set *Fly with cash* to **$0** to fly mug-safe and fund your return load from outbound sale revenue.
- **Pauses & filler trips:** Just like torntravel.com, pausing for a better restock wave is built in (and enabled by default under *Respect abroad stock*), plus long gaps automatically slot in profitable nearby round trips instead of sitting idle.

![BETA settings — Torn buy budget, Include weapons & armor (OFF), and Fly with cash](https://raw.githubusercontent.com/like-rounak/torn-travel-free/main/docs/forum/beta-settings.png)
*(BETA settings — Torn buy budget, Include weapons & armor (OFF), and Fly with cash)*

### **How it's different from torntravel.com**

- **BETA 2-way trading (new):** calculates what to buy in Torn to sell abroad (with live Torn City Shop stock checks, live Item Market depth checks, Black Market prices, 100/day cap, outbound blacklist, reload-on-return, and Torn-vs-flight cash split) alongside predicted return loads.
- **100% free & open source** — predictions, stock-aware planning, and price tools aren't locked behind a subscription.
- **More price sources** — City Shop, Flight Club, [Torn Exchange](https://tornexchange.com/) top-20 trader average, [Weav3r](https://weav3r.dev/) Bazaar average, Item Market (5% tax ticked by default; 0% on bazaar), and manual overrides with sorting.
- **Privacy-first** — API keys never touch any backend DB, strict CSP locks outbound calls, and anonymous trip accuracy sharing can be switched off anytime in the banner or profile modal.
- **Transparent timeline icons** — shows upcoming drug/med/booster cooldowns, OC ready, ranked war, and full energy/nerve bars as info icons even when you don't enforce them as hard limits.
- **Standalone Userscript (Web & Torn PDA):** Optional Shadow DOM HUD with live price/stock badges and safe `Fill X` quantity pre-fill.

### **Credits & Data**

- Inspiration & original concept (including timeline + restock pauses): [**TheMrMiku [2132482]**](https://www.torn.com/profiles.php?XID=2132482) — [torntravel.com](https://www.torntravel.com/)
- Live stock & price feeds: Prombot, YATA, Weav3r, Torn Exchange, and Flight Club

### **Support / Bugs / Suggestions**

Drop bug reports, weird routes, or feature ideas right in this thread — I read everything and push updates pretty actively.

No paywalls and no ads, so if the tool saves you some wasted flights or nets you extra cash and you feel like tossing a Xanax or any item my way, it's always appreciated (totally optional): [**Lithium69 [3815420]**](https://www.torn.com/profiles.php?XID=3815420).

### **TL;DR**

- Free, open-source travel planner inspired by **TheMrMiku [2132482]** / [torntravel.com](https://www.torntravel.com/) (credit to him for timeline + restock pauses): [torn-travel-free.vercel.app](https://torn-travel-free.vercel.app/)
- What's new here: **BETA 2-way outbound trading** with live City Shop stock, live Item Market depth checks (1× safe cap when unverified), optional weapons & armor (default OFF), auto-refresh when returning from Torn, and Fly $0 mug-safe planning.
- API key is optional & 100% browser-only (*Public* works for City Shop stock & market depth; *Limited access* adds cash & bag tracking).
- Optional Xan/item donations to keep it free: [**Lithium69 [3815420]**](https://www.torn.com/profiles.php?XID=3815420).

Happy flying!

---

## Direct Screenshot URLs (for Torn's Image button)

- **Classic timeline:** `https://raw.githubusercontent.com/like-rounak/torn-travel-free/main/docs/forum/classic-timeline.png`
- **BETA 2-way outbound trading:** `https://raw.githubusercontent.com/like-rounak/torn-travel-free/main/docs/forum/beta-two-way.png`
- **BETA settings:** `https://raw.githubusercontent.com/like-rounak/torn-travel-free/main/docs/forum/beta-settings.png`
