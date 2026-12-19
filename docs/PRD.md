# Product Requirements Document (PRD) — Melvin's Personal Expense Tracker

## 1. Purpose & Target User
- **User:** Single personal user (**Melvin**), based in Ireland (timezone `Europe/Dublin`).
- **Context:** Melvin receives his salary every **Thursday**, uses two accounts (**AIB** and **Revolut**), frequently pays for friends and splits bills, and sends money to India.
- **Core Goal:** Accurately track Melvin's **own personal spending** each month—never counting the full amount of a shared bill as his spending—while keeping AIB/Revolut balances and amounts owed both ways strictly synchronized with every entry.
- **Manual-First Rule:** All account balances, expenses, salaries, transfers, and repayments are entered manually (via tap-friendly forms or the in-app AI chat assistant). **There is no bank link or Open Banking connection.**
- **Platform & Cost Target:** Mobile-first **iOS Progressive Web App (PWA)** installable to the iPhone Home Screen, deployed and operated at **€0/month** on free tiers.

---

## 2. General Requirements
1. **Mobile-first ergonomics:** Logging an expense takes only a few taps, optimized for one-handed iOS use.
2. **Persistence:** All data persists reliably across sessions and devices in a private cloud database locked to Melvin's single account.
3. **Currency:**
   - Defaults to **Euro (`€`)**.
   - **Pounds (`£`)** and **Dollars (`$`)** are selectable in settings as a base display currency symbol switch (no exchange-rate conversion math).
4. **Cent-level precision:** Every monetary value is stored and calculated precisely to the cent (integer minor units); floating-point rounding drift is strictly forbidden.
5. **Month navigation:** View any month, past or current, cleanly updating the expense list, "Against your plan", monthly summary, and charts for the selected month.
6. **Category filtering:** The expense list can be filtered by category (and cleared back to All).
7. **Floating "+ Add expense" button:**
   - Stays in the **bottom-right corner** above the bottom navigation / iOS home indicator safe area.
   - Tapping it jumps to / opens the expense form with the **amount field focused**.
   - **Hides completely while the expense form is on screen** so it never covers anything.
   - Transitions cleanly to **"Edit expense"** during an edit.
8. **In-app AI chat logging:**
   - Expenses can also be logged by telling the assistant in chat (for example: `"€60 petrol from AIB, split with..."`).
   - Chat logging writes into the **exact same live database** and enforces the exact same balance, debt, and validation rules as the manual UI.

---

## 3. Monthly Plan & Categories

### 3.1 "A Typical Month" Plan
- Holds a monthly planned amount per category.
- Planned figures are rough guides only: **every planned amount must be editable at any time** under **Edit plan**.
- The **plan total recalculates immediately** whenever a figure changes.
- **Petrol is strictly separate from Transport, on top of it—not part of it.**

### 3.2 Initial Seed Categories (Exact Defaults)
| Category | Initial Planned / Month | Notes |
|---|---:|---|
| Housing | €500 | Editable under Edit plan |
| Bills and utilities | €50 | Editable under Edit plan |
| Groceries | €100 | Editable under Edit plan |
| Eating out | €70 | Editable under Edit plan |
| Transport | €50 | Separate from Petrol |
| Petrol | €50 | On top of Transport; has Petrol Split workflow |
| Subscriptions | €10 | Editable under Edit plan |
| Shopping | €0 | Does not affect €830 total until edited |
| Entertainment | €0 | Does not affect €830 total until edited |
| Health | €0 | Does not affect €830 total until edited |
| AIB loan | €0 | First-log plan prompt (see Section 9) |
| Car insurance | €0 | First-log plan prompt (see Section 9) |
| Send to India | €0 | Does not affect €830 total until edited |
| Other | €0 | Does not affect €830 total until edited |
| **Initial Plan Total** | **€830** | Exact sum of planned amounts |

- Categories at **€0** stay at €0 planned until the user sets an amount, so they do not change the €830 total.

### 3.3 Adding a Category ("Add category")
- An **"Add category"** option lets the user create a new category by entering **both** its **name** and its **monthly planned amount** at the same time.
- Upon saving:
  - It is added to the monthly plan and its planned amount is included in the plan total.
  - It becomes available everywhere categories are used: expense form, expense-list filter, "Against your plan" view, monthly summary, and charts.
  - Its planned amount stays editable afterwards under **Edit plan**.

