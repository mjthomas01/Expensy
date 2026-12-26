# Design System (`DESIGN.md`) — Expensy

## 1. Visual Direction
- **Style:** Neo-fintech clarity with an electric lime primary action accent on calm neutral surfaces, crisp geometric display typography, subtle `1px` hairlines, and generous thumb-friendly touch targets.
- **Target Device:** iOS iPhone portrait (`375px–430px` primary viewport), scaling cleanly inside a centered `max-w-[480px]` container on tablet/desktop.
- **Theme:** **Dark Mode** (flagship look) + **Light Mode** (defaults to iOS system preference with a manual Light / Dark / System toggle in Settings).
- **Hero Accounts Card:** Styled in Deep Charcoal (`#201F1F`) with Pure White (`#FFFFFF`) text and Electric Lime (`#CEF62E`) accents in **both** Dark and Light modes.

---

## 2. Color Tokens

### Brand Accents
| Token | Hex | Usage |
|---|---|---|
| Electric Lime (`--accent-primary`) | `#CEF62E` | Primary CTAs (`+ Add expense`, primary Save buttons, active highlights). **Always pair with `#201F1F` ink — never white text on lime, never lime text on white.** |
| Electric Lime Hover (`--accent-primary-hover`) | `#BCE61E` | Pressed/active primary button state |
| Primary Ink (`--accent-ink`) | `#201F1F` | Text and icons rendered on `#CEF62E` backgrounds |
| Deep Charcoal | `#201F1F` | Dark cards, Hero Accounts card (both modes), primary ink in Light mode |
| Pure White | `#FFFFFF` | Dark-mode primary text, Light-mode card surfaces |

### Dark Mode (Flagship)
| Token | Value | Usage |
|---|---|---|
| `--bg-canvas` | `#0D0D0D` | Page canvas |
| `--bg-surface` | `#201F1F` | Elevated cards, bottom sheets, modals |
| `--bg-surface-subtle` | `#2A2929` | Nested inputs, pills, chips, secondary buttons |
| `--border-subtle` | `rgba(255, 255, 255, 0.08)` | Subtle `1px` hairline borders and dividers |
| `--text-primary` | `#FFFFFF` | Headings, monetary values, primary labels |
| `--text-secondary` | `#A1A1AA` | Subtitles, metadata, helper labels |
| `--text-muted` | `#71717A` | Placeholders, timestamps |
| `--accent-text` | `#CEF62E` | Inline highlight text/links on dark surfaces |
| `--accent-secondary` | `#61A4F4` | Sky Blue — Revolut badge, transfers, chat highlights, comparison chart |
| `--semantic-positive` | `#30E48D` | Vibrant Mint — *Owed to you*, under-plan progress, salary, repayments |
| `--semantic-warning` | `#FBBF24` | Near budget (`>=85%`), repaid locks, >14-day overdue notices |
| `--semantic-danger` | `#FF5C5C` | Restrained — *You owe*, over-plan warnings, overdrawn balances, delete actions |

### Light Mode
| Token | Value | Usage |
|---|---|---|
| `--bg-canvas` | `#F4F5F0` | Soft off-white canvas |
| `--bg-surface` | `#FFFFFF` | Elevated cards, bottom sheets, modals |
| `--bg-surface-subtle` | `#ECEEE8` | Nested inputs, pills, chips, secondary buttons |
| `--border-subtle` | `rgba(32, 31, 31, 0.08)` | Subtle `1px` hairline borders and dividers |
| `--text-primary` | `#201F1F` | Headings, monetary values, primary labels |
| `--text-secondary` | `#5C5B5B` | Subtitles, metadata, helper labels |
| `--text-muted` | `#767575` | Placeholders, timestamps |
| `--accent-text` | `#201F1F` | Safe high-contrast text/links on white (never lime on white) |
| `--accent-secondary` | `#2563EB` | WCAG AA Sky Blue for small text/accents on white |
| `--semantic-positive` | `#0E9F6E` | WCAG AA Mint for small text/accents on white |
| `--semantic-warning` | `#B45309` | Near budget (`>=85%`), repaid locks, >14-day overdue notices |
| `--semantic-danger` | `#DC2626` | Restrained — *You owe*, over-plan warnings, overdrawn balances, delete actions |

---

