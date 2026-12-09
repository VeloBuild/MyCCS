# MyCCS Splash Logo Brief (`SCRUM-19` / `spec-10-app-splash`)

> **Placeholder Status:** No standalone official CCS crest SVG exists in this repository. Per project direction, this asset set is a **geometric placeholder lettermark** derived strictly from the `CCS` name and `CCS_CREST_COLORS` (`src/theme/ccsCrest.ts` on `develop`). Do not treat it as a replacement for the official College of Computer Studies (LPU) institutional crest; swap it 1:1 once an official vector crest is supplied.

---

## 1. Brief

- **Product:** MyCCS — Expo React Native mobile app for the College of Computer Studies (LPU).
- **Use case:** Native app launch splash mark (iOS & Android 12+ SplashScreen API), light and dark surfaces.
- **Brand adjectives:** Institutional, precise, legible, modern, restrained.
- **Constraints:**
  - Preserve CCS identity; do not invent a new institutional emblem or mascot.
  - Transparent background, centered on a square canvas with Android 12+ circular mask safe padding.
  - Pure geometric vector paths (no `<text>`, no embedded rasters, no filters/gradients).

---

## 2. Concept Rationale

The mark is a custom-constructed geometric **CCS** lettermark built from pure circular arcs and straight stems (`viewBox="0 0 256 256"`, bounding box `154 × 76`, `14`-unit uniform stroke, `8`-unit letter spacing). Avoiding any invented shield, circuit, or academic motif keeps the placeholder faithful to CCS identity while providing production-grade splash geometry. Alternating **Navy (`#0B2E59`)** on the outer letters (`C`, `S`) with **Royal Blue (`#0052CC`)** on the center `C` creates symmetric rhythm and immediate brand recall, while collapsing cleanly into a single-tone silhouette for monochrome and dark-mode contexts.

### Android 12+ Safe-Zone Geometry
- Canvas: `256 × 256` (`1024 × 1024` rendered PNG).
- Android 12+ circular mask diameter: `66.7%` (`r = 85.33` units on `256 × 256`).
- Mark margins: `L/R = 51` units (`19.9%`), `T/B = 90` units (`35.2%`); max rounded-corner radius from center is `79.04` units (`6.3` units / `~25 px` at `1024×1024` inside the circular safe zone).

---

## 3. Colour Values

| Role | Token Source | Hex | Usage |
| :--- | :--- | :--- | :--- |
| Primary Navy | `CCS_CREST_COLORS.navy` (`src/theme/ccsCrest.ts`) | `#0B2E59` | Outer `C` and `S` in `splash-mark.svg` |
| Accent Royal Blue | `CCS_CREST_COLORS.royalBlue` (`src/theme/ccsCrest.ts`) | `#0052CC` | Center `C` in `splash-mark.svg` |
| Light Splash Canvas | `CCS_CREST_COLORS.canvas` (`src/theme/ccsCrest.ts`) | `#F6F9FD` | Recommended light splash surface |
| Paper / Reversed Mark | `CCS_CREST_COLORS.paper` / `color.neutral.0` (`docs/design-token.json`) | `#FFFFFF` | One-colour reversed mark (`splash-mark-reversed.svg`) |
| Dark Splash Surface | `myccs-theme.dark.surface.background` (`docs/design-token.json`) | `#020617` | Dark-mode splash surface pairing |
| Dark Primary Surface | `myccs-theme.dark.surface.primary` (`docs/design-token.json`) | `#0F172A` | Alternate dark surface pairing |

*(Reference brand tokens in `docs/design-token.json`: `brand.blue.900` `#062A55`, `brand.blue.700` `#075AA8`, `brand.blue.600` `#087AC1`, `brand.cyan.500` `#00B8E6`, `brand.gold.500` `#D4AF37`.)*

---

## 4. Test Results

| Test | Tool / Method | Result |
| :--- | :--- | :--- |
| **SVG Audit** | `svg_audit.py` on both SVGs | **Pass (`99/100`)** — 0 live `<text>`, 0 rasters, 0 filters/gradients, 35 anchors, exact symmetry (`L51 R51 T90 B90`). Single `INFO [small-in-canvas]` is intentional for Android 12+ splash safe padding. |
| **16 px Scale** | `render_png.py --size 16` + visual check | **Pass** — All three glyphs (`C`, `C`, `S`) remain distinct with open `C` apertures and legible `S` spine despite splash safe padding. |
| **32 px & 96 px Scale** | `preview_sheet.py` HTML render + visual check | **Pass** — Crisp geometry, balanced kerning, clear navy/royal-blue contrast. |
| **One-Colour** | `preview_sheet.py` monochrome check | **Pass** — Unified silhouette reads cleanly without relying on colour separation. |
| **Reversed (Dark Mode)** | `splash-mark-reversed.svg` (`#FFFFFF`) on `#020617` / `#0F172A` | **Pass** — Stroke optically thinned from `14` → `13` units (`R_in` opened by `1` unit) to counter white-on-dark irradiation; counters match light-mode visual weight. |
| **1024×1024 PNG** | `render_png.py --size 1024` + PNG header/pixel check | **Pass** — Exact `1024×1024`, 8-bit RGBA (`color_type=6`), verified transparent corners `(0, 0, 0, 0)`. |

---

## 5. Deliverables

1. `assets/splash/splash-mark.svg` — Full-colour geometric SVG (`256×256` viewBox, transparent, Android 12+ safe padding).
2. `assets/splash/splash-icon.png` — `1024×1024` transparent RGBA PNG rendered from `splash-mark.svg`.
3. `assets/splash/splash-mark-reversed.svg` — Optically thinned one-colour `#FFFFFF` dark-mode variant.
4. `assets/splash/BRIEF.md` — This brief, rationale, colour tokens, and test results.
