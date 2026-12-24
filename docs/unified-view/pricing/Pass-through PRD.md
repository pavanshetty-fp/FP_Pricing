# PRD: 3PL Fee, Tax and Freight Pass-through (Phase 1)

**Owner:** Yash · **Area:** Pricing, 3PL · **Status:** Draft for review, 2026-12-22, freight added 2026-12-24 · **Feature flag:** `pricing-3pl-pass-through` (new; depends on 3PL pricing and `pricing-module`)
**Prototype:** `pricing` branch, Pricing › Pricing configuration › Customer or Ship-to › 3PL, and Pricing setup › Bulk rules. The 3PL order view (5.6) is not in the prototype yet.

---

## 1. Problem

When a 3PL vendor delivers, it submits its own fees, taxes and freight with the order. Today the customer is billed the fees, taxes and freight set up in Pricing, whatever the vendor charged. There is no way to bill the vendor's actual charges on to the customer, with or without a markup, so the difference is lost or worked out by hand.

**Background:** Agriland FS asked for the vendor's cost to be entered on the order and the customer's price calculated from it ([Pricing Module Discussion, Mar 12, 2026](https://app.avoma.com/meetings/c1d88b0c-ff9f-41f9-ab7a-3ca199a47711)), and reviewed the Vendor pricing flow ([3PL Biweekly Sync, Sep 9, 2026](https://app.avoma.com/meetings/1ac2e3f7-9420-49d7-90f8-01267f863f23) · [Pricing discussion, Sep 29, 2026](https://app.avoma.com/meetings/89395584-3d19-413c-93b2-5c591e3ad6c4)). That flow takes only the base price from the vendor. Pass-through extends the same idea to fees, taxes and freight. It is an internal product decision: no call was found where a customer asks for fee or tax pass-through by name.

**Related tickets:** ClickUp `86eyuc29q` (Vendor Pricing rate type), `z97h2mpfry` (vendor pricing in the Apply V2 Pricing API), `z97h2mq5vw` (3PL orders priced at creation).

## 2. Goal

Let the pricing team bill any of a vendor's fees, taxes and freight to the customer with one percentage markup each, on any 3PL pricing, with every setting change and every billed amount traceable.

### Decisions already made

| # | Decision | Date |
|---|---|---|
| D1 | **Pass-through is available on every 3PL rate type.** It does not depend on Vendor pricing: the rate type can be OPIS, contract rack, Vendor pricing or anything else. The rate type decides the base price; pass-through decides fees, taxes and freight. | 2026-12-22 |
| D2 | **Percentage markup only in Phase 1.** No $ markup. | 2026-12-22 |
| D3 | **It is a toggle, off by default.** Fees, taxes and freight each have their own. | 2026-12-22 |
| D4 | **On, it replaces our fees or taxes.** The ones set up in Pricing are not shown or billed, and no other fee can be added. | 2026-12-22 |
| D5 | **Markup on tax is allowed.** | 2026-12-22 |
| D6 | **The vendor submits an amount under any label.** We don't match it to our taxes, so our exemptions don't apply to it. | 2026-12-22 |
| D7 | **Freight has pass-through too, with the same settings as fees and taxes.** | 2026-12-24 |
| D8 | **Freight on, the vendor's freight is billed and ours is ignored, contract or standard. Freight off, contract freight always wins over standard.** | 2026-12-24 |
| D9 | **No freight from the vendor, no freight for the customer.** This holds with the toggle on or off. A vendor may put freight inside its fees, so ours is not added. | 2026-12-24 |

D1 to D4 replace the version of Dec 17, 2026, where pass-through was only on Vendor pricing, allowed $ or %, and was added on top of our own fees and taxes.

## 3. Scope

**In scope (Phase 1)**
- Pass-through toggle and markup % for fees, for taxes and for freight, on customer and ship-to 3PL pricing
- Every 3PL rate type
- Price summary, Customer and Ship-to lists, and price notices
- Bulk rules that turn pass-through on
- Vendor charges plus markup on the 3PL order, invoice and ERP sync
- History and Activity feed logging

**Out of scope (Phase 1)**
- $ markup, or a different markup per vendor, per product or per charge
- First-party pricing
- Margin pass-through
- Matching the vendor's labels to our fees, taxes or freight
- Using our own fees, taxes or freight as a fallback when the vendor submits none
- Checking that a vendor's tax amount is correct

## 4. Placement in the existing flow

**3PL pricing sheet, current order:** Details · Margin source (customer only) · Margin · Applicable taxes · Fee · Freight · Adders · Max pricing (customer only)

**New order:** the same. **Pass-through is the first row inside Applicable taxes, inside Fee and inside Freight.**

**Why here:** the toggle sits in the section it replaces, so the user sees what stops applying. A separate section for all of them, a source choice and radio cards were tried and dropped.

**Supporting placements**
- **Price summary:** the Tax, Fee and Freight rows
- **Customer and Ship-to lists:** the Tax, Fee and Freight columns; the Ship-to list also filters by it
- **Bulk rules:** a new action on Fees, Taxes and Freight
- **Price notices:** the Fee, Tax and Freight columns

## 5. UX

### 5.1 The Pass-through row

| Element | Rule |
|---|---|
| Row | Full width and tinted, at the top of the section. Label on the left, toggle on the right. |
| Default | Off |
| Info icon | Beside the "Pass-through" label. Opens on click. |
| Markup | Opens under the row when the toggle is on. |

| Field | Rule |
|---|---|
| Markup | Percentage, decimals allowed, never negative. Blank means 0%. 0% bills the vendor's amount as it is. One markup covers every line the vendor submits. |

The sheet autosaves, so there is no Save button.

**Info icon content** (the tax one uses Tax 1 and Tax 2; the freight one is a single line, $120.00 billed at $132.00):

> Bills the vendor's fees plus your markup, instead of the fees here.

| Fee | Vendor | Billed (+10%) |
|---|---|---|
| Delivery fee | $50.00 | $55.00 |
| Standard fee | $20.00 | $22.00 |
| **Total** | **$70.00** | **$77.00** |

### 5.2 Toggle cases

| Fees | Taxes | What the section shows | What the customer is billed |
|---|---|---|---|
| Off | Off | Our fees and our taxes | Our fees and our taxes |
| On | Off | Markup for fees; our taxes | Vendor's fees + markup; our taxes |
| Off | On | Our fees; markup for taxes | Our fees; vendor's taxes + markup |
| On | On | Markup for each | Vendor's fees and taxes, each + its markup |

**Freight** works the same way and on its own, in any combination with the four above:

| Freight | What the section shows | Vendor submits freight | Vendor submits no freight |
|---|---|---|---|
| Off | The freight that applies here | Our freight: contract if there is one, otherwise standard | No freight |
| On | Markup for freight | Vendor's freight + markup | No freight |

- **On:** the whole list below the toggle is hidden, including Review and apply and Removed fees, and nothing can be added. For freight that covers standard freight, contract freight and No freight.
- **Off again:** the list comes back as it was, including removed fees, exemptions, and added or excluded freight.
- **Our freight is the ship-to's and first party uses it too.** The freight toggle never changes it; it only stops this 3PL pricing from billing it.

### 5.3 Rate type cases

| Rate type on the 3PL pricing | Base price | Pass-through |
|---|---|---|
| Any index or posted rate type (OPIS, contract rack and so on) | From the rate type and market | Available |
| Vendor pricing | From the vendor | Available |
| Changed from one to another | Follows the new rate type | Toggles and markups stay as set |

### 5.4 Where pricing is set

| Where the ship-to's 3PL pricing comes from | Pass-through used |
|---|---|
| The customer | The customer's |
| Its own | Its own; the customer's is ignored |
| First-party record | Not offered |

### 5.5 Price summary, lists and notices

| Place | Pass-through on, markup above 0 | On, 0% or blank | Off |
|---|---|---|---|
| Price summary, Tax, Fee and Freight | Vendor + 10% | Vendor provided | $/gal, as today |
| Customer and Ship-to lists | Vendor + 10% | Vendor provided | As today |
| Ship-to list filters | "Pass-through" | "Pass-through" | Fee, tax or freight name |
| Price notice columns | Billed on order | Billed on order | As today |

The effective price leaves out passed-through fees, taxes and freight, because the amounts aren't known until the order. When a notice folds any of them into Your price, the price carries a line such as "Fees, tax and freight billed on order", so the total doesn't mislead. A notice never tells the customer the pricing is 3PL.

### 5.6 The 3PL order

| Order state | What Customer pricing shows for a passed-through fee, tax or freight |
|---|---|
| Vendor hasn't submitted | "Waiting for vendor", no amount, left out of the total |
| Vendor submitted one or more charges | One line per charge with the vendor's label: vendor amount, markup %, billed amount |
| Vendor submitted none | Nothing billed, and the order is flagged "No vendor fees submitted", "No vendor taxes submitted" or "No vendor freight submitted" for review |
| Freight not passed through, vendor submitted freight | Our freight line, contract first |
| Freight not passed through, vendor submitted no freight | No freight line |
| Order completed and synced | Locked |

- Add fee is not offered while fees are passed through, and our freight can't be picked or its rate changed while freight is.
- Vendor amounts and the markup are internal. The customer sees only the billed amount, on the ticket, invoice and portal.

### 5.7 Bulk rules

- Pricing source is the first condition of a new rule, First party by default, followed by Customer and Ship-to.
- When Pricing source is 3PL, **Fees**, **Taxes** and **Freight** offer one more action, **Pass-through (%)**. Its value is the markup; blank is 0%.

| Case | Result |
|---|---|
| Pricing source is First party | Pass-through (%) is not offered |
| Source changed from 3PL to First party | The pass-through change is cleared |
| Pass-through (%) picked for Fees | No other Fees change in the same rule |
| Freight, Assign standard | Stands alone in the rule, as today: it is written on the ship-to |
| Freight, Pass-through (%) | Can sit beside other changes: it is written on the 3PL pricing |
| Rule assigns a standard freight to pricing whose freight is passed through | Skipped: "Pass-through is on" |
| Rule adds, replaces or removes our fees or taxes on pricing that is already passed through | That part is not applied. With no other change, the record is skipped: "Pass-through is on" |
| Match is Any (OR) | Pricing source must still match; "any" covers the other conditions |

### 5.8 Actions by state

| | Toggle on or off, change markup | Effect |
|---|---|---|
| New orders | Yes | New setting applies |
| Open orders, not locked | Yes | Repriced with the new setting |
| Locked, invoiced or synced orders | No | Never change |

Once an order is billed, a later pricing change can't rewrite it.

### 5.9 Design system rule

The UI must follow the FP design system (FP-DS-2026) and reuse its layouts and components: side sheet sections, toggle row, field with a % suffix, info popover, tables and status chips. **If something needed is missing, don't invent it. Stop, bring Yash options, and build only what is agreed.**

**To raise up front:** how the order shows the vendor amount, markup and billed amount on one line, and the "No vendor fees submitted" flag.

## 6. Logic

1. **When it applies.** The order is fulfilled by a 3PL vendor and its 3PL pricing has pass-through on for fees, taxes or freight. Each is checked separately.
2. **Rate type is not a condition.** Never check the rate type before applying pass-through.
3. **Which setting is used.** The ship-to's own 3PL pricing if it has one, otherwise the customer's.
4. **What is passed through.** Every fee or tax line the vendor submits, at product level and at order level. A conditional tax counts as a tax. Freight is what the vendor submits in the freight field.
5. **Calculation, per line.** Billed = vendor amount × (1 + markup ÷ 100), rounded to the cent. The total is the sum of the rounded lines.
6. **Replacement.** With fees on, no fee from Fee setup is applied. With taxes on, no tax from Tax setup is applied and exemptions are not checked. With freight on, no freight of ours is applied, neither standard nor contract.
7. **No double markup.** Margin is never applied to a passed-through fee, tax or freight.
8. **Margin, adders and discounts** are calculated as they are today, and so is freight when it is not passed through and the vendor submitted freight. Contract freight then wins over standard freight.
9. **Which vendor amount counts.** The amount submitted at completion. If the vendor quoted earlier, the quote is only an estimate.
10. **Vendor corrects its amount.** An unlocked order is recalculated. A locked order is not.
11. **Vendor reassigned.** The previous vendor's charges are dropped; the new vendor's are used.
12. **No charge submitted, passed through.** Bill nothing, flag the order, and never fall back to our own fees, taxes or freight. A vendor who submits $0.00 has submitted: bill $0.00, no flag.
13. **Vendor form.** When a tenant hides the vendor's Tax, Fees or Freight field, the vendor can't submit them. Warn the user before turning on pass-through for a hidden field. With the Freight field hidden, no 3PL order of that tenant is billed freight, whatever the toggle says (see Q13).
14. **Stored on the order.** Vendor charge reference, vendor label, vendor amount, markup %, billed amount, and the pricing record it came from. The order keeps the markup it used.
15. **Our tax on a passed-through fee or freight.** With taxes off, a tax of ours that includes fees or freight in its base uses the billed amount (see Q2).
16. **ERP sync.** One customer invoice line per charge, at the billed amount. The vendor's bill keeps the vendor's amount.
17. **No vendor freight, no freight.** On a 3PL order our freight is billed only when the vendor submitted freight and freight is not passed through. If the vendor submitted none, bill no freight, even with the toggle off. This keeps freight inside a vendor's fees from being billed twice.

**Worked example.** OPIS rack average, 1,000 gal, fees and freight passed through at 10%, taxes at 0%:

| Line | Vendor | Markup | Billed |
|---|---|---|---|
| Delivery fee | $50.00 | 10% | $55.00 |
| Standard fee | $20.00 | 10% | $22.00 |
| Tax 1 | $30.00 | 0% | $30.00 |
| Tax 2 | $10.00 | 0% | $10.00 |
| Freight | $120.00 | 10% | $132.00 |
| **Total passed through** | **$230.00** | | **$249.00** |

The fuel price, margin and adders are billed as usual on top.

## 7. Logging and audit

Every entry has who, when, and before → after, and names the customer or ship-to and that it is 3PL.

| Event | History (pricing sheet) | Activity feed |
|---|---|---|
| Toggle or markup changed | "Pass-through · Fee: Vendor + 10% · Tax: Off · Freight: Off" | Same, with the customer or ship-to, marked 3PL |
| Impact of the change | — | "Affects 12 ship-tos · 8 open orders repriced", with a link |
| Bulk rule run | The change, with the rule's name | The rule, with updated, skipped and failed counts |
| Vendor submits or corrects a charge | On the order: old and new vendor and billed amounts | System entry with the order number |

Turning a toggle on logs one entry. It does not log each of our fees, taxes or freight as removed.

## 8. Data model (suggested)

```
pricing_pass_through
  id
  resource_config_id      -- the 3PL customer or ship-to pricing
  charge_type             -- fee | tax | freight   (unique with resource_config_id)
  enabled                 -- boolean, default false
  markup_percent          -- decimal(7,4), default 0, >= 0
  created_by, updated_by, created_at, updated_at, deleted_at

order_pass_through_charges
  id
  order_id, order_product_id (null for order level)
  vendor_id
  vendor_charge_id        -- the vendor's submitted line
  charge_type             -- fee | tax | freight
  vendor_label
  vendor_amount
  markup_percent          -- copied when priced
  billed_amount
  pass_through_id
  created_at, updated_at
```

Our own fee, tax and freight assignments are not touched when a toggle is on, so turning it off restores them. Setting changes write to `pricing_activity_logs`.

## 9. Acceptance criteria

**Pricing sheet**
- [ ] Applicable taxes, Fee and Freight on a 3PL sheet each start with a Pass-through row, off by default
- [ ] The row shows on every 3PL rate type, Vendor pricing or not, and never on first party
- [ ] Changing the rate type keeps the toggles and markups
- [ ] On: our list is hidden, nothing can be added, and Markup shows
- [ ] Off again: our fees, taxes, freight, removed fees and exemptions are back as they were
- [ ] Turning freight pass-through on or off never changes the ship-to's freight or its first-party price
- [ ] Each toggle works on its own, in every combination in 5.2
- [ ] Markup takes a percentage only, no $ and no negatives; blank is 0%
- [ ] The info icon is beside "Pass-through" and shows the example in 5.1
- [ ] Ship-tos that inherit use the customer's setting; ship-tos with their own pricing use their own

**Summary, lists and notices**
- [ ] Tax, Fee and Freight read "Vendor + 10%", or "Vendor provided" at 0%, in the summary and both lists
- [ ] The effective price leaves out what is passed through
- [ ] The Ship-to list filters by "Pass-through"
- [ ] Notices say "Billed on order" and never mention 3PL or the markup

**Bulk rules**
- [ ] A new rule starts with Pricing source (First party), Customer and Ship-to
- [ ] Pass-through (%) shows for Fees, Taxes and Freight only when Pricing source is 3PL
- [ ] Switching to First party clears it
- [ ] Every other case in 5.7 behaves as listed

**Orders and billing**
- [ ] Each vendor charge is its own line, with the markup applied and rounded per line; the worked example gives $249.00
- [ ] An index-based order and a Vendor pricing order both pass charges through
- [ ] Freight off and the vendor submits freight: our freight is billed, contract before standard
- [ ] Freight on: the vendor's freight plus markup is billed, and contract freight is ignored
- [ ] The vendor submits no freight: no freight is billed, with the toggle on or off
- [ ] No fee, tax or freight of ours is billed for a type that is passed through
- [ ] Before the vendor submits, the order says so and shows no amount
- [ ] No charges submitted: nothing is billed and the order is flagged; a submitted $0.00 is not flagged
- [ ] A vendor correction recalculates an open order and leaves a locked one alone
- [ ] Reassigning the vendor drops the old vendor's charges
- [ ] The customer sees only billed amounts on the ticket, invoice and portal
- [ ] ERP gets the billed amount for the customer and the vendor's amount for the vendor bill
- [ ] Turning on pass-through for a field hidden from vendors warns the user

**Audit and design**
- [ ] Every event in section 7 is logged and names its customer, ship-to or order
- [ ] FP-DS-2026 components are used throughout; anything missing was agreed with Yash before it was built

## 10. Open questions

**Q1.** *Decided (Yash, 2026-12-24):* if the vendor puts freight in its fees and submits no freight, the customer is billed no freight, with pass-through on or off.

**Q2. With fees or freight passed through and our taxes still on, is our tax charged on the vendor's amount plus markup?**
*Assumption: yes, the billed amount is part of the tax base wherever a tax includes fees or freight.* **Decide: Finance.**

**Q3. Which ERP item does a vendor charge map to?** The vendor can use any label, so it may not match an item in the ERP.
*Assumption: one ERP item each for passed-through fees, taxes and freight, with the vendor's label as the description.* **Decide: Integrations.**

**Q4. How does pass-through work with a contract that has its own fees or taxes?** (Freight is settled in Q12.)
*Assumption: contract terms win on contract gallons; pass-through applies to the rest.* **Decide: PM.**

**Q5. What if the vendor submits one all-in price with no separate fees, taxes or freight?**
*Assumption: nothing is passed through, and the order is flagged like any other with none submitted.* **Decide: 3PL team.**

**Q6. Can someone change a passed-through line on the order?**
*Assumption: no. They correct the vendor's amount and the billed amount follows.* **Decide: Akshay.**

**Q7. Should a bulk rule be able to turn pass-through off?**
*Assumption: not in Phase 1; it is turned off on each record.* **Decide: Yash.**

**Q8.** *Decided (Yash, 2026-12-22):* pass-through works with any 3PL rate type.

**Q9.** *Decided (Yash, 2026-12-22):* markup on tax is allowed, and our exemptions don't apply to a vendor's tax.

**Q10.** *Decided (Yash, 2026-12-22):* no other fees while fees are passed through, and no fallback to our own when the vendor submits none.

**Q11.** *Decided (Yash, 2026-12-24):* freight has the same pass-through settings as fees and taxes.

**Q12.** *Decided (Yash, 2026-12-24):* freight pass-through ignores our contract and standard freight. Without pass-through, contract freight always wins.

**Q13. Does a vendor's freight of $0.00, or a hidden Freight field, count as "not submitted"?** With freight off, it decides whether our freight is billed.
*Assumption: $0.00 counts as submitted, so our freight is billed; a blank or hidden field does not, so no freight is billed.* **Decide: Yash and the 3PL team.**
