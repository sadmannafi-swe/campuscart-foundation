# CampusCart — Social Media Branding & 20-Day Campaign

Everything needed to set up and run CampusCart's Facebook, Instagram and LinkedIn presence for the DIU launch. It is image-only (no video, Reels or animation), costs ৳0, and nothing has been published. You post everything yourself.

## Folder map

```
CampusCart-Marketing/
├── Branding/
│   ├── Logo/                 8 PNGs + CampusCart-Icon-Vector.svg (horizontal, stacked, icon; transparent / cream / navy)
│   ├── Facebook-Cover/       Facebook-Page-Cover-1640x624.png
│   ├── LinkedIn-Banner/      1512×256 PNG + 3024×512 high-resolution JPG
│   └── Profile-Assets/       FB/IG profile picture (1080), navy alternative, LinkedIn logo (400 & 1080),
│                             Instagram-Highlights/ (6 covers, 1080×1920)
├── Account-Descriptions/     Facebook.md · Instagram.md · LinkedIn.md (bios, About, contact, OWNER TO ADD items)
├── 20-Day-Campaign/
│   └── Day-01 … Day-20/
│       ├── Facebook/  Instagram/  LinkedIn/   images, named DXX-<FB|IG|LI>-<order>-<slug>.png
│       └── Captions.md        objective, format, image order, Bengali caption, English caption, CTA, hashtags, posting time
├── Marketing-Research/       Audience-Research.md · Competitor-Research.md · Content-Strategy.md (with sources + fact sheet)
└── Publishing-Calendar/      20-Day-Calendar.md (dates, times, formats, status column)
```

## Numbers

| | Count |
|---|---|
| Branding images | 21 PNG/JPG + 1 SVG |
| Campaign images | **114**: Facebook 34 · Instagram 58 · LinkedIn 22 |
| Posts | 60 (20 days × 3 platforms) |
| Single-image posts | 31 |
| Carousel / multi-image posts | 29 (2–4 images each) |
| Bilingual captions | 60 Bengali + 60 English, all unique |

## How to publish (each day)

1. Open `20-Day-Campaign/Day-XX/Captions.md`.
2. **Facebook:** create a post, add the images in the listed order, and paste the `বাংলা Caption` block, then the `English Caption` block.
3. **Instagram:** choose the images in order (a carousel when there is more than one) and paste the captions. The link goes in the bio, not the caption.
4. **LinkedIn:** for more than one image, use multi-image upload (or combine into a PDF "document" post). Paste the captions and put the website link in the **first comment**.
5. Post at the time in the calendar, reply to comments during the first hour, and tick the calendar.

Suggested start is **Friday 1 January 2027**. The fee copy on Days 14 and 20 ("no platform fee in January") is only correct in January, so re-check it if you start on another date.

## Rules this pack follows

- **DIU only.** No other university is shown or described as available.
- **No invented facts.** No user numbers, sales figures, awards, partnerships, testimonials or DIU endorsement. Every product claim is listed with its source in `Marketing-Research/Content-Strategy.md` → *Fact sheet*.
- **Demo data is labelled.** Every image showing stores, products, orders, donors or rooms carries **"Illustrative demo · Sample stores"**. These come from a throwaway local database with fictional sample stores. **Production data was not touched**, and no fake users or orders were created in production.
- **Blood donation** is always paired with: *not an emergency medical service; no donor is guaranteed*.
- **Real UI.** Phone and laptop mockups are screenshots of the actual CampusCart interface (local build). Device split: **83% phone / 17% laptop** (55 phone screens, 11 laptop screens).
- **Authentic DIU visual.** The only campus photo is the DIU building image you supplied (already on the site). The DIU logo is not used.

## Before you publish: owner checklist

- [ ] **Handles:** reserve the same handle on Facebook, Instagram and LinkedIn (suggested `campuscartbd`) and fill it in the Account-Descriptions files.
- [ ] **Email / address / hours:** marked **OWNER TO ADD**. No public email was found; WhatsApp +880 1883-240405 is the only verified contact.
- [ ] **Team consent (Day 19):** the posts use names, roles and photos from the public About page. Confirm each person agrees to appear in social posts, or remove that day's team images.
- [ ] **UI wording:** the live home page tile reads "Basa**L**agbe" while everywhere else says "Basha**L**agbe". The campaign uses **BashaLagbe**; consider fixing the tile in the app so they match.
- [ ] Check the fee rules are unchanged before Day 14.
- [ ] Optional: after week 1, move posting times to the best hours shown in your analytics.

## QA summary

- Every image was inspected on contact sheets. Fixes made: layouts with too much empty space, small phones, demo tags overlapping content, a Bengali eyebrow font fallback, and the footer logo disappearing on gold backgrounds.
- Sizes: Facebook/Instagram 1080×1350 or 1080×1080; LinkedIn 1200×627 or 1200×1200; cover, banner, logos and highlights at the platform sizes in `Content-Strategy.md`.
- No duplicate images (checksum check across all 135 image files). No caption is repeated across platforms or days.
- URLs in captions point only to `https://www.campuscart.com.bd`, `/sell` and `/stores`, all existing pages.

## Regenerating

The source for these images is in `marketing-build/` (HTML/CSS layouts rendered with Playwright). Edit `spec-*.cjs` or `captions.cjs`, then run:

```bash
cd marketing-build && node render.cjs spec-days-a.cjs && node render.cjs spec-days-b.cjs && node write-docs.cjs
```

Rendering needs the local font files and UI screenshots, which are not committed. Re-capture them with `seed-demo.cjs` + `capture.cjs` against a local, throwaway database only.
