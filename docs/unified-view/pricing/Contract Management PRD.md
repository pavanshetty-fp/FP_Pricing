# PRD: Contract Management (Phase 1)

**Owner:** Pricing team · **Area:** Pricing · **Status:** Draft · **Feature flag:** `pricing-contracts` (depends on `pricing-module`)

---

## 1. Problem

FleetPanda operators today track fuel contracts outside the platform — in spreadsheets, CRM notes, or memory — which means dispatch staff cannot see remaining gallons when creating orders, pricing is applied from an exhausted contract without anyone noticing, and there is no audit trail of amendments. When a contract runs out mid-delivery, the order either gets blocked without explanation or is priced incorrectly. Operators have to call the customer or look up an email thread to find the terms.

Raised by multiple prospects and customers: **Dennis K. Burke** (HubSpot, Nov 2026 — shared vs product-specific contract rates, FIFO allocation across sequential contracts, one contract for multiple locations), **Sapp Brothers** (Avoma, Mar 2026 — contract-to-cash flow for home heat annual contracts), **Mountain View** (Avoma/ClickUp — differential pricing across products on a single contract, remaining volume visible to dispatcher before order creation), **Delta Fuel Company** (Avoma, Mar 2026 — amendment audit trail, monthly/weekly/daily allocation thresholds). COS-Intel FAQ also confirms this is an active roadmap item (ClickUp `86ex4d5m1`, `z97h2mpm7r`, `z97h2mq3xv`).

---

## 2. Goal

Give the pricing team a single place to create, track and amend customer fuel contracts so that every new order is priced from the correct contract automatically, dispatchers can see remaining allocation before creating an order, and every change to a contract terms is fully auditable.

---

## 3. Scope

**In scope (Phase 1)**
- Create, view and manage fuel contracts (one or more products, one price for all products or split per product)
- Contract lifecycle: Upcoming → Active → Exhausted / Expired / Terminated
- Track delivered gallons and reserved (open-order) gallons against contract allocation
- Overage rule: block new orders when allocation is exhausted, or allow with separate overage handling
- Monthly gallon cap and rollover option
- Contract update process (Propose → Internal review → Customer acknowledgement → Apply)
- Renew contract (creates a new contract pre-populated from the current one)
- Additional volume contract (creates a parallel new contract pre-populated from the current one)
- Contract selection rules: IF/THEN rules specifying which contract to use on new orders
- Alerts: allocation running low (configurable %), allocation exhausted, update pending
- Delivery balances printout (per contract / location / product)
- Payments & billing reference tracking (payment schedule, record reference payments)
- Updates & version history tab

**Out of scope (Phase 1)**
- Automatic ERP/billing posting from contract payments
- Wholesale tank / rack sales drawing against the same contract as delivered gallons (Dennis K. Burke Phase 2)
- ~~FIFO allocation across sequential contracts~~ — moved into Phase 1 by Q2 (one contract at a time)
- Mobile/PandaBox preset volume enforcement at the pump (ClickUp `z97h2mq3xv`, Phase 2)
- ~~Splitting a single delivery at the contract boundary~~ — in Phase 1, needed by Q2 (ClickUp `z97h2mpm7r`)
- DocuSign / contract document generation
- Index-linked or cost-plus price basis calculation engine (fields exist; calculation is out of scope)

---

## 4. Placement in the existing flow

**Current Pricing Desk section order:**
Pricing Setup · Today's Pricing · Price Notices

**New order:**
Pricing Setup · Today's Pricing · Price Notices · **Contract Management** · Order Pricing Insights · Change Log

**Rationale:** Contracts sit after Price Notices (which covers broadcast pricing) because they are customer-specific agreed terms — a narrower scope. Order Pricing Insights and the Change Log sit after because they consume what contracts produce (order pricing outcomes and audit history).

**Supporting placements:**
- Customer record: "Contracts" card in the right rail showing count of active contracts (links to list filtered to that customer)
- ShipTo record: same card, filtered to that ShipTo
- Order creation: remaining allocation shown when a contract is matched; blocked order shows the reason and links to the contract
- Order detail: "Applied contract" field on the pricing breakdown

---

## 5. UX

### 5.1 List page — Contract Management

**Page title:** Contract Management · **Subtitle:** Fuel contracts

**Header bar (left to right):**
- Delivery balances (link → `/pricing-contracts/balances`)
- Contract priority (dropdown: Ending soonest / Oldest first / Smallest balance / Largest balance / Lowest price) — sets the global default sort; also the THEN-rank default in selection rules
- Contract selection rules (button → panel/dialog)
- Update process (button → panel/dialog)
- New contract (primary CTA → dialog)

**Alert banner (below header):** Shows the first open alert with severity chip (Needs action / Caution / Info), title (e.g. "FC-2026-1004 · Allocation exhausted"), subtitle, Review contract link, and "N more" button to expand. Snooze and Dismiss per alert.

**Blocked orders link:** "View all N blocked orders" → `/orders?blocked=true`

**Summary tiles (4):**
| Tile | Value | Meaning |
|---|---|---|
| Active contracts | Count | Contracts with status Active |
| Near exhaustion | Count | Active contracts where allocation used ≥ alert threshold |
| Remaining gallons | Sum | Total available gallons across all Active contracts |
| Pending updates | Count | Contracts with a proposed update not yet applied |

