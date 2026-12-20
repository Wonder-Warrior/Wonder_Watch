# WonderWatch Design System — Precision Matte (Lime & Obsidian)

> **Status:** Phase 1 Complete (Token Architecture & Component Mapping). No application HTML pages have been edited yet pending approval.

---

## 1. Codebase UI Audit

WonderWatch is a static multi-page HTML/JS application using Tailwind CSS Play CDN (`cdn.tailwindcss.com`), vanilla JavaScript modules, and native WebView wrappers (`desktopclient/`, `androidclient/`).

### Current Violations Inventory

| File | Gradients | `backdrop-blur` | Oversized / Pill Radii | Shadows / Glows | Pure Black (`#000` / `bg-black`) | Legacy `#3BFF53` / `#050608` | `800`/`900` Weights | Sparkle Icons / Emojis |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `index.html` | 8 | 14 | 49 | 42 | 7 | 13 | 14 | 5 (`🔥✨⭐🎬` + wand) |
| `watch.html` | 15 | 11 | 69 | 43 | 7 | 18 | 41 | 6 (wand) |
| `library.html` | 4 | 2 | 16 | 9 | 3 | 10 | 11 | 0 |
| `settings.html` | 3 | 1 | 22 | 10 | 0 | 12 | 12 | 1 (`fa-sparkles`) |
| `downloads.html` | 2 | 3 | 10 | 8 | 0 | 10 | 6 | 1 (wand) |
| `party.js` | 1 | 2 | 31 | 13 | 3 | 5 | 10 | 1 + reaction emojis |
| `guide.js` | 0 | 1 | 14 | 3 | 2 | 0 | 6 | 1 (wand) |
| `folder-scanner.js` | 0 | 1 | 9 | 5 | 1 | 1 | 4 | 0 |
| `theme.js` | 7 | 0 | 0 | 3 | 0 | 5 | 0 | 1 (`🎅` + Xmas FX) |
| **Total** | **40** | **35** | **220** | **136** | **23** | **74** | **104** | **16+** |

### Key Structural Issues Found
1. **Duplicated Inline Config & CSS:** All 5 HTML pages duplicate `tailwind.config = { ... }`, `<style>` resets, scrollbars, `.ww-sticky-header`, `.ww-skeleton`, and `.ww-toast` (`downloads.html` lines 88–107 also contain a stray broken `.ww-toast` CSS fragment).
2. **Off-Spec Visual Language:** Heavy blue-tinted blacks (`#050608`–`#20222a`), hyper-neon `#3BFF53` with green outer glows (`shadow-brand-500/*`), pill containers (`rounded-2xl`, `rounded-3xl`, `rounded-full`, `rounded-[28px]`), glassmorphic `backdrop-blur-md/2xl` overlays, `Outfit`/`Plus Jakarta Sans` at `font-black` (`900`), and decorative ambient blur backdrops (`#watchBackdropBg`, `#overviewAmbientBanner`).
3. **Theme Override Coupling:** `theme.js` currently injects `!important` Tailwind class overrides for legacy `.bg-surface-*` / `.bg-brand-*` utilities and mounts an interactive Christmas canvas/SVG/gradient/emoji FX engine.

---

## 2. Centralized Token Setup (Phase 1 Files)

