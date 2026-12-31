# Monetization plan: Adsterra download steps and sponsors now, Daraz affiliate next

## Phase 1: Adsterra (changed 2026-12-26: banners earned nothing)
- No Adsterra banners, native ads or popunder script. Only the Social Bar (every public page) and the Smartlink.
- Smartlink: the "watch online" button, the download page `/get/<slug>/<id>`, and the subtitle request box on a search with no results.
- Request box: always two steps, then "Send request".
- Download page: two steps, each opens the Smartlink in a new tab and waits 5 seconds; then the download is instant, and the download button opens the Smartlink once more (since 2026-12-31). After a full unlock, one step per file for 5 minutes (30 until 2026-12-31).
- The steps are honestly called ads, never "verification".
- To check: ask the Adsterra manager whether "open an ad to unlock" is allowed with the Smartlink.
- Measure `download_step` and `download_click` (Vercel Analytics events); if many people stop at step 2, go down to one step (`STEPS` in `UnlockDownload.tsx`).

## Sponsor spots (since 2026-12-26)
- Three spots, set in `src/lib/sponsors.ts`: download page, title/episode pages (both 300x250), top of the home page (970x90, phones 320x100). A free spot shows "Advertise here" and links to `/advertise`.
- Prices are not published (contact for rates).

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
- Sell the three sponsor spots to Sri Lankan businesses, with monthly traffic numbers from Vercel Analytics.
- Start a Telegram channel for new subtitles; sell sponsored posts once it grows.

## Not doing
- Popunder script (fires on any click), redirect ads, paid shortlinks.