**Table columns (10, all sortable, draggable, resizable):**
| Column | Description |
|---|---|
| Contract | Contract ID (link to detail), e.g. FC-2026-1001 |
| Customer | Customer name · scope (e.g. Customer · All locations, ShipTo · ST-7101, Asset · TK-2402) |
| Fuel products | Product names (one or more) |
| Contract price / gal | Agreed price |
| Consumption | Delivered / Contracted gallons (e.g. 17,600 / 20,000 gal) |
| Available gal | Remaining gallons after reservations |
| Valid through | Contract end date |
| Status | Active / Upcoming / Exhausted / Expired / Terminated |
| Allocation alert | Running low / Allocation exhausted / Update pending / (blank) |
| Blocked orders | Link "N example blocked" → orders filtered to this contract |

**Table toolbar:** Search · Column filters · Save view · Group by (Contract / Customer / Fuel products / Contract price / Consumption / Available gal / Valid through / Status / Allocation alert / Blocked orders) · Columns visibility · Export CSV

---

### 5.2 Contract detail page

**URL:** `/pricing-contracts/:contractId`

**Header:** Contract ID · Breadcrumb "All contracts" · Alert banner (same as list)

**Status chip + action bar:**
| Status | Actions shown |
|---|---|
| Active | Propose update · Renew contract · Additional volume contract · Create order |
| Upcoming | Propose update · Renew contract · Additional volume contract · Create order |
| Exhausted | Renew contract · Additional volume contract · Review / Resolve alert |
| Expired | Renew contract |
| Terminated | (view only) |

**Summary tiles (4):**
- Contracted gallons (total + "N fuel products")
- Delivered gallons ("Applied to contracted allocation")
- Remaining gallons ("Before reservations")
- Available gallons ("N gal reserved")

**Right column — Contract details card:**
| Field | Notes |
|---|---|
| Customer | Link to customer record |
| Fuel products | List of product names |
| Applies to | Customer · all locations / ShipTo · {id} / Asset · {id} |
| Valid from | Date |
| Valid through | Date |
| Market / county | All markets · All counties or specific |
| Price determination | Agreed / Deferred |
| Commitment | Date + contact name, or "Legacy commitment not recorded" |
| Payment terms | Prepaid / Net N / Custom |
| Owner | Pricing team or named user |
| Version | Integer, increments on each applied update |

**Right column — Location scope card:** ShipTo dropdown (All locations or specific ShipTo). Field is locked when the contract has linked orders, deliveries or a pending update ("Locked: contract has linked orders, deliveries or a pending update").

**Right column — Notes card:** Free-text note.

**Tabs (6):** Overview · Allocation · Orders (N blocked) · Updates · Payments & billing · Documents

---

### 5.3 Overview tab

**Product rates & allocations section:**
- If all products share the same rate and allocation: shows banner "Existing products share the agreed rate and allocation." + Split product terms button
- If split: shows one card per product with its own price and allocated gallons

**Pricing & allocation terms section:**
| Field | Notes |
|---|---|
| Contract price / gal | Agreed rate |
| Price basis | Fixed / Firm / Index-linked / Cost-plus |
| Benchmark | For index-linked; "Not applicable" for fixed |
| Freight / gal | Dollar amount or "Included in agreed rate" |
| Tax | Dollar amount or "No separate tax charge" |
| Monthly limit | Gallons or "No monthly limit" |
| Rollover | Enabled / Disabled |
| Overage | Blocked / Allowed at [overage price] |
| Allocation used % | Progress bar + "Alert at N%" |

**Associated customer & locations section:** Customer name, contact name, customer payment terms. ShipTo table (ShipTo ID · Location · Address · Contact · Status). Assets table (Asset ID · Equipment type · Location · Status).

---

### 5.4 Allocation tab

**Order allocation ledger section:**
- Simulate order against allocation (What-if · not saved): Product picker, Gallons input, Fulfilment picker, Delivery date picker → shows Delivered / Reserved / Available before / This order / Overage warning
- Own driver section: gallons delivered, gal pulled, gal reserved
- Common Carrier section: same
- Recorded deliveries table

---

### 5.5 Updates tab

**Updates & version history table:**
| Column | Notes |
|---|---|
| Recorded at | Timestamp |
| Event | "Sample contract created" / "Amendment reviewed · Pricing manager" / "Amendment applied · version N" |
| Prior price / gal | Price before this event |
| Prior valid through | End date before this event |

---

### 5.6 Payments & billing tab

**Summary tiles:** Agreement estimate · Recorded payments · Outstanding · Due now

**Payment schedule table:** Due date · Type (Prepaid / Instalment) · Amount

**Record reference payment form:** Payment date · Amount ($) · Reference → "Record reference payment"

**Reference payments table:** Date · Reference · Amount

Note: "Reference records · no payment collection or financial posting" — this tab is a tracking layer only, not an AR or payment processor.

---

### 5.7 New Fuel Contract form (also used for Renew and Additional volume)

Dialog title: "New Fuel Contract" (or "Propose Contract Update" for the update flow — see §5.9)

**Header notice:** "Pick the customer and products, set the price and gallons, then save. Orders for this customer will use this contract automatically until its gallons run out."