In Phase 2, every HTML page will drop its duplicated inline `tailwind.config` and base `<style>` rules and load:

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
<script src="https://cdn.tailwindcss.com"></script>
<script src="./tailwind.config.js"></script>
<link rel="stylesheet" href="./design-tokens.css">
```

### Core Token Reference (`design-tokens.css` & `tailwind.config.js`)

| Category | CSS Variable | Tailwind Class | Value | Usage Rule |
| --- | --- | --- | --- | --- |
| Canvas | `--pm-canvas` | `bg-canvas` | `#0C0D0C` | Page background, sticky header, media stage (never `#000000`) |
| Surface 1 | `--pm-surface-1` | `bg-surface-1` | `#131513` | Cards, panels, sidebars, modals, popovers |
| Surface 2 | `--pm-surface-2` | `bg-surface-2` | `#1B1E1B` | Inputs, selects, hover state luminance lift, secondary buttons |
| Hairline Default | `--pm-border-default` | `border-hairline` | `rgba(240, 245, 235, 0.08)` | `1px solid` structural framing and dividers |
| Hairline Hover/Focus | `--pm-border-hover` | `border-hairline-hover` | `rgba(240, 245, 235, 0.18)` | Hover state border brightening, floating overlay outline |
| Text Primary | `--pm-text-primary` | `text-ink-primary` | `#F2F4F0` | Titles, primary copy, active values (17.6:1 on canvas) |
| Text Secondary | `--pm-text-secondary` | `text-ink-secondary` | `#9BA097` | Descriptions, secondary labels (6.9:1 on Surface 1) |
| Text Muted | `--pm-text-muted` | `text-ink-muted` | `#5F645C` | Metadata dividers, placeholders, non-essential captions |
| Signal Lime | `--pm-accent` | `bg-accent` / `text-accent` | `#B4F030` | Primary CTAs, active nav indicator, live dots, focus rings |
| Signal Lime Hover | `--pm-accent-hover` | `hover:bg-accent-hover` | `#A0D924` | Hover state for primary CTAs |
| Lime Tint / Border | `--pm-accent-tint` / `--pm-accent-border` | `bg-accent-tint` / `border-accent-border` | `rgba(180,240,48,0.10)` / `0.30` | Active nav chips, subtle accent tags, active switch track |
| Text on Accent | `--pm-text-on-accent` | `text-ink-inverse` | `#0C0D0C` | Mandatory text color on `#B4F030` (14.3:1) and solid danger (4.7:1) |
| Semantic | `--pm-success` / `--pm-warning` / `--pm-danger` | `text-semantic-*` | `#4CB86A` / `#D9A126` / `#D94B4B` | Status indicators, alerts, destructive actions |
| UI / Display Font | `--pm-font-sans` | `font-sans` / `font-display` | `Instrument Sans`, `Inter`, system-ui | Display: `600`, `-0.025em`, `1.15`. Section: `500`, `-0.015em`. Body: `14–15px`, `1.55`. |
| Data / Mono Font | `--pm-font-mono` | `font-mono` | `JetBrains Mono`, monospace | Micro-labels/badges/timestamps: `11px`, uppercase, `0.08em`, `tabular-nums` |
| Border Radius | `--pm-radius-card` / `-control` / `-tag` | `rounded-card` / `-control` / `-tag` | `6px` / `4px` / `2px` | Strict geometry. Zero `rounded-2xl`, `rounded-3xl`, or pill containers. |
| Elevation | `--pm-shadow-none` / `--pm-shadow-overlay` | `shadow-none` / `shadow-overlay` | `none` / `0 12px 32px rgba(0, 0, 0, 0.55)` | Zero shadows on cards/buttons; overlay shadow on modals/popovers/dropdowns only |
| Motion | `--pm-transition` | `duration-mechanical ease-mechanical` | `150ms cubic-bezier(0.2, 0, 0, 1)` | Border/luminance shifts only. Zero `translateY` lifts or bouncy springs. |

---

## 3. Existing Component → Precision Matte Mapping