## 3. Typography & Numeric Formatting (`next/font/google`)
- **Display Font (`--font-display`):** **Plus Jakarta Sans** (`600`, `700`, `800`, tracking `-0.03em`) — screen titles, section headings, card titles, and hero money balances.
- **Body Font (`--font-sans`):** **Inter** (`400`, `500`, `600`) — body copy, labels, form inputs, and lists.
- **Tabular Figures (`font-variant-numeric: tabular-nums`):** Mandatory on **every** monetary figure, balance, percentage, and chart axis.
- **iOS Zoom Prevention:** All `<input>`, `<select>`, and `<textarea>` elements render at `>= 16px` font size.

---

## 4. Category Icons
- Reusable `src/components/ui/CategoryIcon.tsx` maps all 14 seeded category slugs (`housing`, `bills_and_utilities`, `groceries`, `eating_out`, `transport`, `petrol`, `subscriptions`, `shopping`, `entertainment`, `health`, `aib_loan`, `car_insurance`, `send_to_india`, `other`) to crisp `16px–18px` Lucide icons inside subtle tinted badges, with a `Tag` fallback for custom categories.
- Displayed consistently in:
  - *Against your plan* category rows
  - Expense list rows & category filter pills
  - *Edit monthly plan* sheet rows
  - Summary *Biggest categories* / *Changed most* cards and Pie Chart legend

---

## 5. Spacing, Safe Areas, Navigation & Motion
- **Base grid:** 4px (`8px`, `12px`, `16px`, `24px`).
- **Minimum Touch Target:** `44px × 44px` on interactive controls.
- **Radii:** Cards `16px` (`rounded-2xl`), sheets `24px` (`rounded-t-3xl`), inputs/buttons `12px` (`rounded-xl`), pills `9999px`.
- **iOS Safe Areas:** Sticky headers pad `env(safe-area-inset-top)`; bottom navigation, chat composer, FAB, and sheet footers pad `env(safe-area-inset-bottom)`.
- **Bottom Navigation (4 Tabs: Home, Owed, Summary, Chat):**
  - Frosted-glass (`backdrop-blur-xl`), explicit `prefetch={true}`, and instant **optimistic active state** on tap.
  - Dark mode: `#CEF62E` active indicator & label/icon accent.
  - Light mode: `#201F1F` active pill with `#CEF62E` icon/accent.
  - Route-level `loading.tsx` skeletons on `/`, `/owed`, `/summary`, `/chat`, and `/settings` prevent UI freezes during Supabase reads.
- **Motion & Feedback:**
  - Subtle `active:scale-[0.98]` press feedback (`active:scale-[0.97]` on floating CTA).
  - Bottom sheets open with a drag-handle pill, backdrop fade, and smooth slide-up animation.

---

## 6. Key Component Rules
- **Floating `"+ Add expense"` Button (FAB):** `#CEF62E` background with `#201F1F` bold text/icon, subtle shadow, anchored bottom-right above safe area, completely hidden whenever any modal/sheet is open.
- **Home Greeting & Month Pill (`/`):** Top bar shows a `44px × 44px` `rounded-2xl` monogram avatar (`#201F1F` / `#2A2929` with `#CEF62E` initial), two-line greeting (`Hello,` + bold display name), and Settings button. `< Month Year >` sits in a compact pill bar directly below the Hero Accounts card and above *Against your plan* (while staying at the top on `/summary`).
- **Expenses Cards (`ExpenseList.tsx`):** Stacked `rounded-[20px]` tappable cards with soft pastel category tints in Light mode (`#E2F9EC`, `#E4F0FE`, `#F4FBD6`, `#EAF7DC`, `#F0F1EC`) and subtle dark washes (`rgba(..., 0.10–0.12)`) in Dark mode. Whole card taps to open `ExpenseFormSheet` (which holds Edit + inline-confirmed Delete). Attached Petrol splits appear as compact tappable sub-rows beneath their parent Petrol card.
- **Against Your Plan (Home):** Lists only categories with **at least one expense entry logged** in the viewed month (keeping overall monthly plan totals, remaining, daily average, pace, and *Edit plan* calculated against the full plan). Shows a compact `"No category spending logged yet this month"` empty state when empty.
- **Chat Bubbles (`/chat`):** User bubbles in `#CEF62E` with `#201F1F` text; assistant bubbles in `#201F1F` (Dark) / `#FFFFFF` (Light) with Sky Blue (`#61A4F4` / `#2563EB`) accents.
- **Charts (`/summary`):** Recharts series, gridlines, and tooltips matched to Dark/Light tokens.
