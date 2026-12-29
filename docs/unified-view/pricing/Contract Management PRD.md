# PRD: Contract Management (Phase 1)

**Owner:** Yash · **Area:** Pricing · **Status:** Draft for review, updated 2026-12-24 with the PM's answers · **Feature flag:** `pricing-contracts` (depends on `pricing-module`)
**Mock:** https://fp-mockups.vercel.app/pricing-unified-view (Pricing › Contracts)

---

## 1. Problem

Customers agree to buy a set number of gallons at an agreed price between two dates, and today those contracts live in spreadsheets, notes or another system. Dispatchers can't see how many gallons are left, orders keep using a contract price after the gallons are gone, and nobody can prove which delivery used which contract.

**Raised by**

| Customer | What they need | Call |
|---|---|---|
| Mountain View | Fuel contracts with a price per product off one quoted price; propane at one set price | [Pricing Discovery, Dec 16, 2026](https://app.avoma.com/meetings/f1c6a324-4195-40f3-90f9-7d3c538e38a6) |
| Dennis K. Burke | One rate or a rate per product; the first contract runs out, then the next takes over, splitting a delivery between them | [Check In, Nov 12, 2026](https://app.avoma.com/meetings/1940c686-9114-42f4-ab34-571ec9f3fea8) |
| Horizon Resources | Monthly gallons over several months, tracked as they are delivered | [Pricing Weekly, Aug 19, 2026](https://app.avoma.com/meetings/91697205-3f83-4fc5-99aa-7214946575ae) |
| Agriland FS | Contracted, delivered and remaining gallons with alerts; gallons go down as deliveries close; a renewal is a new contract | [Contract Pricing, Jul 22, 2026](https://app.avoma.com/meetings/5f438aae-4e5e-46cd-af7a-b64d239df694) · [Pricing Module, May 21, 2026](https://app.avoma.com/meetings/513b515d-13cf-413a-8636-31f33ab21f65) |
| Coastal Energy | Preset gallons and price for a period, with a stop when they run out | [Intro, May 14, 2026](https://app.avoma.com/meetings/c6f3c811-06a8-4352-9bd3-79a453ced7e2) |
| Sapp Bros | Home heat prepayments and annual contracts | [Follow Up, Mar 3, 2026](https://app.avoma.com/meetings/da5646b1-8bce-4e0a-bfe5-f57ce8c83934) |

**Existing tickets:** ClickUp `z97h2mpm7r` (contracted volume tracking, split across two prices) and `z97h2mq8bu` (remaining volume on order creation, preset to mobile).

## 2. Goal

Give the pricing team one place to create, track and change customer fuel contracts, so every covered order is priced from the right contract and every gallon and every change can be audited.

## 3. Scope

**In scope (Phase 1)**
- Create, renew, add volume to, change, terminate and delete contracts
- Firm and index-linked prices, shared or per product
- One contract used at a time, with a delivery split across two when one runs out
- Overage, monthly limit, rollover and low-allocation alerts
- An allocation ledger per contract, for audit and reconciliation against invoices
- Blocked orders, Delivery balances, Selection rules and Settings pages
- Contract price first in Pricing configuration and on orders
- Payment schedule and reference payments (records only)
- History and Activity feed logging

**Out of scope (Phase 1)**
- Supplier (buy-side) contracts and minimum take
- Wholesale tank and rack sales drawing on a contract
- Stopping the pump at the remaining gallons (PandaBox preset)
- Collecting payments or posting them to the ERP
- Creating or e-signing contract documents
- One contract shared by several customer accounts
- Bulk import of contracts, and syncing contracts from an ERP

## 4. Placement in the existing flow

**Current Pricing menu:** Dashboard · Order well · Pricing configuration · Pricing setup · Change log · Today's pricing · Hub-based pricing · Order pricing insights · Price notices

**New:** Dashboard · Order well · Pricing configuration · Pricing setup · **Contracts** · Change log · Today's pricing · Hub-based pricing · Order pricing insights · Price notices

**Contracts submenu:** Contracts · Blocked orders · Delivery balances · Selection rules · Settings

**Why here:** it groups with the pages where prices are set, before the ones that report on them. It follows Pricing setup because a contract uses what setup defines (fees, taxes, adders, freight). The submenu runs from daily work to one-time setup.

**Supporting placements**

| Where | What shows | In the mock |
|---|---|---|
| Pricing configuration, Applied pricing | **Contract** tag with the contract's code | Yes |
| Ship-to pricing sheet, first party and 3PL | Contract price as the base; rate type and market locked; View contract | Yes |
| Order, Billing details | **Contract** or **Configuration** under each product | Yes |
| Order creation (order form) | Matching contract, available gallons, and overage or blocked result | No, needs design |
| Customer and ship-to records | Contracts card with the count of active contracts | No, needs design |
| Activity feed | Contract changes and their impact | No, uses the existing feed |

## 5. UX

### 5.1 Contracts list

**Above the table**
- Three figures, each filters the list: **Active contracts**, **Near exhaustion** (active and past its Alert at %, or exhausted), **Pending updates**.
- An alert banner for exhausted contracts, blocked orders, low allocation and waiting updates, with Snooze and Dismiss.

**Views:** table (default) and board. Board lanes are the six statuses. Cards can't be dragged, because status is worked out, not set.

| Column | Shows |
|---|---|
| Contract | Code, with New, Renewal or Additional volume below |
| Customer | Name, with what it applies to below |
| Fuel products | The name if one; a count that opens the list if several |
| Contract price ($/gal) | Price, or "By product" |
| Consumption (gal) | Delivered of contracted, with % used |
| Available (gal) | Contracted − delivered − reserved |
| Valid through | End date |
| Status | See 5.5 |
| Allocation alert | One alert, the first that applies from the list below |
| Blocked orders | Count that opens the contract's Orders tab, filtered to Blocked |
| Overage, Applies to, Owner | Hidden by default |

**Alert order:** Allocation exhausted → N orders blocked → Update pending → Allocation running low → N gal overage.
**Filters:** customer, fuel product, status, allocation alert, overage, kind, applies to. **Group by:** customer, status, fuel product, allocation alert, valid through.
**Empty state:** the shared list's empty state with Create contract.

### 5.2 Contract form

Create, Renew and Additional volume share one form. A contract is saved only when the create button is pressed.

| Group | Field | Rules |
|---|---|---|
| **Customer and products** | Customer* | Locked on Renew and Additional volume |
| | Applies to | All ship-tos · Specific ship-tos · Specific assets |
| | Ship-tos* / Assets* | Multi-select. A ship-to shows its address; an asset shows its ship-to, equipment and capacity |
| | Products* | Multi-select |
| | Market, County | Optional; default All |
| | Commitment date, contact, Record customer commitment | Optional; a record of the customer's agreement |
| **Price** | Price basis | Firm · locked for the term, or Index-linked |
| | Benchmark* | Index-linked only: OPIS Low · Medium · Average · High · Branded |
| | Price comparison | Index-linked only: No comparison · Higher of · Lower of contract and benchmark |
| | Product-specific rates and allocations | Available with two or more products |
| | Index adjustment | Index-linked only, $/gal; can be negative |
| | Contract price* | Firm, or index-linked with a comparison |
| | Contracted gallons* | More than 0 |
| | Opening delivered | Gallons delivered before the contract came into FleetPanda; not more than contracted |
| **Pricing artifacts** | Margin | Typed ($/gal or %), or a margin template |
| | Fees, Tax, Adders | Several from Pricing setup, or one custom $/gal value |
| | Freight | One freight program, or a custom $/gal value |
| **Dates and payment** | Valid from*, Valid through* | End can't be before start |
| | Payment type | Prepaid · Deferred · Budget billing |
| | Down-payment, Installments, First payment due* | Budget billing only |
| **Gallon limits** | Monthly limit | 0 means no limit |
| | Roll unused monthly gallons forward | Only with a monthly limit |
| | Overage | Block the order (default) · Allow at overage price · Allow at standard price |
| | Overage price* | Only with Allow at overage price |
| **Alerts and notes** | Alert at, Contract owner, Notes | Alert defaults to 80% used |

\* Required. Pressing the create button early lists what is missing and jumps to it.

**Contract priority** shows above Alerts and notes when the customer has other live contracts for any of the same products. It is a read-only ranked table showing where this contract will land.

**What each way of creating fills in**

| | Create | Renew | Additional volume |
|---|---|---|---|
| Customer | Empty | From the contract, locked | From the contract, locked |
| Applies to and products | Empty | From the contract, editable | From the contract, locked |
| Price and artifacts | Empty | From the contract | From the contract |
| Gallons | Empty | Same as the contract | Empty |
| Dates | Empty | Starts after the contract ends, same length | Ends with the contract |
| Opening delivered | 0 | 0 | 0 |

### 5.3 Price and allocation cases

| Case | Fields shown | How gallons are tracked |
|---|---|---|
| 1 product, firm | Contract price, gallons, opening delivered | One total |
| 1 product, index-linked, no comparison | Benchmark, index adjustment, gallons, opening delivered | One total |
| 1 product, index-linked with a comparison | The above plus contract price | One total |
| Several products, shared | Same as one product; one price for all | One total that any product draws on |
| Several products, product-specific | A table: Product · Index adjustment (index) · Contract price (firm, or with a comparison) · Gallons · Opening delivered · Margin | Each product has its own total |

**Table rules:** one row per picked product, no duplicates and no empty rows. Adding a product adds its row; removing it removes the row. Going down to one product turns the table off. Contracted gallons are the sum of the rows. Fees, tax, adders and freight stay shared.

### 5.4 Applies-to cases

| Applies to | Covers | When the customer changes later |
|---|---|---|
| All ship-tos | Every ship-to of the customer | New ship-tos are covered automatically |
| All ship-tos + market or county | Only ship-tos in that market and county | New matching ship-tos are covered; one that moves out is not |
| Specific ship-tos | The picked ones | New ship-tos are not added |
| Specific ship-tos + market or county | Picked ones that are also in that place | Same |
| Specific assets | Deliveries to the picked assets only | New assets are not added |

If a ship-to, asset or product is deactivated, the contract keeps it for past deliveries and stops matching new orders for it.

### 5.5 Status and actions

| Status | When |
|---|---|
| Upcoming | Before Valid from |
| Next in line | Started, but an earlier contract for the same customer, products and places still has gallons |
| Active | Started, has available gallons, and is first in line |
| Exhausted | Available gallons are 0 |
| Expired | After Valid through |
| Terminated | A termination has been applied |

Checked in this order: Terminated, Expired, Upcoming, Exhausted, Next in line, Active.

| Action | Upcoming | Next in line | Active | Exhausted | Expired | Terminated |
|---|---|---|---|---|---|---|
| Propose update (incl. terminate) | Yes | Yes | Yes | No | No | No |
| Renew contract | Yes | Yes | Yes | Yes | Yes | Yes |
| Additional volume contract | **Top button** | **Top button** | **Top button** | **Top button** | No | No |
| Create order | ⋯ | ⋯ | **Top button** | ⋯ | No | No |
| Release order (a blocked order) | Yes | Yes | Yes | Yes | No | No |
| Simulate order | Yes | Yes | Yes | Yes | No | No |
| Record payment, Add document | Yes | Yes | Yes | Yes | Yes | Yes |
| Delete | Only with no orders | No | No | No | No | No |

An action that isn't available stays in the menu and says why when pressed. Delete offers Undo.

**The principle:** once a contract has priced real orders it can't be rewritten or erased, only changed or stopped from a date onward.

### 5.6 Contract record

**Header:** code, customer, products, version, status, and the waiting update's step. Create order and Additional volume contract (both outline buttons) and ⋯ sit at the top right. There is no footer.
**Figures:** Contracted · Delivered · Remaining (contracted − delivered) · Available (remaining − reserved).

| Tab | What it holds |
|---|---|
| **Allocation** | Own driver, Common carrier, Opening delivered and Overage delivered; then the ledger (5.7). Simulate order beside the settings gear |
| Orders | Every order with its allocation status: Delivered, Reserved or Blocked. An order on credit hold also shows a Credit hold tag. Only a blocked order has a blocked reason, with Release order beside it; the rest show "—" |
| Products | Price, allocated, delivered, reserved and available per product |
| Ship-tos, Assets | What the contract covers |
| Updates | Every proposed change: reason, step, who did each step, prior price, prior end date, version |
| Payments and billing | Agreement estimate, Recorded payments, Outstanding, Due now; then the schedule. Record payment beside the settings gear |
| Invoices | Billed against contract, with a reconciliation result |
| Documents | Signed contract, Amendment, Renewal, Other |

**Cards:** Contract details · Pricing and allocation terms · In line (when there are others) · Notes (read-only until the pencil is pressed) · History.

### 5.7 Allocation ledger (audit and reconciliation)

One row for every time a contract gives up gallons.

**Columns:** Date · Order · Ship-to · Product · Fulfillment · Driver / carrier · BOL number · Entry · Gallons · Price ($/gal) · Amount · Balance (gal) · Split · Invoice · Reconciliation.

| Entry | Meaning |
|---|---|
| Delivered | Gallons delivered on this contract. Opening delivered shows as an "Opening balance" row |
| Reserved | Gallons held for an open order |
| Overage | Gallons beyond the contract, at the overage price or the standard price. Never counted as Delivered |

- **It must always balance:** Contracted = Delivered + Reserved + Available. Overage sits outside this.
- **Split** names the contract the rest of a delivery went to or came from.
- **Reconciliation:** Matched · Gallons differ · Amount differs · Not invoiced.

### 5.8 Changing a contract

1. **Propose update.** Pick Amendment or Terminate, an effective date from today, and a reason. Current terms stay in force.
2. **Record review.** By the reviewer role.
3. **Record acknowledgement.** The customer contact who agreed.
4. **Apply update.** On or after the effective date. The version goes up by one.

Settings can turn off the required reason, step 2 and step 3. A change to Settings affects new proposals only.

**Validation**
- Only one update can wait at a time. It can be withdrawn before it is applied.
- An amendment must change at least one term.
- Gallons can't go below what is already delivered.
- What the contract applies to is locked once it has orders, deliveries or a waiting update.

### 5.9 Other pages

**Blocked orders.** Order, customer, ship-to, product, quantity, delivery date, contract, reason and resolution. Every order can be released from its ⋯ menu.

| Blocked reason | When | Resolution offered |
|---|---|---|
| Allocation exhausted | No gallons left and the contract blocks overage | Add volume |
| Monthly limit reached | The month's gallons are used and the contract blocks overage | Release order |
| Index price missing | The last posted index price is older than Settings allows | Release order |
| No standard price | The contract allows overage at the standard price, but Pricing configuration has none | Release order, once a price is configured |

**Release order.** Lets one blocked order through. It shows the gallons and price for each part of the order, and needs a note. Only the Billing and accounting role can do it. The release, the note and who did it go to History.

**Delivery balances.** One row per contract, location and product, with remaining, reserved and available gallons and delivery readiness. Can be printed. Ended contracts are left out. A shared contract shows the same balance on each of its rows, marked "Shared contract allocation", so the column must not be totalled.

**Selection rules.** Decide which contract an order uses when several fit.
- **If:** customer, ship-to, product, market or county *is / is not*; gallons *at least / at most*. Match all or any.
- **Then:** rank by Ending soonest, Oldest first, Smallest balance, Largest balance or Lowest price.
- **Prefer some contracts first** (optional): an ordered table. Only contracts that fit the conditions can be added; changing the conditions removes those that no longer fit, with a message.
- Rules run in priority order and the first match wins. The list shows how many open orders each rule matches.

**Settings.** Contract priority (used when no rule matches; default Ending soonest), Index price (how many days the last posted price can be used; default 7, per company) and the update process.

**Simulate order.** Product, gallons, fulfillment and delivery date. Shows what would be left and any amount over. Saves nothing.

### 5.10 How it appears downstream

| Surface | Shows |
|---|---|
| Order details | Contract tag, and a "Contract price · FC-YYYY-NNNN" line |
| Split delivery | One line per contract, each with its own gallons and price |
| Overage | Its own line: "Overage · FC-YYYY-NNNN" with gallons and the overage or standard price |
| Blocked order | Reason and a link to the contract |
| Delivery ticket, invoice | The same lines, following the customer's setting for showing prices |
| ERP sync | Contract code, version, gallons and price per line |

### 5.11 Design system rule

The UI must follow the FP design system (FP-DS-2026) and reuse its layouts and components: shared list, record sheet, cards, dialogs, chips and form fields. **If something needed is missing, don't invent it. Stop, bring Yash options, and build only what is agreed.**

**To raise or agree first**
1. Two buttons at the top of a contract instead of one in the footer (UX-76). The PM asked for it; Pavan to approve.
2. Checkbox dropdowns for several values in one field. The design system uses chips. Proposal: `proposals/multi-select-tabs.md`.
3. A count instead of cut-off names. Proposal: `proposals/counts-not-cut-off-lists.md`.
4. The contract block on the order form, and the Contracts card on customer and ship-to records. Not designed yet.

## 6. Logic

**Matching**
1. A contract matches an order line when the customer, product and place match (5.4) and the **delivery date** falls within its valid dates.
2. Dates use the tenant's time zone. Valid from starts at 00:00 and Valid through runs to the end of that day.
3. Matching is per delivery. On an order with several deliveries, each uses its own scheduled date, then its actual date once delivered.
4. A matching contract always comes before Pricing configuration, for **first party and 3PL** alike. Both draw on the same gallons. If none matches, configuration prices the line.

**Which contract**

5. The first matching selection rule ranks the contracts; otherwise Contract priority does. Ties go to the contract created first.
6. One contract is used at a time. When it runs out mid-delivery, the rest goes to the next contract that matches.
7. Changing a rule, priority or preference re-ranks **open orders only**. Delivered gallons never move to another contract.

**Price**

8. **Firm:** the contract price.
9. **Index-linked:** the benchmark for the delivery day + the index adjustment. With a comparison, the higher or lower of that and the contract price.
    If the day's price isn't posted, the last posted one is used for up to the number of days in Settings. After that, open orders are blocked with *Index price missing* until a price is posted or the order is released.
10. Pricing artifacts are added on top of the fuel price. Freight programs are priced on the order. A contract's taxes **add to** the location's taxes; they never replace them. See Q15.
11. An amendment prices deliveries from its effective date. Earlier deliveries keep the price they had.

**Gallons**

12. An open order reserves its ordered gallons. Cancelling releases them; changing the order updates them. An order on **credit hold keeps** its gallons.
    Open orders are served by **earliest delivery date**, not by when they were created. An earlier order can therefore take gallons a later one had reserved, and the later one becomes blocked. The dispatcher creating the order sees which orders it blocked, it is logged in History, and the later order's creator and the contract owner are notified.
13. On delivery the reservation is replaced by the **actual delivered gallons**.
14. Reserving must be safe when two dispatchers order at once: the same gallons can't be reserved twice.
15. A monthly limit counts delivered and reserved gallons by calendar month of delivery. With rollover, unused gallons from earlier months of the contract carry forward.
    Gallons over the limit go to the next matching contract, and with none they follow the overage rule even though the contract still has gallons. Charged as overage, they **don't come off** the contract's total or its monthly limit.
16. Low-allocation alert: (delivered + reserved) ÷ contracted reaches the Alert at %.

**Overage**

17. Overage happens only when no other contract can take the gallons. The rule of the last contract used decides:
    - **Block the order:** the whole line waits and reserves nothing.
    - **Allow at overage price:** the extra gallons are priced at the overage price.
    - **Allow at standard price:** the extra gallons take Pricing configuration's price for that ship-to and product. With none, the line is blocked with *No standard price*.
    - **Released by hand:** the line draws what the contract has left. The extra takes the overage price if the contract has one, otherwise the standard price.
18. A blocked line is checked again whenever volume is added, a contract is renewed or changed, gallons are released, or the order changes. It unblocks by itself when it fits.
19. Gallons already in the tank can't be blocked. If a driver delivers more than the contract can take, the extra is recorded as Overage. See Q3 for its price.

**Ending and freezing**

20. When a contract ends or is terminated, open orders for later dates move to the next matching contract, or to configuration. Reserved gallons are released.
21. Delivered and invoiced orders are never repriced. Corrections go through a new ledger entry, never an edit to an old one.
22. If the customer is deactivated, no new orders match. The contract and its ledger stay readable.

**Storage and sync**

23. Each ledger entry stores the contract, version, price used, and for index-linked prices the benchmark value and its date.
24. The driver app gets the contract price with the order. A delivery made offline is matched again when it syncs, using its actual delivery time.
25. The ERP receives contract code, version, gallons and price for each split and overage line.

## 7. Logging and audit

Every entry has who, when, and before → after for each field. Every entry names the contract by its code (known bug: ClickUp `z97h2mpg01`). Unchanged values are never logged as removed and added again (ClickUp `86exut2am`).

**Contract History card:** created, renewed or volume added (with the linked contract), update proposed, reviewed, acknowledged, applied or withdrawn, order reserved, blocked or released (with the note), payment recorded, document added or removed, notes changed. A selection rule has its own History.

**Activity feed**

| Type | Example |
|---|---|
| Change | "FC-2026-1001 updated to version 2 · Contract price $2.7950 → $2.8450" |
| Change | "Selection rule 'Large MGO orders' · Added contract preference" |
| Impact | "FC-2026-1001 · 2 ship-tos · 3 open orders repriced", with a link to them |
| Impact | "FC-2026-1004 · 8 orders blocked", with a link to them |
| System | "FC-2026-1007 is now active" · "FC-2026-1008 expired" · "FC-2026-1001 reached 80% used" |

## 8. Data model (suggested)

```sql
fuel_contracts
  id, tenant_id, code                -- FC-YYYY-NNNN, unique per tenant
  customer_id, kind                  -- new | renewal | volume
  follows_id                         -- the contract it renews or adds to
  applies_to                         -- customer | shiptos | assets
  market, county                     -- null = all
  price_basis                        -- firm | index
  benchmark, index_adjustment, comparison   -- none | higher | lower
  contract_price, contracted_gal, opening_gal, margin_per_gal
  split_by_product                   -- boolean
  valid_from, valid_through          -- dates, tenant time zone
  monthly_limit_gal, rollover
  overage_rule, overage_price        -- block | set | standard
  alert_at_pct
  payment_type, down_payment, installments, first_due
  commitment_date, commitment_contact, commitment_recorded
  owner, notes, version, terminated_at
  created_by, created_at, updated_by, updated_at, deleted_at
  -- status is derived, not stored

fuel_contract_products    (contract_id, product_id, price, index_adjustment,
                           gallons, opening_gal, margin_per_gal)
fuel_contract_places      (contract_id, shipto_id | asset_id)
fuel_contract_artifacts   (contract_id, kind, artifact_id | custom_value)
                           -- fee | tax | adder | freight

fuel_contract_updates     (id, contract_id, type, effective_date, reason,
                           terms_before, terms_after, status, version,
                           needs_review, reviewer_role, needs_ack,
                           proposed_by/at, reviewed_by/at,
                           acknowledged_contact/at, applied_by/at)

fuel_contract_ledger      -- add-only
  id, contract_id, contract_version, order_id, delivery_id, product_id
  entry                              -- opening | reserved | released | delivered | overage | correction
  gallons, price, benchmark_value, benchmark_date, balance_after
  split_from_id, split_to_id, invoice_id, created_at

fuel_contract_payments    (contract_id, paid_on, amount, reference, created_by)
fuel_contract_documents   (contract_id, name, type, file_id, created_by)

contract_selection_rules            (id, tenant_id, name, priority, match, rank_by)
contract_selection_rule_conditions  (rule_id, field, operator, value)
contract_selection_rule_preferred   (rule_id, contract_id, position)

contract_settings         (tenant_id, contract_priority, require_reason,
                           require_review, reviewer_role, require_ack,
                           index_price_max_age_days)      -- default 7

contract_order_releases   (order_id, delivery_id, contract_id, blocked_reason,
                           note, released_by, released_at)
```

All changes also write to `pricing_activity_logs`.

## 9. Acceptance criteria

**Placement and list**
- [ ] Contracts sits directly below Pricing setup with its five pages
- [ ] The three figures filter the list; each alert appears in the order given in 5.1
- [ ] Table is the default; the board groups by status and cards can't be dragged
- [ ] Several products show a count that opens the full list

**Create, renew, add volume**
- [ ] Every required field in 5.2 blocks creation and is named when missing
- [ ] Each case in 5.3 shows the right fields and tracks gallons as described
- [ ] Each case in 5.4 covers the right ship-tos or assets, including ones added later
- [ ] Fees, tax and adders take several artifacts or one custom value, never both; freight takes one
- [ ] Renew and Additional volume fill in and lock the fields listed in 5.2
- [ ] Contract priority shows where the new contract lands

**Status and actions**
- [ ] Each status in 5.5 is reached by its rule, without anyone setting it
- [ ] Each action is available only in the statuses shown, and says why when it isn't
- [ ] A contract with orders can't be deleted

**Pricing and allocation**
- [ ] A covered order uses the contract price even when Pricing configuration has one
- [ ] Rate type and market are locked on the pricing sheet of a covered product
- [ ] Firm, index-linked, higher-of and lower-of prices match rules 8 and 9
- [ ] Only one contract is used at a time; a delivery that crosses two is split, with a price for each
- [ ] Reserving, cancelling, editing and delivering an order update the gallons correctly
- [ ] Two orders placed at once can't reserve the same gallons
- [ ] Contracted = Delivered + Reserved + Available on every contract, at all times
- [ ] Block holds the whole line; Allow at overage price and Allow at standard price each add a separate overage entry
- [ ] A blocked order can be released only by Billing and accounting, only with a note, and shows its price before release
- [ ] A covered 3PL order uses the contract price and draws on the same gallons
- [ ] An index price older than the Settings limit blocks open orders; raising the limit or a new price unblocks them
- [ ] An order on credit hold keeps its reserved gallons
- [ ] An earlier delivery takes gallons first, and the order it blocks is named to the user
- [ ] Orders that aren't blocked show no blocked reason
- [ ] Overage never happens while another matching contract has gallons
- [ ] A blocked line unblocks by itself once it fits
- [ ] The monthly limit and rollover work across a month end

**Changes**
- [ ] Current terms stay in force until an update is applied, and it can't be applied before its effective date
- [ ] Turning a step off in Settings affects new proposals only
- [ ] Gallons can't go below delivered; only one update can wait at a time
- [ ] Applying raises the version and keeps the prior terms
- [ ] Delivered and invoiced orders are unchanged after any update, rule or priority change
- [ ] Terminating releases reserved gallons and moves later orders

**Other pages**
- [ ] Selection rules: conditions, match all or any, ranking and preferred contracts decide the contract used
- [ ] Delivery balances prints, and marks shared allocations
- [ ] Simulate order saves nothing
- [ ] Payments, outstanding and due now add up for all three payment types
- [ ] Reconciliation flags gallon differences, amount differences and missing invoices

**Downstream, audit and design**
- [ ] Order, ticket, invoice and ERP show split and overage lines with the contract's code
- [ ] An offline delivery is matched by its actual time when it syncs
- [ ] Every event in section 7 is in History and the Activity feed, naming the contract
- [ ] FP-DS-2026 components are used throughout; anything missing was agreed with Yash before it was built

## 10. Open questions

**Q1. Can products have different prices but share one total of gallons?**
The form ties the two together: product-specific rates also give each product its own gallons. Two customers described different prices drawing on one shared total, and one was told on a call that it works that way.
*Assumption: as in the mock, product-specific rates mean product-specific gallons.* **Decide: PM, before building.**

**Q2. Which margin applies on an order when both the contract and Pricing configuration have one?**
*Assumption: the contract's margin replaces configuration's, so a customer is never charged two.* The mock still uses configuration's. **Decide: PM.**

**Q3. What price applies when a driver delivers past a contract set to Block?**
*Assumption: Pricing configuration's price, flagged for review.* **Decide: PM and Finance.**

**Q4. What happens when the day's OPIS rate isn't posted, such as weekends and holidays?**
*Decided (PM, 2026-12-24):* use the last posted price for a number of days set per company. *Assumption: after that the order is blocked with Index price missing.* **Confirm: PM.**

**Q5. Are contract gallons net or gross?**
*Assumption: the same gallons the customer is billed on.* **Decide: Finance.**

**Q6. Are OPIS Medium and OPIS Average the same benchmark?**
*Assumption: both are kept until confirmed.* **Decide: PM.**

**Q7. Does Additional volume keep the original's products and places locked?**
*Assumption: yes, so it takes over when the original runs out.* **Decide: PM.**

**Q8. Should cash-on-delivery customers always be blocked at the remaining gallons, even if the contract allows overage?** (ClickUp `z97h2mq8bu`)
*Assumption: no, the contract's overage rule decides for everyone.* **Decide: PM.**

**Q9. If one product on an order is blocked, does the whole order wait?**
*Assumption: only that line waits.* **Decide: Dispatch.**

**Q10. Do contracts need the ERP's own contract number?**
*Assumption: not in Phase 1.* One customer asked to keep the same number in both systems. **Decide: PM.**

**Q11. Should an exhausted contract allow a gallons increase?**
*Assumption: no, add a volume contract or renew.* **Decide: PM.**

**Q12.** *Decided (Yash, 2026-12-21):* contracts are used one at a time, first one first, and a delivery splits when it crosses two.

**Q13.** *Decided (Yash, 2026-12-22):* overage was Block or Allow at overage price only. *Changed (PM, 2026-12-24):* Allow at standard price is back as a third choice. Block stays the default.

**Q14.** *Decided (Yash, 2026-12-22):* price basis is Firm or Index-linked. Fixed, Cost-plus and Price determination were removed.

**Q15. Should the contract form have a Tax field at all?**
The PM said taxes in general are not in contracts, and that any there add to the location's taxes.
*Assumption: the field stays until confirmed.* **Decide: PM.**

**Q16. On a contract set to Block, does going over the monthly limit block the order or charge overage?**
*Assumption: it blocks.* The PM said over-limit gallons take the overage price, but a Block contract has none. **Decide: PM.**

**Q17. Do gallons over the monthly limit come off the contract's total?**
*Assumption: no, overage stays outside the contracted gallons.* **Decide: PM.**

**Q18. What price do the extra gallons on a released order take?**
*Assumption: the contract's overage price if it has one, otherwise the standard price.* **Decide: PM.**

**Q19. Who is told when an earlier order takes a later one's gallons?**
*Assumption: the later order's creator and the contract owner.* The mock shows it to the person creating the order and in History; it sends no notification. **Decide: PM.**
