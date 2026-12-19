# AGENTS.md — Standing Rules & Guardrails for Antigravity

Read these project documents before writing code or modifying schemas:
1. `docs/PRD.md` — Complete feature specification and client overrides.
2. `docs/ARCHITECTURE.md` — Stack, integer-cent ledger schema, atomic RPCs, and folder map.
3. `docs/DESIGN.md` — Mobile-first iOS PWA visual tokens, layout rules, and states.
4. `docs/TASKS.md` — Phased build plan; work **strictly on the active phase only**.
5. `docs/MEMORY.md` — Locked decisions, resolved gotchas, and session progress log.

---

## 1. Commands
- **Install:** `npm install`
- **Dev server:** `npm run dev`
- **Typecheck:** `npx tsc --noEmit`
- **Lint:** `npm run lint`
- **Unit & Integrity Tests:** `npm run test`
- **Production Build:** `npm run build`
- **Supabase migrations (when linked):** `npx supabase db push`

Run `npx tsc --noEmit`, `npm run lint`, and `npm run test` before marking any task in `docs/TASKS.md` complete.

---

## 2. Non-Negotiable Financial & Product Guardrails
1. **Exact Integer Cents Only:** Store and calculate all money as `BIGINT` cents. Never use floating-point math for sums, splits, balances, or stored values.
2. **Spending vs. Account Balance Separation:**
   - Category spending, monthly plan progress, summaries, and charts count **only Melvin's own share**.
   - Account balances (AIB / Revolut) always move by the **full amount actually paid or received**.
3. **Derived Balances via Ledger + Atomic RPCs:** Never mutate a cached `balance` field from client code. Every balance-moving action MUST go through a transactional PostgreSQL RPC updating `account_ledger_entries`.
4. **Confirmed Petrol Split Override:**
   - Petrol is a separate €50 category **on top of** €50 Transport.
   - Buying petrol logs the full expense and charges AIB/Revolut in full.
   - Logging a petrol split **selects a specific Petrol expense** (defaulting to most recent), adds friends' shares to *Owed to you*, deducts total split from that chosen Petrol expense's `user_share_cents` (affecting that expense's month), and **NEVER charges AIB or Revolut again**.
5. **"Someone Paid for Me" FIFO & Lock Rules:**
   - Full amount counts as Melvin's spending; zero change to AIB/Revolut.
   - Clears what that person owes Melvin **oldest unpaid amounts first (FIFO)** via `debt_offsets`; any remainder goes to *You owe*.
   - Editing is **locked** if any associated *You owe* overflow has been repaid (until marked unpaid). Deleting restores all cleared *Owed to you* debts and refunds any repaid overflow.
6. **Repaid Share Lock & Delete Reversal:**
   - Any split expense, petrol split, manual debt, or *paid for me* entry with a settled repayment is **locked during edit** until marked unpaid.
   - Deleting an expense with a settled share **reverses/takes back the repayment** on the affected account.
7. **Hidden Savings Isolation:**
   - Hidden behind `"Show savings"` toggle at the bottom.
   - **NEVER** include savings in account totals, spending, monthly plan, summary, or charts.
8. **Zero Invented Personal Data:**
   - Never seed fake expenses, fake friends, fake account balances, or sample salaries.
   - Only seed the 14 default categories with their exact planned amounts (€830 total).
   - Hide the combined account total until **both** AIB and Revolut balances are initialized by Melvin.
9. **Strictly Out of Scope — Do NOT Build:**
   - Payday checklist
   - Receipt-photo scanning
   - Spreadsheet export (CSV/Excel)
   - Bank connections / Open Banking
   - Monthly summary via chat or push notifications
   - Contacting friends who owe Melvin
10. **Ask Before Assuming:** Whenever any ambiguity arises during implementation—especially around splits, repayments, or balance movements—ask Melvin rather than guessing.

---

## 3. Coding & Autonomy Rules
- **TypeScript Strictness:** `strict: true`. No `any`, no `@ts-ignore`, no silent `catch {}` blocks.
- **Scoped Diffs:** Only modify files required for the active phase in `docs/TASKS.md`. Do not refactor unrelated modules.
- **Package Discipline:** Ask before installing any package not already specified in `docs/ARCHITECTURE.md`.
- **Test Integrity:** Never delete, skip, or weaken tests to make checks pass. Every financial RPC must have automated tests covering create, edit, delete, settle, and undo.
- **iOS PWA Discipline:** Respect `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`. Never let the floating `"+ Add expense"` button remain visible while the expense form is open.
- **Session Handoff:** At the end of each completed phase, update `docs/TASKS.md` checkboxes and append a concise entry to `docs/MEMORY.md` noting what was built, verified, and any caveats.