**Section 1 — Customer & products:**
| Field | Type | Notes |
|---|---|---|
| Customer | Select | All customers in tenant |
| Applies to | Select | Customer · all locations / Specific ShipTo / Specific asset |
| Fuel product (primary) | Select | One product required |
| Market | Text | Optional, defaults "All markets" |
| County | Text | Optional, defaults "All counties" |
| Commitment date | Date | Date customer committed |
| Customer commitment contact | Text | Name |
| Record customer commitment | Checkbox | Whether a reference confirmation was received |
| Additional products | Multi-checkbox | Remaining products in tenant catalog |

**Section 2 — Price & dates:**
| Field | Type | Notes |
|---|---|---|
| Price determination | Select | Agreed / Deferred |
| Price basis | Select | Fixed / Firm / Index-linked / Cost-plus |
| Freight ($/gal) | Number | 0 = no freight charge |
| Tax (%) | Number | 0 = no separate tax |
| Product-specific rates & allocations | Checkbox | Splits price/gallons per product when checked |
| Contract price ($/gal) | Number | Agreed per-gallon rate |
| Contracted gallons | Number | Total allocation |
| Price comparison | Select | Contract price only / Compare to market |
| Start date | Date | |
| End date | Date | |
| Payment type | Select | Prepaid / Net 15 / Net 30 / Instalments |
| Down-payment ($) | Number | 0 = no down-payment |
| Instalments | Number | 1 = single payment |
| First payment due | Date | |

**Section 3 — Gallon limits:**
| Field | Type | Notes |
|---|---|---|
| Monthly limit (gal; 0 = no limit) | Number | |
| Roll unused monthly gallons forward | Checkbox | |
| Overage rule | Select | Block over-allocation / Allow at [price] |

**Section 4 — Alerts & notes (Optional):**
| Field | Type | Notes |
|---|---|---|
| Alert when allocated gallons used (%) | Number | Default 80 |
| Contract owner | Text | |
| Notes | Textarea | |

**Footer:** "[N product rates · N gal]" · Cancel · Save contract

---

### 5.8 Product-specific rates & allocations case table

When "Product-specific rates & allocations" is checked, the form shows separate rows for each product.

| Case | Products | Form behaviour |
|---|---|---|
| 1 product, shared terms | 1 | Single price + single gallons allocation |
| Multiple products, shared terms (default) | ≥2 | Single price + single gallons; "Split product terms" available |
| Multiple products, split terms | ≥2 | Per-product rows, each with its own price and gallons |
| Products added later after split | ≥2 | Each new product needs its own row; existing rows unchanged |

**Row rules:** No duplicate products. At least one product required. If split terms: each product row must have a price and gallons > 0.

---

### 5.9 Propose update form

Dialog title: "Propose Contract Update"

**Header notice:** "Current terms stay unchanged until the update is applied."

**Fields beyond the standard new-contract form:**
| Field | Type | Notes |
|---|---|---|
| Update type | Select | Amendment / Termination |
| Effective date | Date | Date the update takes effect |
| Reason | Textarea | Required if "Require an update reason" is on in Update process settings |

All other sections are the same as the New contract form, pre-populated with current terms.

---

### 5.10 Contract selection rules panel

**Title:** Contract selection rules · **Subtitle:** New orders · first matching rule · browser-local

**Rule list:** Shows each saved rule with its name, priority, conditions (IF) and outcome (THEN). No rules = "No selection rules · default contract priority applies."

**New rule form:**
| Field | Notes |
|---|---|
| Rule name | Free text |
| Rule priority | Integer (1 = highest) |
| IF | AND/OR + one or more conditions: dimension (Customer / ShipTo / Product / Market / County / Gallons) + operator (is / is not) + value |
| THEN — Rank eligible linked contracts by | Ending soonest / Oldest first / Smallest balance / Largest balance / Lowest price |
| THEN — Preferred contracts first | Pick specific contracts from the active contract list |

Rules are stored browser-local in this prototype; in production they will be tenant-level.

---

### 5.11 Update process panel

**Title:** Contract update process · **Subtitle:** Changes apply to new update requests only.

4-step configuration:

| Step | Toggle | Extra field |
|---|---|---|
| 1. Propose update | Require an update reason (checkbox) | — |
| 2. Internal review | Require internal review (checkbox) | Reviewer role (Pricing manager / Finance / Sales manager) |
| 3. Customer acknowledgement | Require recorded customer acknowledgement (checkbox) | — |
| 4. Apply on or after effective date | Always — no toggle | — |

**Footer note:** "Application remains manual. Review and acknowledgement are reference records, not verified approvals."

---

### 5.12 Contract selection — actions by status

The principle: once a contract has been used to price a delivered order, its terms cannot be retroactively rewritten or deleted — only stopped going forward.

| Status | Propose update | Renew | Add volume | Terminate | Delete |
|---|---|---|---|---|---|
| Upcoming | ✓ | ✓ | ✓ | ✓ | ✓ if no linked orders |
| Active | ✓ | ✓ | ✓ | ✓ | ✗ |
| Exhausted | ✗ (create renewal instead) | ✓ | ✓ | ✗ (already stopped) | ✗ |
| Expired | ✗ | ✓ | ✗ | ✗ | ✗ |
| Terminated | ✗ | ✓ | ✗ | ✗ | ✗ |