| Existing Component & Location | Legacy Styling (To Remove) | Precision Matte Replacement |
| --- | --- | --- |
| **Sticky Top Header** (`header.ww-sticky-header` on all 5 pages) | `backdrop-blur-md/2xl`, `bg-surface-950/90`, negative `box-shadow`, gradient play logo badge (`from-brand-500 to-brand-300 rounded-xl shadow-brand-500/25`), `font-black` wordmark | `.pm-header` (`#0C0D0C`, `1px` hairline bottom border, zero blur/shadow). Solid `#B4F030` `4px` mark with `#0C0D0C` icon, `600` weight `Instrument Sans` wordmark. |
| **Desktop Nav & Mobile Drawer** (`#desktopCategoryNav`, `#mobileNavDrawer` in `index.html`) | Pill container (`rounded-2xl backdrop-blur-md shadow-inner`), rainbow per-icon colors, `rounded-xl` cat-pills | Flat inline hairline rail using `.pm-nav-link` (`4px` radius, `#9BA097` default, `#B4F030` active indicator + `--pm-accent-tint`). Mobile drawer: `#131513` surface + hairline dividers. |
| **Spotlight Hero** (`#heroSection`, `#heroCard` in `index.html`) | `rounded-3xl shadow-2xl`, multi-layer `bg-gradient-to-t/r`, `backdrop-blur-md` crown pill badge, `font-black` title | Asymmetric editorial split/framed panel (`.pm-panel`, `6px` radius): crisp artwork viewport + solid matte `#131513` metadata/action pane separated by `1px` hairline. Mono index `01 / 06`, `600` display title, solid `#B4F030` CTA. |
| **Central Search & Live Results** (`#searchInput`, `#searchResults`, Quick chips in `index.html`) | Centered headline, `rounded-3xl border-2 shadow-2xl focus:ring-4`, `backdrop-blur-2xl` results dropdown | Left-aligned structural search bar (`.pm-input`, `4px` radius, `#1B1E1B` fill, `1px` hairline -> `#B4F030` on focus). Quick suggestions as `.pm-tag` chips (`2px`). Results dropdown as `.pm-popover` (`6px`, `--pm-shadow-overlay`, zero blur). |
| **Section Headers** (`index.html`, `library.html`, `watch.html`) | Emojis (`🔥✨⭐🎬`), colored vertical pill bars (`w-2.5 h-6 rounded-full`), uppercase `font-bold` `Outfit` | Hairline top/bottom structural header row: `.pm-section-title` (`500` weight, `-0.015em`) + `.pm-mono-label` index/count + subtle `.pm-btn-ghost` "View All" action. Zero emojis or sparkle icons. |
| **Anime Poster & History Cards** (`renderGrid`, `renderUserPersonalizedSections` in `index.html`, `library.html`) | `rounded-2xl shadow-lg`, poster gradient overlays, `group-hover:scale-105`, `rounded-md` / `bg-black/80` badges | `.pm-card` (`6px`, `#131513` -> `#1B1E1B` on hover, border `0.08` -> `0.18`, zero shadow, zero zoom/lift). Flat `#0C0D0C` hairline footer/header strips + `.pm-tag` (`2px`, `JetBrains Mono` `11px`, `tabular-nums`) for `EP`, `HD/SD`, score, and timestamp. |
| **Cinema Player & Viewport States** (`#playerViewport`, `#byosEmptyState`, `#vaultPermissionState`, `#byosErrorState`, `#youtubeThemeState`, `#cinemaControls` in `watch.html`) | `rounded-3xl shadow-2xl`, `bg-black`, `bg-gradient-to-br` empty states, `backdrop-blur-md`, gradient controls overlay, ambient blur backdrops (`#watchBackdropBg`, `#overviewAmbientBanner`) | Remove ambient blur backdrops. Player frame: `#0C0D0C` canvas + `1px` hairline (`6px` radius on desktop, `0` on mobile/fullscreen). Empty/error states: flat `#131513` structured panels. Cinema controls: solid/matte `#0C0D0C` bar with `4px` controls and `#B4F030` scrubber fill (no gradient). |
| **Player Action Bar, Episodes & Franchise Panels** (`watch.html`) | `rounded-2xl/3xl shadow-xl`, `backdrop-blur-xl`, `fa-wand-magic-sparkles` on Upscaler, `rounded-full` dots | `.pm-panel` (`6px`) with hairline section dividers. Controls use `.pm-btn-secondary` / `.pm-btn-primary` (`4px`). Replace wand-sparkle icon with `fa-sliders` / `fa-microchip`. Episode rows use surface-1/surface-2 stepping with `JetBrains Mono` episode numbers (`tabular-nums`) and `2px` `.pm-tag` badges (`FILLER`, `VAULTED`). |
| **Franchise Skill Tree Modal** (`#franchiseTreeModal` in `watch.html`) | `#050608` bg, green radial dot grid background (`radial-gradient`), `rounded-xl` pills | Solid `#0C0D0C` canvas with `1px` structural hairline grid/lines (no radial-gradient dots), `.pm-tabs` filter bar, `.pm-card` nodes (`6px`). |
| **Watch Together Modal & Live Sidebar** (`party.js`: `#wwPartyModal`, `#wwPartySidebarCard`, `#wwPartySyncStrip`, `#wwPartyHashBanner`, `#wwPartyVoiceBox`, `#wwPartyChatFeed`, `#wwPartyVoiceHud`) | `backdrop-blur-md`, `bg-gradient-to-r`, `rounded-2xl/3xl`, `shadow-brand-500/5`, `wwVoiceRingPulse` green glow, `rounded-full` unread badges | `.pm-modal` / `.pm-panel` (`6px`, `--pm-shadow-overlay` for modal, `none` for sidebar). Live status uses `.pm-status-dot` (`#B4F030`, zero glow). Speaking state uses `1px solid #B4F030` crisp border (no glowing box-shadow). Hash warnings use `--pm-warning` (`#D9A126`). |
| **Modals & Popovers** (`#authModal`, `#clearHistoryModal`, `#clearListModal`, `#updateModal`, `#anime4kModal`, `#mediaSourcesModal`, `guide.js`, `folder-scanner.js`) | `bg-black/80 backdrop-blur-md`, `bg-gradient-to-b`, `rounded-[28px]` / `rounded-3xl`, `ring-1 ring-white/5`, icon-in-colored-box headers | `.pm-scrim` (`rgba(12,13,12,0.84)`, zero blur) + `.pm-modal` (`#131513`, `1px solid var(--pm-border-hover)`, `6px` radius, `0 12px 32px rgba(0,0,0,0.55)`). Hairline header/footer dividers, `4px` controls, `2px` tags. |
| **Settings Forms, Toggles & Source Cards** (`settings.html`) | `rounded-3xl` sections, pill `.ww-switch` (`9999px`), `fa-sparkles` icon, gradient progress bar, gradient theme swatches | `.pm-panel` (`6px`) with `.pm-divider` rows. `.pm-switch` (`4px` housing, `2px` slider), `.pm-tabs` segmented Language control, `.pm-input` / `.pm-select` (`4px`), flat solid `#B4F030` progress bar. Replace `fa-sparkles` with `fa-display` / `fa-sliders`. |
| **Downloads Page** (`downloads.html`) | Centered AI-style hero + `rounded-full` pill badge + `rounded-3xl shadow-2xl` centered card + `fa-wand-magic-sparkles` + broken `.ww-toast` CSS | Structural left-aligned 2-column / split architectural layout with hairline spec table (Windows x64, Android APK, PWA), crisp `JetBrains Mono` version readouts, `.pm-btn-primary` / `.pm-btn-secondary` (`4px`). |
| **Toasts, Skeletons & Empty States** (all pages) | Pill `.ww-toast` (`rounded-full backdrop-blur` + green glow), gradient shimmer `.ww-skeleton`, `rounded-3xl` empty card | `.pm-toast` (`6px`, `#131513`, `2px` `#B4F030` left accent rule, `--pm-shadow-overlay`), `.pm-skeleton` (flat matte luminance pulse, zero gradients), `.pm-empty-state` (`6px`, hairline border). |

