# MyCCS Brand Identity

Source of truth for the MyCCS mark. UI colour and type tokens live in [DESIGN.md](../../DESIGN.md) and [design-token.json](../design-token.json); this doc only links to them.

## 1. Brand nouns

| Group | Nouns |
| :--- | :--- |
| Campus | crest, shield, laurel, seal, department hall |
| Student life | lanyard, ID badge, QR code, event ticket, bulletin board |
| Discipline (IT, CS, LIS) | circuit trace, brackets, cursor, node, index |
| Actions | check-in, scan, key, bell |

**Avoid:** graduation caps, globes, lightbulbs, generic "M" monograms, gradients, literal phone or QR squares, shield-as-security clichés.

## 2. Concept

**Hub Dot** — two identical C tiles over an S tile; the student is the dot where all three meet.

- Tiles = department services (events, organisations, announcements, certifications) in one place.
- Dot = the student at the centre.
- CCS is carried by slots cut into the tiles (negative space), so it reads as a symbol first, letters second.

Rejected: Checked-In (lanyard check, too generic), Crest Code (reads as security shield), Circuit Laurel (fails at 16 px), Deck (too detailed), Hub without letters (generic app grid).

## 3. Black-and-white evaluation

| Test | Result |
| :--- | :--- |
| One colour | Solid shapes, no gradients; works in navy, black or white |
| 64 / 32 px | CCS legible |
| 16 px | Reads as four-tile grid with dot; still distinct |
| Reversed | Works white on `#0B2E59`; dark mode uses `#60A5FA` on `#0B2545` |
| Mirror / rotate | No accidental words or faces in the symbol itself |

Known risk: the S is a stencil S, so it can read as a "5" to some viewers. Always keep the C pair above it.

## 4. Visual identity

### Colour (monotone mark)

| Role | HEX | Use |
| :--- | :--- | :--- |
| Deep Crest Navy | `#0B2E59` | The mark (light surfaces) |
| Crest Canvas | `#F6F9FD` | Icon background, splash |
| Auditorium Navy | `#0B2545` | Dark-mode icon background |
| Dark-mode mark | `#60A5FA` | Mark on dark surfaces |

Contrast: navy on canvas is about 12:1; `#60A5FA` on `#0B2545` is above 4.5:1. Accent colours (Circuit Blue, Shield Cyan, Laurel Gold) stay out of the mark.

### Typography

Public Sans (display and body) with JetBrains Mono for labels, as defined in [DESIGN.md](../../DESIGN.md). The mark is symbol-only; no wordmark is shipped.

### Supporting motifs

- **Tile grid:** rounded-square tiles with 22-unit radius, matching card and chip radii.
- **Slot:** a pill-shaped cut entering from an edge; reuse for dividers, progress bars and empty states.
- **Dot:** the single circular accent for "you are here" (active tab, current event).

### Applications

Mockups are in [board/](board/index.html) (PNG slides `board/slide-01.png` to `slide-05.png`): app icon, browser tab, website, social avatar, badge, signage.

## 5. Asset map

| Asset | Path |
| :--- | :--- |
| Master SVG (navy) | `docs/brand/assets/myccs-symbol.svg` |
| White / black / app-icon / dark-mode SVG | `docs/brand/assets/myccs-symbol-*.svg` |
| Expo icons | `assets/icon.png`, `assets/android-icon-*.png`, `assets/splash-icon.png`, `assets/favicon.png` |
| Web-admin icons | `web-admin/public/` (`favicon.svg`, `favicon.ico`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `maskable-512.png`, `site.webmanifest`) |

Usage rules: [guidelines.md](guidelines.md).
