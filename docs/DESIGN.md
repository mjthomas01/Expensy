# Design System (`DESIGN.md`) — Melvin's Personal Expense Tracker

## 1. Visual Direction
- **Style:** Clean, modern fintech (Revolut-inspired clarity)—crisp typography, high-contrast numbers, calm neutral surfaces, generous thumb-friendly touch targets, and zero visual clutter.
- **Target Device:** iOS iPhone portrait (`375px–430px` primary viewport), scaling cleanly to tablet/desktop centered mobile container (`max-w-[480px]` or responsive desktop layout).
- **Theme:** **Light + Dark mode** (defaults to iOS system preference with a manual Light / Dark / System toggle in Settings).

---

## 2. Color Tokens

### Light Mode
| Token | Hex | Usage |
|---|---|---|
| `--bg-canvas` | `#F6F7F9` | Page background |
| `--bg-surface` | `#FFFFFF` | Cards, bottom sheets, inputs |
| `--bg-surface-subtle` | `#EEF1F5` | Secondary pills, inactive tabs, chips |
| `--border-subtle` | `#E2E8F0` | Hairline card/input borders |
| `--text-primary` | `#0F172A` | Headings, monetary values, primary labels |
| `--text-secondary` | `#475569` | Subtitles, metadata, helper labels |
| `--text-muted` | `#94A3B8` | Placeholders, timestamps |
| `--accent-primary` | `#1D4ED8` | Primary CTAs, active tabs, FAB |
| `--accent-primary-hover` | `#1E40AF` | Pressed/active primary states |
| `--aib-brand` | `#7C3AED` | AIB account badge/accent |
| `--revolut-brand` | `#0F172A` | Revolut account badge/accent |
| `--semantic-positive` | `#15803D` | Under budget, owed to you, inflows, salary |
| `--semantic-positive-bg` | `#DCFCE7` | Positive status pill background |
| `--semantic-warning` | `#B45309` | Near budget (>=85%) or >14-day overdue notice |
| `--semantic-warning-bg` | `#FEF3C7` | Warning banner/pill background |
| `--semantic-danger` | `#DC2626` | Over plan, negative/overdrawn balance, you owe, destructive actions |
| `--semantic-danger-bg` | `#FEE2E2` | Danger alert background |

### Dark Mode
| Token | Hex | Usage |
|---|---|---|
| `--bg-canvas` | `#090D16` | Page background |
| `--bg-surface` | `#131A29` | Cards, bottom sheets, inputs |
| `--bg-surface-subtle` | `#1E293B` | Secondary pills, inactive tabs, chips |
| `--border-subtle` | `#283548` | Hairline borders |
| `--text-primary` | `#F8FAFC` | Headings, monetary values |
| `--text-secondary` | `#94A3B8` | Subtitles, metadata |
| `--text-muted` | `#64748B` | Placeholders |
| `--accent-primary` | `#3B82F6` | Primary CTAs, active tabs, FAB |
| `--accent-primary-hover` | `#2563EB` | Pressed/active primary states |
| `--aib-brand` | `#A78BFA` | AIB account badge/accent |
| `--revolut-brand` | `#E2E8F0` | Revolut account badge/accent |
| `--semantic-positive` | `#4ADE80` | Under budget, owed to you, inflows |
| `--semantic-positive-bg` | `#052E16` | Positive status pill background |
| `--semantic-warning` | `#FBBF24` | Near budget / overdue notice |
| `--semantic-warning-bg` | `#451A03` | Warning banner background |
| `--semantic-danger` | `#F87171` | Over plan, overdrawn balance, you owe |
| `--semantic-danger-bg` | `#450A0A` | Danger alert background |

---

## 3. Typography & Numeric Formatting
- **Font Family:** System iOS stack (`-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", sans-serif`) for instant native feel and zero font flash.
- **Tabular Figures (`font-variant-numeric: tabular-nums`):** Mandatory on **every** monetary figure, balance, percentage, and chart axis so digits align cleanly and never jitter while typing.
- **Type Scale:**
  - Hero balance / Expense amount input: `32px / 700` (`leading-tight`)
  - Page title / Section heading: `20px / 700`
  - Card title / Category name: `16px / 600`
  - Body text / Form labels: `15px / 400–500` *(minimum `16px` on `<input>` elements to prevent iOS Safari auto-zoom on focus)*
  - Caption / Badges / Timestamps: `13px / 500`

