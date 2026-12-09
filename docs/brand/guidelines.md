# MyCCS Logo Usage Guide

One page. Idea and rationale: [identity.md](identity.md).

## 1. The mark

Symbol only: two C tiles over an S tile with a centre dot. No wordmark or "CCS" text is added beside it.

## 2. Clear space

Keep **1 × the dot diameter** (one-sixth of a tile width) free on all sides. It scales with the mark.

## 3. Minimum size

| Use | Minimum |
| :--- | :--- |
| Screen | 24 px (16 px only as favicon, where it reads as a tile grid) |
| Print | 8 mm |

## 4. Colour

| Background | Mark |
| :--- | :--- |
| White or `#F6F9FD` | `#0B2E59` |
| `#0B2E59` or `#0B2545` | White, or `#60A5FA` in dark mode |
| Photo | White or black version on a calm area, or inside a navy rounded square |

Monochrome only. Never use Circuit Blue, Cyan or Gold in the mark.

## 5. Do

- Use the files in `docs/brand/assets/`; do not redraw.
- Keep the mark centred inside app-icon safe zones (Android adaptive icon: mark inside the inner 61%).
- Pair with Public Sans for any adjacent text.

## 6. Don't

- Stretch, rotate, outline, add shadows or gradients.
- Separate the dot from the tiles or reorder the tiles.
- Add the letters "CCS" beside or under it.
- Recolour outside the table above.
- Place on busy backgrounds without a container.

## 7. Where it is wired

- Mobile: `app.json` → `assets/icon.png`, adaptive icon (`#F6F9FD` background), splash, favicon.
- Web admin: `web-admin/index.html` links `favicon.svg`, `favicon.ico`, `apple-touch-icon.png` and `site.webmanifest` from `web-admin/public/`.
