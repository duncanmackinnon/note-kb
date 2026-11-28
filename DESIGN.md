# DESIGN.md: Note KB Archival Fieldbook

## Identity & Mood

- **Product**: Note KB (evidence-grounded lecture notebook, stylus ink studio, and spaced-repetition workspace)
- **Visual Language**: Archival Fieldbook
- **Brand Mark**: Typographic wordmark `Note KB` paired with a double vertical Cornell margin rule (`||`). Zero mascot illustrations, zero sparkle icons, and zero fabricated badges.
- **Identity Motif**: A deliberate archival Cornell margin rule (`2px solid` + quiet `1px` rule) separating provenance, timestamps, and evidence anchors from authored notes and structured prose.
- **Dial**: `ENERGY 2 / RHYTHM 2 / MOTION 1`

## Design Read

> Reading this as: evidence-grounded lecture notebook and study workspace for university students and researchers, in an Archival Fieldbook visual language, dial ENERGY 2 / RHYTHM 2 / MOTION 1.

## Color Palette (Light & Dark Modes)

Core palette is restrained to warm neutral paper/slate tones and one deliberate Oxford indigo ink accent, plus semantic status accents used exclusively alongside text labels and icons:

### Light Mode (Warm Archival Cream & Oxford Ink)

- `--bg-desk`: `#f3f0e8` (desk backdrop)
- `--bg-sidebar`: `#faf8f3` (navigation rail)
- `--bg-panel`: `#ffffff` (primary reading & editing surfaces)
- `--bg-subtle`: `#efeae0` (secondary bars, segmented controls, and callouts)
- `--ink`: `#171b24` (primary ink, 17.23:1 on `#ffffff`)
- `--ink-secondary`: `#414a5c` (secondary prose, 8.90:1 on `#ffffff`)
- `--ink-muted`: `#596173` (metadata & captions, 6.21:1 on `#ffffff`, 5.18:1 on `#efeae0`)
- `--border`: `#d7d1c4` (structural hairline)
- `--border-strong`: `#7d776b` (interactive control boundaries, 4.45:1 on `#ffffff`)
- `--accent`: `#1b3d9c` / `--btn-primary-bg`: `#17328a` (Oxford indigo ink, 11.29:1 with `#ffffff` text)
- `--accent-soft`: `#eef2ff` (active workspace states, 10.10:1 with `#17328a`)
- `--emerald`: `#146c35` on `#edf9f1` (verified/ready evidence, 6.02:1)
- `--amber`: `#8a4105` on `#fef7e6` (semantic reconstruction / due mastery, 6.93:1)
- `--crimson`: `#a61b1b` on `#fef0f0` (recording / error state, 6.78:1)

### Dark Mode (Walnut-Slate Study Desk)

- `--bg-desk`: `#12141a` (deep charcoal desk)
- `--bg-sidebar`: `#171a22` (navigation rail)
- `--bg-panel`: `#1e222d` (reading & editing surfaces)
- `--bg-subtle`: `#262b38` (secondary bars and callouts)
- `--ink`: `#f1efe9` (warm ivory ink, 13.82:1 on `#1e222d`)
- `--ink-secondary`: `#cbd2df` (secondary prose, 10.46:1 on `#1e222d`)
- `--ink-muted`: `#a1abbd` (metadata & captions, 6.87:1 on `#1e222d`, 6.11:1 on `#262b38`)
- `--border`: `#343b4c` (structural hairline)
- `--border-strong`: `#7e889e` (interactive control boundaries, 4.47:1 on `#1e222d`, 3.97:1 on `#262b38`)
- `--accent`: `#9bb8ff` / `--btn-primary-bg`: `#294db8` (7.37:1 with `#ffffff` text; 8.09:1 for `#9bb8ff` on `#1e222d`)
- `--accent-soft`: `#1e2d4f` (active workspace states, 6.93:1 with `#9bb8ff`)
- `--emerald`: `#7be09f` on `#142b1e` (9.33:1)
- `--amber`: `#f4c16d` on `#2c2212` (9.44:1)
- `--crimson`: `#fca5a5` on `#31181c` (8.66:1)

## Typography

- **UI & Controls (`--font-sans`)**: Humanist sans stack (`Inter`, system UI) for dense toolbar controls, forms, and navigation clarity.
- **Structured Notes & Recall (`--font-serif`)**: Editorial serif stack (`Charter`, `Iowan Old Style`, `Palatino Linotype`, Georgia) for long-form lecture notes, overviews, verbatim excerpts, and study cards so reading feels like a scholarly textbook rather than a generic SaaS dashboard.
- **Timestamps, Codes & Snippets (`--font-mono`)**: Monospace with `font-variant-numeric: tabular-nums` restricted to timestamps, course codes, and code blocks so live audio readouts never jitter.
- **Fluid Type Scale**: `clamp()` scale on display headings and reading headers so phone, tablet, and desktop proportions reflow naturally without oversized mobile headings.

## One-Line Decision Reasons (R-31)

- **Color Palette**: Warm archival cream paired with one Oxford indigo accent mirrors ink on study paper and provides a calm, high-contrast reading ground with a single action color.
- **Light/Dark Theme**: Students review lectures in bright classrooms and late-night libraries, so both a cream day mode and a walnut-slate dark mode are shipped as equal first-class surfaces.
- **Typography**: Pairing editorial serif prose with crisp sans controls and tabular monospace timestamps separates long-form academic comprehension from interface chrome and time markers.
- **Layout & Rhythm**: A collapsible course rail, synchronized audio timeline, split notebook/evidence stage, and on-demand grounded query drawer prioritize the active note-taking and verification task over template cards.
- **Cornell Margin Motif**: A vertical margin border on definitions, excerpts, warnings, and exam cues visually separates source provenance from authored notes without decorative gradient bars.
- **Spacing & Elevation**: Flat bordered panels establish clean ground-plane alignment while reserving shadow strictly for floating drawers, dialogs, and the physical ink sheet.
- **Icons**: Lucide technical strokes match the crisp line weight of ruled notebook lines and are paired with text labels or `aria-label` attributes, excluding generic AI sparkle glyphs.
- **Motion**: `MOTION 1` uses brief 120ms hover/focus state transitions and respects `prefers-reduced-motion: reduce` with zero idle loops or ambient animations.