---

### 5.13 Delivery balances page

**URL:** `/pricing-contracts/balances`

**Title:** Contract delivery balances · **Subtitle:** Browser-local balances · verify before dispatch

**Actions:** Print balances · Back to contracts

**Table columns (9):** Contract · Customer · Location · Product · Allocation basis (Pool / Per-product) · Remaining gal · Reserved gal · Available gal · Delivery readiness

Group by: Contract / Customer / Location / Product / Allocation basis / Remaining gal / Reserved gal / Available gal / Delivery readiness

---

### 5.14 Downstream display

| Surface | What to show |
|---|---|
| Order creation | Matched contract ID, available gallons. If exhausted: blocked banner with reason and link to contract |
| Order detail | "Applied contract: FC-YYYY-NNNN" in pricing breakdown |
| Delivery ticket | Contract ID and contracted price per gallon |
| Invoice | Contract ID and price basis. If overage occurred: overage gallons at the overage rate as a separate line |
| Activity feed (Pricing module) | Every contract create, update, amendment apply, termination, and threshold alert with actor, timestamp, before/after |

---

### 5.15 Design system rule

The UI must follow FP-DS-2026 and reuse existing shared layouts and components: RecordSheet, SheetRail, tables, side sheets, dialogs, bulk action bar, stat tiles, chips, form fields. The alert banner follows the existing UV alert pattern.

**Known missing pieces to raise with Pavan before building:**
1. Multi-product row editor within a form (for split product terms): a table-in-form pattern — does the DS have a row-adder that works inside a dialog?
2. Simulate/what-if panel within a tab: an inline calculator card — does the DS have a spec for this?
3. Alert snooze/dismiss UI: pattern for per-alert actions on the banner.

If any of these is missing from the design system, **stop and ask Yash for iterations** before building the UI for that component.

---

## 6. Logic

1. **Contract matching on order creation:** When a new order is created, the system evaluates contract selection rules in priority order (lowest number first). The first rule whose IF conditions all match is applied; its THEN clause determines which contract is used (ranked by the specified priority; preferred contracts always go first). If no rule matches, the global contract priority setting applies.

2. **Match conditions evaluated at order creation time:** Customer matches the order's customer. ShipTo matches the order's ship-to. Product matches the product on the order line. Market/County match the order ship-to's market and county. Gallons matches the order quantity.

3. **Allocation deduction:** Each delivery that cites a contract deducts from that contract's delivered gallons. Remaining = Contracted − Delivered − Reserved (open orders).

4. **Reservation:** When an order is created against a contract, its gallons are reserved (held). The reservation is released if the order is cancelled; it converts to delivered when the order is delivered.

5. **Overage rule — Blocked:** When an order would exceed the remaining + overage tolerance, the order is blocked. The dispatcher sees the reason and a link to the contract. No delivery is made until the contract is renewed or additional volume is added, or the order is manually unlinked from the contract.

6. **Overage rule — Allowed:** Order proceeds; overage gallons are priced at the overage rate (or at the standard rate, if no overage rate is set). Overage is recorded as a separate line in billing.

7. **Monthly limit:** If a monthly limit is set, orders in that calendar month that would exceed it are blocked. If rollover is enabled, unused monthly gallons carry forward to the next month (up to the contract total).

8. **Alert threshold:** A contract enters "Allocation running low" state when (Delivered + Reserved) / Contracted ≥ alert threshold (%). Pricing team is notified via the alert banner.

9. **Contract status transitions:**
   - A contract is **Upcoming** before its Start date.
   - It becomes **Active** on or after Start date.
   - It becomes **Exhausted** when Available gallons = 0 and Overage rule = Blocked.
   - It becomes **Expired** when today > End date and it was not terminated.
   - It becomes **Terminated** when a termination update is applied.
   - It is **Next in line** while an earlier contract in its line still has gallons (Q2).

10. **Propose update:** A proposed update creates a pending record. The current contract terms remain active until the update is applied. The contract shows "Update pending" in the allocation alert column.

11. **Apply update:** Applying the update increments the contract Version field, records the prior terms in the Updates history, and activates the new terms from the effective date.

12. **Renew / Additional volume:** Both create a **new contract** pre-populated from the current one. The new contract starts as Upcoming. The original contract continues running independently.

13. **Frozen orders:** Orders that are already delivered are never repriced when a contract is updated. Only open orders (created after the effective date) are affected.

14. **Contract selection rules — browser-local in prototype:** In production these will be tenant-level, persisted in the database.

---

15. **One contract at a time (Q2, decided 2026-12-21).** Contracts that cover the same customer, products and ship-tos form a line. Draw order: ship-to contracts before customer-wide ones, then the earliest start date, then the earliest created. Only the first contract with gallons left draws; the rest are **Next in line**. When a delivery needs more than the current contract has left, the rest goes to the next contract in line (two usage entries, each saying where the other part went).

16. **Overage.** Overage is the part of a delivery beyond what the contract line can still give. It only happens when **nothing is next in line**. The last contract's overage rule decides:
    - **Block the order** — the whole order waits (none of it is drawn); it shows as a blocked order on the contract and in the list banner until volume is added, the contract is renewed, or the order is changed.
    - **Allow at contract price** — the extra gallons are delivered and billed at the contract's price.
    - **Allow at standard price** — the extra gallons are delivered and billed at the customer's normal (non-contract) price.
    Overage gallons are their own usage entry, never added to Delivered, so Delivered never exceeds Contracted.