### 3.4 "Against Your Plan" View
- **Per category:**
  - Amount spent (Melvin's own share only)
  - Amount remaining (`planned - spent`, negative if over)
  - Percentage of plan (`spent / planned`, handled cleanly when planned = €0)
  - Visual **warning** whenever a category goes over plan
- **Overall:**
  - Total spent (own share across all categories)
  - Total remaining (`plan total - total spent`)
  - **Daily average** spending for the month
  - **Spending pace** for the month (projected end-of-month spend vs. plan total / elapsed-day pace indicator)

---

## 4. Accounts ("Your Accounts")
- Dedicated **"Your accounts"** section with an **AIB column** and a **Revolut column**.
- User manually enters each account's current balance.
  - A balance **may be negative if overdrawn**.
  - Either balance can be **re-entered at any time to correct it** without breaking past entries.
  - Both accounts start **unset/empty** on first launch (no invented figures).
- **Combined total:** Shown **only once both balances are set**.
- **Expense form integration:**
  - Every standard/split expense asks **"Paid from"**: **AIB** or **Revolut**.
  - Displays **each account's current balance** and **the balance after the expense** live as the amount is typed.
  - Logging deducts the **full amount paid** from that account.
  - Editing an expense adjusts the deduction, or moves it between accounts if "Paid from" changes.
  - Deleting an expense refunds it to the account.

---

## 5. Logging Expenses

### 5.1 Core Expense Fields & CRUD
- Fields: **Amount**, **Category**, **Date**, **Account paid from** (AIB or Revolut), **Optional note**.
- Expenses can be **edited** and **deleted**, with all balances and owed amounts recalculated atomically.

### 5.2 Split With Others
- Enter:
  - **Full amount paid** (still comes off the account paid from in full)
  - **Melvin's own share** (only his share counts against his plan and category spending)
  - **Who owes what** (friends' shares go into **Owed to you**)
- Validation: `user_share + sum(friend_shares) === full_amount_paid`.
- **Equal-split helper button:** Divides the bill evenly (distributing any remainder cents deterministically so totals match to the cent).
- **Personal + common items helper** (for bills like groceries):
  - Enter **Personal items** (100% user's) + **Common items** (split equally between the user and the named people).
  - Automatically computes Melvin's share (`personal + equal_common_share`) and each person's share (`equal_common_share`).
- **Reusable Names Dropdown:**
  - Dropdown of names already used (from past splits and amounts owed).
  - Includes a **`+ Add a new name...`** option that switches to a text box, and a **`Use an existing name`** link to switch back.
  - New names join the dropdown once saved.
  - **Row exclusion rule:** A name already chosen in the same split is excluded from the other rows.

### 5.3 Petrol Split Rule *(Confirmed Client Override)*
> **Explicit Client Override Applied:** The original PDF specified deducting petrol splits from the general monthly petrol pool rather than a single chosen expense. Melvin explicitly confirmed overriding that rule so each petrol split **selects and deducts from a specific petrol expense** (solving cross-month attribution such as buying petrol on 30 Nov and logging the split on 2 Dec).

- **Step 1 — Buying Petrol:** When Melvin buys petrol, the entire amount is logged as his personal Petrol expense at that time, and the full amount leaves the account paid from (AIB or Revolut).
- **Step 2 — Logging a Petrol Split Later:**
  - User opens **Log petrol split** and **selects which specific Petrol expense** the split deducts from (auto-defaults to the most recent Petrol expense, selectable across past/current fill-ups).
  - User enters each person's amount individually (using the same reusable Names dropdown + duplicate-row exclusion rule).
  - Each person's amount is added to **Owed to you**.
  - The total of the split amounts is deducted from **that chosen Petrol expense's user share** (and thus from that Petrol expense's month's petrol spending).
  - Validation prevents total splits attached to a Petrol expense from exceeding that Petrol expense's original paid amount.
  - **Critical balance rule:** The later split entry **must not deduct money from AIB or Revolut again** (the account was already charged in full when the petrol was bought).
- **Editing / Deleting:**
  - Editing or deleting a petrol split reverses both effects: amounts owed are adjusted and the linked Petrol expense's user share / month's petrol spending is restored accordingly.
  - Repaid petrol split shares are locked during edits until marked unpaid; deleting a petrol split or its parent petrol expense takes back any settled repayments.
- **Worked Example:** On 30 November Melvin pays €35 for petrol from AIB (logged in full as his €35 petrol expense, AIB -€35). On 2 December he logs a petrol split linked to the 30 Nov €35 fill-up: John €2 and Ayush €4. Result: John owes €2 more and Ayush owes €4 more in **Owed to you**; the 30 Nov petrol expense shows Paid €35 / Your share €29; November petrol spending drops from €35 to €29; December petrol remains €0; AIB is not charged again.

### 5.4 Core Spending vs. Balance Rule
- **Spending figures ALWAYS show the user's share only, while account balances ALWAYS move by the full amount actually paid.**

### 5.5 "Someone Paid for Me"
- Available in **two places**:
  1. Inside the **Expense form**.
  2. As a **per-person button inside Owed to you** (for example, `"Ayush paid for me"`), pre-selecting that person.
- Fields: **Who paid** (same names dropdown), **Amount**, **Category**, **Date**, **Optional note**.
- Behavior:
  - Records **in full** as the user's spending in that category, with **no change to AIB or Revolut balances**.
  - Whatever that person already owed the user is **cleared against it, oldest amounts first (FIFO)** (supporting partial clearance when needed).
  - Any extra beyond what they owed is tracked in **You owe** as money the user owes them.
- **Edit & Delete Integrity *(Confirmed Default Rule)*:**
  - Editing or deleting restores what it covered (exact FIFO allocations restored) and recalculates/removes the extra.
  - If the **You owe** overflow has already been repaid (in part or full), editing the "Someone paid for me" expense is **locked until that repayment is marked unpaid**.
  - Deleting the "Someone paid for me" expense refunds/reverses any repaid overflow back to the account it was paid from, removes the **You owe** entry, and restores the original **Owed to you** debt(s) it covered.
- **Worked Example:** Ayush owes €10 and pays a €15 grocery bill. Groceries increase by €15, Ayush's €10 owed clears, and the extra €5 appears in **You owe**; AIB and Revolut do not change.

---

## 6. Owed to You
- Displays **total owed**, **per-person amounts**, and **each individual item** (with description, date, original/remaining amounts, and days outstanding).
- **Manual entries:** Manually add amounts already pending from before the tracker — **name** (same names dropdown), **amount**, **what for**, **date** — with **no balance change until repaid**.
- **Repayments:**
  - Mark an item as paid **in full or in part**.
  - Marking paid **must ask which account the money was paid into — AIB or Revolut — before the repayment is saved**, and tops up that account's balance by the repaid amount.
  - **Mark-all-paid per person**, likewise asking which account (AIB or Revolut) it was paid into.
  - **Undo a repayment**, reversing the account top-up and restoring unpaid status.
- **Edit / Remove:**
  - Edit or remove manual entries. **Amounts already paid back must be marked unpaid before editing.**
- Includes per-person **`"[Name] paid for me"`** shortcut button.

---

## 7. You Owe
- Mirror of **Owed to you**: amounts the user owes others, including extras from **"Someone paid for me"**.
- Displays total you owe, per-person amounts, and individual items.
- Add amounts manually (name, amount, what for, date — no balance change until paid).
- Mark paid back **in full or in part** from **AIB or Revolut** (must ask which account before saving), deducted from that balance.
- Mark-all-paid per person (asking which account).
- **Undo a repayment**, reversing the deduction.
- Edit/remove manual entries (repaid items locked until marked unpaid).
- **Net position:** Shown prominently whenever money is owing **both ways** with the same person.

---

## 8. Salary & Transfers ("Salary & Moving Money")
- Dedicated **"Salary & moving money"** section.
- **Log Thursday Salary:**
  - **Thursday** as the default date.
  - **In-app prompt** if that Thursday's salary is not logged yet.
  - Salary goes into **AIB**, with an **optional** amount to move straight to **Revolut** at the same time.
- **Standalone Transfers:**
  - Transfers between accounts (typically **AIB to Revolut**, also supports **Revolut to AIB**), only when the user wishes — **never assumed or automatic**.
- **Edit / Delete:**
  - Salary and transfer entries can be edited and deleted, reversing their exact effect on balances.

---

## 9. AIB Loan & Car Insurance
- Both are monthly payments logged as they go out, with **no fixed amount or date set up**.
- Both start at **€0 planned**, so the plan stays at **€830** until planned amounts are set.
- **First-Time Prompt (tracked separately for `AIB loan` and `Car insurance`):**
  - The first time each is logged, the app prompts:
    - **Use that amount as its monthly plan** (explicitly **showing the new plan total**), OR
    - **Keep it at €0**.
  - **Either answer stops the prompt for that category** permanently.
  - Amounts remain editable under **Edit plan** at any time.

---

## 10. Savings (Hidden)
- Savings section at the **bottom**, hidden behind a **"Show savings"** toggle (collapsed by default).
- **Never counted** in account totals, spending, plan, summary, or charts.
- Record money already saved as an **opening amount**, touching **no account**.
- **Deposits and withdrawals** *(Confirmed Clarification)* **must select AIB or Revolut** in the UI/validation (showing live current and projected `After:` balances, just like expenses) so the linked account balance moves accurately too.
- **Savings goal name** and **target amount**, with **progress** tracking.
- Entries are **editable and deletable**, with linked balance effects reversed accurately.

---

## 11. Monthly Summary & Charts (In-App Only)
- **All inside the app** (never delivered via chat).
- All charts and totals count **only the user's share** of split expenses, and **hidden savings are excluded**.
- **Monthly Summary (for the month being viewed):**
  - Own spending **versus plan**
  - Own spending **versus previous month**
  - **Biggest categories**
  - **Categories that changed most**
  - **Salary logged that month**
  - **Totals owed to the user** and **owed by the user**
- **Charts:**
  1. **Pie chart** of expenses by category — **tapping a category filters the expense list**.
  2. **Previous-month comparison chart per category** — with a **`Same days` / `Full month` toggle** while the current month is in progress.
  3. **Six-month trend chart**.

---

## 12. Reminders (Outside the App — iOS Web Push)
- Companion reminders outside the app delivered via **iOS Web Push notifications** (PWA added to Home Screen on iOS 16.4+, `Europe/Dublin` schedule):
  - **Every Thursday morning:** Reminder to log salary, **skipped if it is already logged**. **The AIB to Revolut move is never prompted as a required step.**
  - **Weekly Monday check:** Remind Melvin **only if someone has owed him money for over 14 days**, listing **the person, amount, and how long it has been outstanding**. **Never contact the people who owe him.**
  - **No monthly summary by chat** — the summary is in-app only.

---

## 13. Data Integrity Rules
1. Every edit, delete, settle, and undo must reverse or recalculate balances, owed amounts, and category totals **exactly** (atomic DB transactions, exact integer cents).
2. **Repaid shares are locked during expense edits until marked unpaid** (applies to split shares, petrol split shares, manual debts, and repaid *You owe* overflows from "Someone paid for me").
3. **Deleting an expense with a settled share takes back the repayment.**
4. **Deleting a "paid for me" expense restores the debt it covered** (and reverses any overflow debt/repayment).
5. **No invented or prefilled personal data;** new sections start empty for Melvin's real figures (only the 14 default categories and €830 initial plan figures are seeded).

---

## 14. Out of Scope (Do Not Build)
The following were offered and declined. Do **NOT** build them:
- **Payday checklist**
- **Receipt-photo scanning**
- **Spreadsheet export** (CSV / Excel export)
- **Bank link / Open Banking**
- **Monthly summary by chat or push**
- **Contacting friends who owe Melvin**

---

## 15. Key Rules at a Glance
| Rule | Behaviour |
|---|---|
| Split spending | Only Melvin's share counts as his spending. |
| Split payment | The full amount leaves the account paid from. |
| Friends' shares | Recorded in *Owed to you* until repaid. |
| Someone paid for me | Full amount is Melvin's spending; no account moves. |
| Overpayment by a friend | Clears what they owed first (oldest first); extra goes to *You owe*. |
| Petrol | Separate €50 category, on top of €50 Transport. |
| Petrol split *(Client Override)* | Full amount logged as Melvin's petrol expense first (charging account); later split selects a **specific petrol expense**, adds each person's amount to *Owed to you*, deducts split total from that chosen petrol expense's user share (and its month), and never charges AIB/Revolut again. |
| Repayment received | Marking owed money as paid asks which account it was paid into (AIB or Revolut) and tops that balance up. |
| Monthly plan figures | Rough figures; every planned amount is editable anytime under *Edit plan*. |
| New category | User enters category name + monthly planned amount; joins plan total and every category list/filter/chart. |
| Salary | Thursdays, into AIB; Revolut move is optional and never prompted as required. |
| Savings | Hidden behind "Show savings"; excluded from every total and chart. |
| Initial monthly plan | €830 until €0 categories are given planned amounts. |
