# Radar de Tendencias — Design System (`.interface-design/system.md`)

## Direction & Feel
- **Aesthetic:** Executive Intelligence / Architectural Precision (Bloomberg / Linear / Vercel sensibility).
- **Primary mode:** Dark obsidian (`#0B0D12`) with crisp cobalt blue accent (`#3B82F6`), plus clean corporate slate light mode (`#F8FAFC` / `#2563EB`).
- **No-go list:** No decorative gradients, no pill buttons, no neon glows or particle backgrounds.

## Color Tokens
- **Dark (default):**
  - `--page`: `#0b0d12` (Obsidian canvas)
  - `--surface`: `#12151e` (Steel panel surface)
  - `--surface-2`: `#0d1017` (Inset inputs, selects, and control rails)
  - `--surface-3`: `#181c27` (Hover / disabled fill)
  - `--text`: `#f3f5f9` (Crisp white-slate primary ink)
  - `--text-2`: `#9aa4b8` (Muted steel secondary labels)
  - `--muted`: `#6b768c` (Tertiary metadata)
  - `--accent`: `#3b82f6` (Executive Cobalt Blue CTA & active indicator)
  - `--accent-text`: `#60a5fa` (Readable link/highlight blue on dark)
  - `--on-accent`: `#ffffff`
  - `--border`: `rgba(255, 255, 255, 0.08)` (Subtle structural divider)
  - `--border-strong`: `rgba(255, 255, 255, 0.15)` (Control & panel outline)
- **Light (corporate slate twin):**
  - `--page`: `#f8fafc`, `--surface`: `#ffffff`, `--surface-2`: `#f1f5f9`, `--text`: `#0f172a`, `--text-2`: `#475569`, `--accent`: `#2563eb`, `--border`: `#e2e8f0`, `--border-strong`: `#cbd5e1`.

## Typography
- **Display (`--font-display`):** `Space Grotesk` (500, 600, 700, SIL OFL) — headings, tabs, KPI values (`tabular-nums`), tight negative tracking (`-0.02em` to `-0.04em`), wide tracking (`0.08em`–`0.16em`) for micro labels.
- **Body (`--font-body`):** `DM Sans` (300–700, SIL OFL) — body copy, tables, inputs (`15px` base, `1.5` line-height).

## Depth, Geometry & Texture
- **Depth strategy:** Borders-only (`1px solid`), subtle surface elevation shifts (`#080a0f` → `#0b0d12` → `#12151e` → `#181c27`).
- **Border radius:** Strict `4px` maximum across buttons, inputs, tabs, cards, and modals.
- **Texture:** Fixed viewport SVG fractal noise at `0.02` opacity + subtle `36px` cartographic grid on the Auth brand pane.
- **Motion:** Draw-in + continuous signal sweep on the 24h pulse curve, cubic ease-out metric count-up (`tabular-nums`), full `prefers-reduced-motion` support.