---

## 4. Open Decisions Before Phase 2

1. **`theme.js` & Special Themes Section (`settings.html`):** Currently `theme.js` defines 7 neon/colored themes plus an interactive Christmas FX engine (snowfall canvas, radial gradients, Santa SVG, `🎅` emoji). Confirm preference:
   - **Option A (Recommended — Strict Precision Matte):** Refactor `theme.js` so **Precision Matte (Lime & Obsidian)** is the sole system theme (removing neon overrides, gradients, and Christmas FX/emojis), replacing the Special Themes picker in `settings.html` or locking it to matte-compliant controls.
   - **Option B (Matte Accent Variants):** Keep a minimal matte accent selector in `settings.html` where `theme.js` swaps only `--pm-accent` / `--pm-accent-hover` CSS variables on the fixed `#0C0D0C`/`#131513`/`#1B1E1B` obsidian surfaces (still removing gradients, glows, and Christmas FX).
2. **Native Client Chrome (`androidclient/` & `desktopclient/`):** Should Phase 2 also update native window/splash hex values (`androidclient/app/src/main/res/values/colors.xml` and `desktopclient/src/Program.cs`) from `#050608` / `#3BFF53` / `#171821` to `#0C0D0C` / `#B4F030` / `#1B1E1B`?
3. **Favicon SVG Data-URI:** Replace the inline gradient rounded-rect SVG favicon across all 5 HTML heads with a flat `#B4F030` matte mark (`#0C0D0C` play icon, tight `6px`-equivalent corner geometry).