17. **Add volume** creates a new contract on the same line, with the same dates by default; it waits **Next in line** behind the contract it adds to and takes over when that one runs out. Adding volume to a contract with blocked orders releases them.

## 6a. Usage ledger (the audit and reconciliation page)

Every gallon a contract gives up is one usage entry. It is the page used to audit a contract and reconcile it against orders and invoices.

- **Where:** a **Usage** tab on every contract, and a **Usage** page under Contracts listing every contract's entries (filtered to one contract from the contract's ⋯ → View usage).
- **Columns:** Date · Order · Contract · Customer · Ship-to · Product · Entry (Delivered / Reserved / Overage) · Gallons · Price ($/gal) · Amount · Balance (gal) · Split.
- **Balance** is the contract's gallons left after the entry, so the last Delivered entry's balance equals the contract's Remaining.
- **Split** says where the rest of a delivery went ("Rest to CT-1008", "Rest as overage") or where it came from ("From CT-1007"); overage entries say the price used ("At contract price" / "At standard price").
- **Reconciliation identity:** Contracted = Delivered + Reserved + Available; overage is outside it.
- Filters: Customer · Ship-to · Product · Contract · Entry · Split. Group by Contract, Customer, Product, Entry, Month. Export.

## 6b. As built (prototype, 2026-12-21)

The prototype in `prototypes/unified-view/pricing/` (`contracts.ts`, `ContractForms.tsx`, `ContractScreens.tsx`, `ContractPages.tsx`) covers every page and act on the mock:

| Mock | Built as |
|---|---|
| Contracts list, KPI tiles, alert banner, row ⋯ | Contracts page: figures Active contracts · Near exhaustion · Remaining gallons · Pending updates; banner with Snooze/Dismiss; columns incl. Allocation alert and Blocked orders (opens the contract's Orders tab); Group by; **Board view** by stage (table default) |
| Contract detail page | Full-width record sheet: figures, 9 tabs, right-column cards, ⋯ menu, footer next act |
| Propose update / Renew / Additional volume / Create order / What-if | Sheets: Propose update (incl. Terminate and Split product terms), the contract form (new · renewal · volume, prefilled), Create order and Simulate order (linked contracts, selection rule, allocation preview) |
| Update process | Record review → Record acknowledgement → Apply update, gated by Settings → Update process |
| Blocked orders | Blocked orders page: Readiness, Blocked reason (Allocation exhausted · Monthly limit reached · Pricing pending), Resolution (Propose rate · Add volume · Review contract) |
| Delivery balances | Page per contract × location × product, Print balances |
| Contract selection rules / Contract priority | Selection rules page with IF (AND/OR) → rank + preferred contracts; Settings → Contract priority |
| Payments & billing, Documents | Payments and Invoices (reconciliation) tabs, Record payment, Add document |

Not on the mock, so not built: contract changes in the Pricing Activity feed (History card only), Contracts cards on customer and ship-to records.

### 6c. Second pass (2026-12-21, after review)

| Area | Now |
|---|---|
| Products, ship-tos, assets | One multi-select dropdown each (checkbox list with All · Selected · Unselected and Apply), not a table, so a long pick doesn't grow the form (2026-12-22). Ship-tos or Assets sits beside Applies to. Every ship-to option shows its address under its name; every asset option its ship-to, then equipment and capacity. Search covers all lines. The order form's Ship-to and Asset lists show the same details |
| Index-linked / cost-plus | Benchmark · Reference date · Recorded reference rate · Index adjustment (cost-plus: Margin); contract price = rate + adjustment; split by product, a benchmark rate per product |
| Opening delivered | Per contract, or per product when split; shows as an "Opening balance" line in Usage |
| Price comparison | Contract price only · Higher of / Lower of contract and OPIS Low + margin (with the margin) |
| Payment | Prepaid · Deferred (paid as invoiced) · Budget billing (down-payment, installments, first payment due) |
| Contract priority (setting in brackets), just above Notes | On create, when the customer has other contracts for the same products: the ranked line and where this one lands |
| Pricing configuration | Contract tag, contract price as base, rate type and market locked, margin editable |
| Order details | Contract / Configuration under each product; Contract price line with the code |
| Board card | Type disc (N · R · V), alert badge, icon lines: customer, products, gallons available, validity; the rest on hover |

### 6d. Third pass (2026-12-22, after review)

| Area | Now |
|---|---|
| Contracts list figures | Active contracts · Near exhaustion · Pending updates (Remaining gallons dropped) |
| Contract figures | Contracted · Delivered · Remaining · Available |
| Contract acts | Footer (Yash, 2026-12-22, confirmed with the PM): active contract → Create order · **Additional volume contract**; upcoming, next in line or exhausted → Additional volume contract only; expired or terminated → no footer (renew from ···). Everything else in ···, led by a waiting update's next step. Two footer acts bend FPDS UX-76 ("one only"): to raise with Pavan |
| Simulate order | Its own what-if sheet: Product · Gallons · Fulfillment · Delivery date (no time, no ship-to), then Delivered · Reserved · Available before · This order · Available after · Over allocation for that product. Over the allocation: "Exceeds available allocation by N gal."; over the monthly limit: "Exceeds the monthly limit." Nothing is saved; an ended contract can't be simulated |
| Allocation tab | The mock's Allocation: Own driver · Common carrier · Opening delivered · Overage delivered, then the allocation ledger (the old Usage tab); Simulate order beside the settings gear. No Usage page of its own |
| Orders tab | Allocation status next to the order. Reserved = an open order holding gallons not yet delivered |
| Payments and billing tab | Agreement estimate · Recorded payments · Outstanding · Due now above the schedule and payments; Record payment beside the settings gear |
| Notes | Read-only; the pencil edits them, saved on leaving the box and logged in History |
| Contract form groups (2026-12-22, as the mock) | **Customer and products** (customer, applies to with its ship-tos or assets, products, market, county, commitment date, contact and checkbox) · **Price** (with the product rates table under its checkbox) · **Pricing artifacts** (margin and the rest) · **Dates and payment** · **Gallon limits** (monthly limit and rollover beside overage) · Contract priority, when it applies · **Alerts and notes** (alert at, contract owner, notes). Create, Renew and Additional volume share it. No separate Fuel products, Product rates, Customer commitment, Payment or Notes sections |
| Fuel products in the form | One Products field (checkbox list, as many names as fit then +N). Category dropped |
| Price section (2026-12-22, fifth pass) | Price determination removed (Agreed is the only way). Price basis: Firm · locked for the term, or Index-linked (Fixed and Cost-plus dropped). Order as the mock: basis → (index) benchmark and price comparison → Product-specific rates and allocations → contract price, contracted gallons and opening delivered (or, when ticked, a product rates table in the same section: Product · Index adjustment (index) · Contract price (firm or with a comparison) · Gallons · Opening delivered · Margin ($/gal)) → **Pricing artifacts**. ⓘ on Price basis, Benchmark, Price comparison, Index adjustment, Opening delivered, Freight and the product-specific checkbox (UX-96) |
| Firm | Contract price, contracted gallons, opening delivered (gal), pricing artifacts |
| Index-linked | Benchmark: the day's OPIS Low · Medium · Average · High · Branded; each delivery uses the rate posted for its day — no recorded reference rate, reference date or contract price. Index adjustment adds or subtracts $/gal (usually a deduction, e.g. −0.05). Price comparison: No comparison · Higher of contract and the benchmark · Lower of contract and the benchmark; with a comparison the contract price is asked for and the charged fuel price is the higher / lower of it and benchmark + adjustment |
| Pricing artifacts (2026-12-22, seventh pass) | Their own section with one field per type: Margin, Fees, Tax, Adders, Freight. Margin is a typed $/gal value (2026-12-22). Fees, Tax and Adders each take **several** artifacts from Pricing setup (added together), or **one** custom value, never both. Freight takes one program or a custom value. **Custom value is pinned at the bottom of the list**, always in sight while the options scroll; picking it replaces the rest, closes the list and puts the cursor in a $/gal box beside the field. In the list the name reads from the left and the value sits at the right edge; a freight program shows its rate range under its name. The list is as tall as its options, up to a limit, then scrolls. The closed field shows the total or freight range at its right edge. With product-specific rates, Margin is typed per product in the product rates table; the artifacts stay shared. Charged on top of the fuel price; freight is priced by its program on the order |
| Selection rule: preferred contracts | Conditions first, then Then: Rank eligible contracts by, and **Prefer some contracts first**, off until ticked. Ticked, it opens a table: + adds a row, the Contract cell picks (several at once add a row each), and Products, Applies to and Available (gal) fill in (Customer too, only when the rule isn't for one customer). Several products, ship-tos or assets show as a count that opens the list. The picker's second line is status, end date (start date if upcoming) and price, with available gallons at the right. Rows drag into the order they draw in; a row's delete asks ✕ / ✓ in place. **Only contracts that fit the rule's conditions are offered**; changing the conditions removes the ones that no longer fit, with a message. A preference acts on open orders only: delivered gallons never move. No exclusion list (not in the mock). History names what changed, one line per thing; Added, Updated or Removed contract preference, with no codes or counts |
| Blocked orders | Two causes: Allocation exhausted · Monthly limit reached. Pricing pending and Propose rate went with Price determination (only a deferred price caused them) |
| Overage | Two rules, as the mock, side by side: Block the order · Allow at overage price |

**Still different from the mock (by decision or open):** Applies to takes several ship-tos or assets (mock: one); Market and County are picks (mock: free text).

## 7. Logging and audit

### Contract History panel (right rail of contract detail sheet)
Every change to the contract — creation, field edit, update proposed, update applied, alert acknowledged — is logged here. Each entry:
- Actor (user name)
- Timestamp
- Event type
- Field-level before → after (e.g. "Contract price: $2.75 → $2.85", "Valid through: 2027-03-31 → 2027-09-30")

### Pricing Activity feed
The module-wide `pricing_activity_logs` table. Every contract event appears here in two parts:

**Changes entries:**
- "FC-2026-1001 created · QuikTrip · Red Fuel, Blended-Diesel, Blend-Test-X · $2.85/gal · 20,000 gal · by [Actor] at [Timestamp]"
- "FC-2026-1001 updated to v2 · Contract price: $2.75 → $2.85/gal · by [Actor] at [Timestamp]"
- "FC-2026-1001 terminated · by [Actor] at [Timestamp]"

**Impact entries:**
- "FC-2026-1001 update applied · affects 2 ship-tos · 3 open orders repriced · [link to orders]"
- "FC-2026-1004 exhausted · 8 orders now blocked · [link to blocked orders]"

**System entries (automatic status transitions):**
- "FC-2026-1007 activated · start date reached"
- "FC-2026-1008 expired · end date passed"
- "FC-2026-1001 allocation alert triggered · 88% used"

**Known bugs to avoid replicating:**
- Each entry must name the specific contract it acted on (ClickUp `z97h2mpg01` — indistinguishable entries in the activity log)
- Do not log redundant remove/add pairs (ClickUp `86exut2am`)

---

## 8. Data model (suggested)

```sql
-- Main contract table
CREATE TABLE fuel_contracts (
  id              TEXT PRIMARY KEY,          -- FC-YYYY-NNNN
  tenant_id       UUID NOT NULL,
  customer_id     UUID NOT NULL,
  applies_to_type TEXT NOT NULL,             -- 'Customer' | 'ShipTo' | 'Asset'
  applies_to_id   UUID,                      -- NULL when applies_to_type = 'Customer' all locations
  market          TEXT,
  county          TEXT,
  price_determination TEXT NOT NULL,         -- 'Agreed' | 'Deferred'
  price_basis     TEXT NOT NULL,             -- 'Fixed' | 'Firm' | 'Index-linked' | 'Cost-plus'
  contract_price  NUMERIC(10,4),
  freight_per_gal NUMERIC(10,4) DEFAULT 0,
  tax_pct         NUMERIC(6,4) DEFAULT 0,
  contracted_gal  INTEGER NOT NULL,
  monthly_limit   INTEGER DEFAULT 0,         -- 0 = no limit
  rollover        BOOLEAN DEFAULT FALSE,
  overage_rule    TEXT NOT NULL DEFAULT 'blocked', -- 'blocked' | 'allowed'
  overage_price   NUMERIC(10,4),
  alert_threshold INTEGER DEFAULT 80,        -- percent
  payment_type    TEXT,
  payment_terms   TEXT,
  start_date      DATE NOT NULL,
  end_date        DATE NOT NULL,
  status          TEXT NOT NULL DEFAULT 'upcoming', -- 'upcoming'|'active'|'exhausted'|'expired'|'terminated'
  version         INTEGER NOT NULL DEFAULT 1,
  owner           TEXT,
  notes           TEXT,
  commitment_date DATE,
  commitment_contact TEXT,
  created_by      UUID NOT NULL,
  updated_by      UUID,
  deleted_at      TIMESTAMPTZ
);

-- Per-product rows (when split product terms is on)
CREATE TABLE fuel_contract_products (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id     TEXT REFERENCES fuel_contracts(id),
  product_id      UUID NOT NULL,
  contract_price  NUMERIC(10,4),             -- NULL = inherits contract-level price
  contracted_gal  INTEGER,                   -- NULL = inherits contract-level allocation
  created_by      UUID NOT NULL,
  updated_by      UUID
);

-- Allocation ledger
CREATE TABLE fuel_contract_deliveries (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id   TEXT REFERENCES fuel_contracts(id),
  order_id      UUID,
  product_id    UUID,
  delivered_gal NUMERIC(10,2) NOT NULL,
  reserved_gal  NUMERIC(10,2) DEFAULT 0,
  delivery_date DATE,
  created_at    TIMESTAMPTZ DEFAULT now()
);

-- Contract selection rules
CREATE TABLE contract_selection_rules (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  name        TEXT NOT NULL,
  priority    INTEGER NOT NULL,
  logic       TEXT NOT NULL DEFAULT 'AND', -- 'AND' | 'OR'
  rank_by     TEXT NOT NULL,              -- matches contract priority options
  preferred_contracts TEXT[],             -- ordered list of contract IDs
  created_by  UUID,
  updated_by  UUID
);

CREATE TABLE contract_selection_rule_conditions (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id   UUID REFERENCES contract_selection_rules(id),
  dimension TEXT NOT NULL,   -- 'Customer'|'ShipTo'|'Product'|'Market'|'County'|'Gallons'
  operator  TEXT NOT NULL,   -- 'is'|'is not'
  value     TEXT NOT NULL
);

-- References pricing_activity_logs for all contract change events
-- (shared with the rest of pricing module)
```

---

## 9. Acceptance criteria

- [ ] Contract Management appears in Pricing Desk after Price Notices and before Order Pricing Insights
- [ ] New contract form creates a contract with status Upcoming when start date > today
- [ ] New contract form creates a contract with status Active when start date ≤ today
- [ ] A contract with start date in the future becomes Active automatically on its start date
- [ ] A contract with end date in the past becomes Expired automatically
- [ ] "Applies to" can be set to Customer (all locations), Specific ShipTo, or Specific Asset
- [ ] Multiple fuel products can be added to one contract
- [ ] "Split product terms" splits the allocation and price per product; each product row requires a price and gallons > 0
- [ ] Contracted gallons, delivered gallons, remaining gallons, and available gallons are shown correctly on the detail header
- [ ] Available gallons = Contracted − Delivered − Reserved
- [ ] An order against a contract reserves gallons; cancellation releases the reservation
- [ ] When available gallons = 0 and overage rule = Blocked: new orders are blocked with reason "Allocation exhausted · FC-XXXX"
- [ ] Blocked orders appear in "View all N blocked orders" link on the list page
- [ ] When allocation used % ≥ alert threshold: "Allocation running low" alert appears on the list page and the detail page
- [ ] When allocation is exhausted: "Allocation exhausted" alert appears and the contract status becomes Exhausted
- [ ] "Update pending" appears in the alert column for contracts with a proposed but not-yet-applied update
- [ ] "Propose update" is available for Active and Upcoming contracts
- [ ] Proposing an update does not change current contract terms (terms stay until applied)
- [ ] The Update process settings panel saves the 4-step configuration
- [ ] "Require an update reason" enforces a non-empty Reason field on the propose form
- [ ] "Require internal review" adds a step in the Updates tab showing the reviewer role
- [ ] Applying an update increments Version and records the prior terms in Updates & version history
- [ ] "Renew contract" opens the New Fuel Contract form pre-populated with the current contract's customer and products
- [ ] "Additional volume contract" opens the New Fuel Contract form pre-populated with the current contract's customer and products
- [ ] A contract that has linked delivered orders cannot be deleted (delete is blocked; Terminate via Propose update instead)
- [ ] Contract selection rule: IF conditions evaluate against the order's Customer, ShipTo, Product, Market, County, and Gallons
- [ ] First matching rule (by priority) is applied; no match uses global contract priority
- [ ] Rule conditions support AND and OR logic
- [ ] Preferred contracts in a rule are ranked first before the rank-by sort
- [ ] Delivery balances page shows one row per contract × location × product with Remaining, Reserved, and Available columns
- [ ] Delivery balances page can be printed
- [ ] Payments & billing tab shows Agreement estimate, Outstanding, and Due now tiles
- [ ] Reference payment can be recorded with date, amount, and reference
- [ ] Updates tab shows a row for every version event with Recorded at, Event, Prior price, Prior valid through
- [ ] Every contract creation and amendment is logged in the Pricing Activity feed with actor, timestamp, before/after field values
- [ ] Every contract event log entry names the specific contract (no generic/indistinguishable entries)
- [ ] Active contracts with a monthly limit block orders that would exceed the monthly cap
- [ ] Rollover carries unused monthly gallons to the next month when enabled
- [ ] The What-if simulator on the Allocation tab shows Exceeds available allocation when the simulated order would go over
- [ ] FP-DS-2026 components are used throughout; any missing layout or component is raised with Yash for iteration before the UI is built

---

## 10. Open questions

**Q1.** When "Applies to = Customer · all locations" and a ShipTo is later added to the customer, does it automatically fall under the contract?
_Assumption: Yes, all locations at the time of order creation are covered._
_Decide: Yash + Pavan._

**Q2.** Can two contracts for the same customer + same product be Active at the same time (overlapping dates)?
*Decided (Yash, 2026-12-21):* No. Contracts for the same customer and product are used one at a time: the earliest is drawn until its gallons run out, then the next in line takes over. A waiting contract shows **Next in line**. A delivery that crosses the line is split across the two contracts. See §6.15.

**Q3.** When a contract is updated (amended) and the new price takes effect mid-month, what happens to open orders created before the effective date?
_Assumption: Pre-effective-date open orders keep the old price (frozen). Only orders created on or after the effective date use the new price._
_Decide: Yash._

**Q4.** The Delivery balances page says "Browser-local balances · verify before dispatch." In production, should this be a live server-side view, or is local state acceptable?
_Assumption: Production should be server-side._
_Decide: Engineering team._

**Q5.** For multi-product contracts with shared allocation (not split), when an order for one product is placed, does it deduct from the shared pool? And is the alert threshold based on the shared total, or per-product usage?
_Assumption: Shared pool, alert is on the total._
_Decide: Yash._

**Q6.** What is the behaviour when a contract's "Overage rule = Allowed" and there is no overage price set? Is the overage priced at the standard contract rate or at spot?
_Assumption: At the contract rate (simplest and least surprising)._
_Decide: Yash._

**Q7.** Index-linked and cost-plus price basis options exist in the form but the calculation engine is out of scope for Phase 1. Should these options be hidden, greyed out, or shown as "coming soon"?
_Assumption: Greyed out with a "Phase 2" tooltip._
_Decide: Yash._

**Q8.** The contract detail header shows "N blocked orders" linking to `/orders?blocked=true` without filtering to this contract. Should blocked orders be filterable by contract?
_Assumption: Yes, the link should filter to the specific contract._
_Decide: Yash — this may require the blocked orders page to accept a contract_id filter._

**Q9.** For the Contract selection rules, is "browser-local" acceptable for the new UI prototype, or should these be persisted in the database from day one?
_Assumption: Prototype can be browser-local; production build must persist server-side._
_Decide: Engineering team._

---

*Most important open question to settle before building: **Q2 (overlapping contracts for the same customer + product)** — it determines whether we need a validation on create/update and how the selection rule engine should behave when two contracts both match.*
