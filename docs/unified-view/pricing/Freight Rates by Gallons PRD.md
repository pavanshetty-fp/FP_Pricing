# PRD: Freight Rates by Gallons (Phase 1)

**Owner:** Yash · **Area:** Pricing, Freight · **Status:** Draft for review, 2026-12-22 · **Ticket:** ClickUp `z97h2mqad6` · **Feature flag:** `pricing-freight-by-gallons` (suggested; depends on `pricing-module`)
**Mock:** https://fp-mockups.vercel.app/pricing-unified-view, Pricing setup › Freight › Standard freight rate › Houston market
**Branch:** https://github.com/pavanshetty-fp/FP_Pricing/tree/pricing

Where this PRD and the ticket differ, this PRD follows the design. Section 11 lists each difference and why.

---

## 1. Problem

Some customers pay a different freight rate depending on how much fuel is delivered: small drops cost more per gallon than big ones. Today a standard freight has one mileage table, or one per product category. To price by gallons, the team makes a separate freight for each gallon range and applies all of them to the same ship-tos. The system then can't tell which one is right, so someone picks the freight by hand on every order.

**Raised by:** Westico, who asked for more gallon ranges on standard freight ([Westico | FP - Pricing training session, Sep 17, 2026](https://app.avoma.com/meetings/c049c312-8f12-4158-954a-a033a5d59011)).

**Related tickets:** `z97h2mpf0k` (rates by product category), `z97h2mpncz` (freight by truck or order type, live updates by delivered volume).

## 2. Goal

One standard freight holds a mileage table per gallon range, and the system picks the right rate from the order's gallons and miles, with every change to the ranges and every rate used on an order traceable.

## 3. Scope

**In scope (Phase 1)**
- "Group rates by gallons" toggle on standard freight, under One rate for everything
- Gallon ranges, each with its own mileage ranges and rates
- Generate gallon ranges
- Picking the range on orders, and picking it again when gallons change
- History and Activity feed logging

**Out of scope (Phase 1)**
- Gallon ranges inside product categories. Planned next: the same toggle will appear under Different rates by product category.
- Contract freight
- Choosing freight by truck or order type (tank wagon or transport)
- Pricing each slice of gallons at its own range's rate, like tax brackets
- How a quote is entered on an order (ClickUp `z97h2mqcvt`; section 5.6 covers only when an order becomes quoted)

## 4. Placement in the existing flow

**Standard freight sheet:** Details · Apply to · Distance and calculation · Fees and adjustments · Pricing. The order of sections does not change.

**Inside Pricing:**
1. One rate for everything / Different rates by product category
2. **Group rates by gallons** (only with One rate for everything)
3. **Gallon range tabs** (only when the toggle is on)
4. Mileage ranges, for the open tab

**Why here:** grouping by gallons is a way of splitting one rate, not a third kind of pricing. As a toggle it can be added under product category later without changing the screen.

## 5. UX

### 5.1 The toggle

| Element | Rule |
|---|---|
| Row | Full width and tinted, the same box as 3PL pass-through. Label on the left, switch on the right. |
| Default | Off. Existing freights do not change. |
| Turned on the first time | One range, 0–1,000 gal, with a copy of the current mileage ranges and rates |
| Turned off | Tabs are hidden and the single mileage table is used. The gallon ranges are kept. |
| Turned on again | The kept ranges come back |

| Pricing | Toggle | What shows |
|---|---|---|
| One rate for everything | Off | One mileage table |
| One rate for everything | On | A tab per gallon range, each with its own mileage table |
| Different rates by product category | Not shown | A tab per rate group, as today. Switching here clears the gallon ranges (Q3). |

### 5.2 Gallon range tabs

- Each tab is named by its range: "0–2,000 gal", "5,001+ gal".
- The open tab has a pencil (edit) and a bin (delete) beside its name. The bin is hidden when only one range is left.
- **Add gallon range** sits at the end of the row. It shrinks to + when the tabs fill the row, and its label opens on hover and focus.
- A new range starts the gallon after the last one ends, copies the first range's mileage ranges and rates, and opens for editing.
- Nothing can be added after a No limit range.

### 5.3 Editing a range

The pencil turns the tab into one small field: start – end, gal. Whole numbers only. Enter or leaving the field closes it.

| Case | Result |
|---|---|
| End changed | The next range's start moves to end + 1 |
| Start changed | The previous range's end moves to start − 1 |
| First range's start changed from 0 | Allowed. Gallons below it are quoted (Q6). |
| End left blank on the last range | No limit |
| End not above its start | Field stays open with a red border; the freight does not save |
| The change makes a neighbouring range end before it starts | Same: red border, not saved |
| Range deleted | The next range takes over its gallons. If the last range is deleted, gallons past the new last range are quoted. |

Neighbours move together, so a gap or an overlap can't be left behind.

### 5.4 Mileage ranges in each gallon range

The same table as today: miles, base rate, fuel surcharge, pump fee and total. The last mileage range can be **Quoted** instead of having a rate. Every gallon range has its own set, and the miles do not have to match between tabs. The freight preview shows the open tab's rates.

### 5.5 Generate ranges

**Generate ranges** is one menu: **Gallon ranges** or **Mileage ranges**. Mileage ranges works on the open tab, as today.

| Field (Gallon ranges) | Rule |
|---|---|
| Start | 0, fixed |
| End | Required, above 0 |
| Interval | Required, above 0 |
| Add a No limit range | Toggle, off by default |

A preview lists the ranges before they are made. Generating replaces the current gallon ranges, and each new one copies the first range's mileage ranges and rates.

### 5.6 On the order

| Order | Freight |
|---|---|
| Gallons in a range, miles in a range | That range's rate × gallons |
| Gallons past the last gallon range, or below the first | Quoted |
| Miles past the last mileage range, or in one marked Quoted | Quoted |
| Rate entered by hand | The entered rate stays (section 6, rule 9) |

- Freight shows under each product: the order's one rate × that product's gallons.
- Hovering over the rate shows the mileage range and how the rate is built (base, fuel, pump).
- A quoted order shows the banner "Freight needs a quote". Nothing is blocked.

### 5.7 Actions by state

| | Edit ranges and rates | Effect |
|---|---|---|
| New orders | Yes | New ranges apply |
| Open orders, not locked | Yes | Repriced |
| Locked, invoiced or synced orders | No | Never change |

Once an order is billed, a later change to the freight can't rewrite it.

### 5.8 Design system rule

The UI must follow the FP design system (FP-DS-2026) and reuse its layouts and components: side sheet sections, radio group, toggle row, tabs, input group, tables and dialogs. **If something needed is missing, don't invent it. Stop, bring Yash options, and build only what is agreed.**

**Already being raised with Pavan:** editing a range on its tab, the Add button that shrinks to +, and the invalid field that stays open in red.

## 6. Logic

1. **The order's total gallons pick the range**, not each product's. 300 gal of clear diesel and 300 gal of dyed diesel is one 600 gal drop.
2. **The whole order is priced at one rate.** A slightly bigger drop can cost less than a smaller one near a range edge. That is accepted.
3. **Miles** are worked out as today (start point, one way or round trip), then matched in the mileage ranges of the gallon range that was picked.
4. **Edges.** Both ends are included: 0–500 covers 500, and 501–1,000 starts the next. A delivered quantity between two whole numbers belongs to the higher range: 500.4 gal uses 501–1,000 (Q1).
5. **Estimate and final.** Ordered gallons give the estimate. Delivered gallons give the final rate, so the range can change on delivery.
6. **Reconciliation.** If it changes the gallons on an unlocked order, the range is picked again.
7. **Net or gross.** Use the quantity the ship-to is billed on. Nothing is set on the freight.
8. **Header fee.** The minimum gallon fee is worked out on its own. Both can apply.
9. **A rate entered by hand** is not replaced when gallons change. Changing the freight or the origin does replace it.
10. **Outside every range.** Quoted. Never $0 and never the last range's rate.
11. **Which freight applies** to the ship-to follows today's rules. Gallons only choose the rate inside that freight.
12. **Stored on the order:** freight, gallons used, gallon range, miles, mileage range, rate and its parts, amount.
13. **ERP sync.** No change: the freight amount goes as it does today.

**Worked example**

| Gallons \ Miles | 0–50 | 51–75 | 76–100 | 101+ |
|---|---|---|---|---|
| 0–500 | $0.18 | $0.22 | $0.26 | $0.30 |
| 501–1,000 | $0.12 | $0.15 | $0.18 | $0.21 |
| 1,001–3,000 | $0.08 | $0.10 | $0.12 | $0.14 |
| 3,001+ | $0.05 | $0.06 | $0.08 | $0.09 |

300 gal clear diesel + 300 gal dyed diesel, 47 miles: 600 gal → 501–1,000 → 0–50 mi → $0.12/gal → **$72.00**, shown as $36.00 on each product.
If only 480 gal is delivered: 0–500 → $0.18/gal → **$86.40**.

## 7. Logging and audit

Every entry has who, when, and before → after, and names the freight and the gallon range.

| Event | History (freight sheet) | Activity feed |
|---|---|---|
| Toggle on or off | "Group rates by gallons: Off → On" | Same, with the freight's name |
| Range added, edited or deleted | "Gallon range 0–500 gal → 0–600 gal" | Same |
| Rate changed | "501–1,000 gal · 0–50 mi · Base $0.12 → $0.13" | Same |
| Ranges generated | One entry with the count, not one per range | Same |
| Impact | — | "Affects 12 ship-tos · 8 open orders repriced", with a link |
| Range changes on an order | On the order: old and new gallons, range, rate and amount | System entry with the order number |

A neighbour that moves with an edit is part of the same entry.

## 8. Data model (suggested)

```
freight_groups
  rate_mode               -- one | category | gallons
                          -- the toggle on = gallons, off = one

freight_gallon_ranges
  id
  freight_group_id
  start_gallons           -- integer, first defaults to 0
  end_gallons             -- integer, null = no limit (last only)
  position
  created_by, updated_by, created_at, updated_at, deleted_at

freight_mileage_ranges    -- as today, plus:
  gallon_range_id         -- null unless rate_mode = gallons

order_freight             -- as today, plus:
  gallons_used
  gallon_range_id, gallon_range_label   -- copied when priced
```

Changes write to `pricing_activity_logs`.

## 9. Acceptance criteria

**Setup**
- [ ] Pricing has two options, One rate for everything and Different rates by product category
- [ ] Group rates by gallons shows only under One rate for everything, off by default
- [ ] Existing freights look and price exactly as before
- [ ] Turning it on the first time makes one range, 0–1,000 gal, with the current mileage ranges and rates
- [ ] Off then on brings the same ranges back
- [ ] Each range is a tab with its own mileage table
- [ ] A new range starts after the last one, copies the first range's mileage table, and opens for editing
- [ ] Nothing can be added after a No limit range
- [ ] Every case in 5.3 behaves as listed; no edit leaves a gap or an overlap
- [ ] An invalid range stays open in red and the freight does not save
- [ ] The last remaining range can't be deleted
- [ ] Generate gallon ranges makes the previewed ranges and replaces the current ones
- [ ] The freight preview shows the open tab's rates

**Orders**
- [ ] The order's total gallons pick the range, across all products
- [ ] The worked example gives $72.00, and $86.40 when 480 gal is delivered
- [ ] 500 gal uses 0–500; 501 gal uses 501–1,000
- [ ] Gallons past the last range make the freight quoted, never $0
- [ ] Reconciliation on an unlocked order picks the range again
- [ ] A ship-to billed on net uses net gallons; on gross, gross
- [ ] The header fee still applies on its own
- [ ] A rate entered by hand stays when gallons change
- [ ] Locked orders never change
- [ ] One freight per ship-to is enough: no one picks a freight by hand because of gallons

**Audit and design**
- [ ] Every event in section 7 is logged and names its freight, range or order
- [ ] FP-DS-2026 components are used throughout; anything missing was agreed with Yash before it was built

## 10. Open questions

**Q1. Which range does a part gallon between two ranges use, such as 500.4?** Ranges are whole numbers, but delivered gallons are not. Without a rule it would match no range and be quoted by mistake.
*Assumption: the higher range.* **Decide: Akshay, before building.**

**Q2. Should the order show the gallon range it used?** The hover shows only the mileage range and the rate's parts. The ticket asks for the full explanation.
*Assumption: store it on the order now (rule 12); showing it is a design decision.* **Decide: Yash.**

**Q3. Should gallon ranges be kept when someone switches to product category and back?**
*Assumption: no, they are cleared.* **Decide: Yash.**

**Q4. What should the single table hold when the toggle is turned off on a freight that only ever had gallon rates?** It is empty today.
*Assumption: it starts empty and rates must be entered.* **Decide: Yash.**

**Q5. Should an open order whose gallons move to another range tell anyone?**
*Assumption: no alert; the change is in the order's History.* **Decide: Akshay.**

**Q6. Should the first range always start at 0?** The ticket says yes. The design starts it at 0 but lets it be changed.
*Assumption: it can be changed, and gallons below it are quoted.* **Decide: Yash.**

## 11. What differs from the ticket, and why

| Ticket | This design | Why |
|---|---|---|
| A third option, "Different table per gallon range" | A toggle under One rate for everything | Product category will get the same toggle later. A third option would need reworking then. |
| Last range must be "No limit" | The last range can have an end | Loads past it are quoted, the same way miles past the last mileage range are |
| Ranges must start at 0 | Starts at 0, but can be changed (Q6) | Start and end are both typed on every range |
| 0–500, then 500–1,000 | 0–500, then 501–1,000 | Matches the mileage ranges on the same screen, and leaves no doubt where 500 falls |
| Block save with a message such as "Gallons 500–600 aren't covered" | Neighbouring ranges move together; an invalid range stays open in red and does not save | A gap can't be made, so there is nothing to explain |
| Preview where the user enters gallons and miles (nice to have) | The preview shows the open tab's rates | Reuses the preview that is already there |
| Not mentioned | Generate gallon ranges; a new range copies the first range's mileage table | Saves entering the same miles for every range |

**Same as the ticket:** order total gallons, one rate for the whole drop, estimate then final, reconciliation, net or gross, header fee.