---

## 4. Spacing, Safe Areas & Navigation
- **Base grid:** 4px (`8px`, `12px`, `16px`, `24px` standard spacing).
- **Minimum Touch Target:** `44px × 44px` on all interactive controls (Apple HIG standard).
- **Card Radius:** `16px` (`rounded-2xl`); inputs and buttons `12px` (`rounded-xl`); pills `9999px`.
- **iOS Safe Areas:**
  - Sticky top header pads `env(safe-area-inset-top)`.
  - Bottom tab bar pads `env(safe-area-inset-bottom)`.
- **Bottom Navigation (4 Primary Tabs):**
  1. **Home** — Month selector, Your accounts (AIB | Revolut), Thursday salary prompt (when due), Against your plan, Expense list (with category filter), Salary & moving money, Hidden Savings toggle at bottom.
  2. **Owed** — Segmented toggle (`Owed to you` | `You owe`), total counters, Net Position banner when two-way debt exists, per-person cards (`"[Name] paid for me"`, `"Mark all paid"`), individual items.
  3. **Summary** — Monthly summary cards, Category Pie Chart (tap to filter expenses), Previous-month comparison chart (`Same days` / `Full month` toggle), 6-month trend chart.
  4. **Chat** — In-app AI assistant chat interface for natural-language expense logging + live confirmation cards.
  - *(Settings / Edit Plan accessible via gear icon in top-right header AND direct `"Edit plan"` link inside the plan section.)*

---

## 5. Key Component Specifications & States

### 5.1 Floating `"+ Add expense"` Button (FAB)
- Anchored bottom-right (`right: 16px`, `bottom: calc(76px + env(safe-area-inset-bottom))`).
- Pill shape with `+ Add expense` text and crisp shadow.
- Tapping opens/jumps to the Expense Form and immediately focuses the **Amount** numeric input (`inputMode="decimal"`).
- **Visibility rule:** Completely unmounted/hidden whenever the Expense Form (or Petrol Split / Paid-for-me sheet) is on screen.
- When editing an existing entry, the form header and action read **`Edit expense`** / **`Save changes`**.

### 5.2 Account Balance Selector in Expense Form
- Two large side-by-side selectable tiles: **AIB** and **Revolut**.
- Each tile displays:
  - Current balance (or `"Not set"` if uninitialized)
  - Live preview line: `After: €[projected]` (turns `--semantic-danger` if projected balance goes negative/overdrawn).

### 5.3 Names Dropdown (`PersonDropdown`)
- Single clean select/combobox listing existing names (excluding names already selected in sibling split rows).
- Final option: **`+ Add a new name...`** -> swaps inline to a text box with a **`Use an existing name`** link right below/beside it.

### 5.4 Interactive & Edge States
- **Empty states:** Clear, calm prompts (e.g., `"Tap to set your AIB balance"`, `"No expenses logged in this month yet"`) — never placeholder fake transactions.
- **Loading states:** Subtle skeleton cards matching final heights; primary submit buttons show spinner + disabled state to prevent double-submission.
- **Error & Lock states:**
  - Repaid-share edit lock shows an inline amber warning card: *"One or more shares have already been repaid. Mark them unpaid before editing this expense."* with a shortcut link to that person's debt card.
  - Validation errors appear directly beneath the relevant input (e.g., `"Shares total €42.00 — must equal €40.00"`).
- **Over-plan warning:** Category progress bar turns `--semantic-danger` with explicit `"Over by €X.XX"` badge when spent > planned.
- **Hidden Savings toggle:** Subtle collapsed button at the very bottom of Home (`"Show savings"` / `"Hide savings"`).

### 5.5 Charts Responsiveness
- Distinct, colorblind-friendly category palette, `100%` responsive container width, clear currency tooltips on tap, and concise legends wrapping cleanly on `375px` screens.
