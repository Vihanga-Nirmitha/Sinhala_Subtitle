# Monetization plan: Adsterra now, Daraz affiliate next, sponsors later

## Phase 1: Adsterra (this week, you already have the account)
- You: create Banner 728x90, Banner 300x250 and Native Banner placements in the Adsterra panel and send me their keys/codes.
- Me: add an `AdsterraSlot` component (loads one placement, lazy, with a fixed height so the page doesn't jump).
- Placements: homepage between sections, category pages after every ~12 titles, title pages below the subtitle table.
- Keep every ad clearly apart from download buttons and labelled "Advertisement".
- Banners and native, plus (since 2026-12-25) the Social Bar on every public page and the Smartlink on the "watch online" button only. No popunder.
- No ads on 18+ pages (reuse the existing `data-no-ads` marker from AgeGate).
- Mobile: only the 300x250 banner (the 728x90 doesn't fit small screens).
- Ask Adsterra for the ads.txt line if they give one; add it to `src/app/ads.txt/route.ts`.
- Decide on AdSense: remove the AdSense script and component (my suggestion), or keep it until the review answers.

## Phase 2: Daraz affiliate (once you're accepted)
- You: apply to the Daraz Affiliate Program with the site URL; it may take days to approve.
- Me: add a small "Recommended" strip of 4-6 product cards (image, name, price, "View on Daraz").
- Where: title pages after the download, and the homepage; never on 18+ pages.
- Products: earbuds, Android TV boxes, phone accessories, power banks, mostly under LKR 5,000.
- Keep the product list in one file so you can swap products without code changes.
- Links marked `rel="sponsored nofollow"` with a short "affiliate link" note.
- Feature sale days (11.11, 12.12, payday sales) with a temporary banner.

## Phase 3: Measure (2-4 weeks after launch)
- Track clicks on ads and product cards with Vercel Analytics custom events.
- Compare earnings per 1,000 page views from Adsterra and Daraz; drop the placements that earn least.
- Check page speed after ads go in; remove a slot if it makes pages noticeably slower.

## Phase 4: Direct sponsors and Telegram (when traffic is steady)
- Add an "Advertise with us" page with traffic numbers from Vercel Analytics.
- Offer one fixed monthly banner slot to Sri Lankan businesses (replaces one Adsterra slot).
- Start a Telegram channel for new subtitles; sell sponsored posts once it grows.

## Not doing
- Popunders, redirect ads, paid shortlinks before downloads: they hurt Google ranking and visitor trust.
