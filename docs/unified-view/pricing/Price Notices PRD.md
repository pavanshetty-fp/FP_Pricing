# PRD: Price notices (Phase 1)

**Owner:** Yash · **Area:** Pricing › Price notices · **Status:** Draft for review, Dec 23, 2026 · **Ticket:** [ClickUp 86eyehu48](https://app.clickup.com/t/86eyehu48) · **Feature flag:** `pricing-price-notices` (suggested name), needs the Pricing module on

**Mock:** [Unified View v36](https://fp-mockups.vercel.app/m/pricing-unified-view/v36), Pricing › Price notices
**Branch:** [price-notice](https://github.com/pavanshetty-fp/FP_Pricing/tree/price-notice), `prototypes/unified-view/pricing/`

Where this PRD and the ticket differ, this PRD wins. Section 11 lists each difference and why.

## 1. Problem

Customers' pricing teams email the day's fuel prices to their own customers every day, mostly by hand or from a system that sends once a day. When a price moves later in the day, the email is resent by hand or not at all, and the customer disputes the delivered price. FleetPanda can calculate the price but can't send it on a schedule.

Raised by:

- **Delta360** ([Price Notices discovery and next steps, Oct 28, 2026](https://app.avoma.com/meetings/96d772b0-120e-4ccc-b530-9ab0d4e3ee28)): their current system runs once a day. They need several send times, settings per ship-to, and freight left out, rolled in or listed.
- **Fuel Drop** ([Pricing Discussion – Session 2, Jul 29, 2026](https://app.avoma.com/meetings/858508f3-6e6e-439c-b60b-66d4cf0f6dbb) and [Session 3, Aug 5, 2026](https://app.avoma.com/meetings/83be7a6d-efa4-4d3d-ab7b-2ae92b5a0b57)): need holds when supply is short, a recap of what was held, and order requests that reach the right salesperson.
- **Sapp Bros** ([Pricing Module & Route Builder Discussion, May 26, 2026](https://app.avoma.com/meetings/62dfbc65-d408-4c0c-9fcc-b3991ea5b39e)): nightly notices to about 300–500 customers, with rules for who gets one.
- **Parks Fuels** ([ClickUp z97h2mpx53](https://app.clickup.com/t/z97h2mpx53)): sent by hand to every customer, and prices can change several times a day.

## 2. Goal

Send each customer the right price, for a realistic load, at the right time without anyone building the email, and keep an exact, auditable record of every price sent, held or left out.

## 3. Scope

**In scope (Phase 1)**

- Notice rules: who gets a notice, for which products, when, at what quantity, in which format
- Email templates and quantity templates
- Recipients per customer or ship-to, and a sales rep per ship-to
- Scheduled sends, Send now, and holds with approval
- Sent notices kept exactly as sent, with delivery status and retry
- A dashboard for today's sends

**Out of scope (Phase 1)**

- Editing a price for one email. A hand-set price is a quote.
- Sending by itself when a price changes
- Turning a reply or a click into an order in FleetPanda
- SMS, customer portal delivery, and PDF or CSV attachments
- Notices without a customer, such as regional prices for a sales team

## 4. Placement in the existing flow

**Current Pricing menu:** no Price notices entry.
**New:** **Price notices** in the Pricing menu, opening its own pages the way Pricing setup does:

**Dashboard · Notice rules · Email templates · Quantity templates · Recipients · Sent notices · Holds**

Why this order: the dashboard answers "did today go out?". Then comes setup, in the order it is needed: the rule, the two templates it picks, and who receives it. The record and the exceptions come last.

**Order inside a notice rule:** Details · Scope · When to send · Exclude holidays · Quantity template · Email template · History. It runs from who, to when, to what the email says.

**Supporting placements**

- Notice rule, right side: **Preview** card with the real email, arrows (‹ 1 of 22 ›) and expand. The full preview has the same arrows.
- Template sheets, right side: **Used by**, the rules that use it. Email templates also show a preview.
- Pricing Activity feed: entries from section 7.

## 5. UX

### 5.1 Notice rule

A side sheet that autosaves. A new rule is made with **Create notice rule**. An existing rule's footer action is **Send now**.

| Field | Rule |
|---|---|
| Name | Required |
| Scope | At least one customer. See 5.2. |
| When to send | At least one row with days and a time. See 5.3. |
| Exclude holidays | Multi-select shown as chips. Applies to every row. Thanksgiving Day and Christmas Day to start. |
| Quantity template | A template, or Custom. See 5.5. |
| Email template | A template, or Custom. See 5.6. |

**List columns:** Notice rule (name and code), Customers, Ship-tos, Products, Sends, Recipients, Next send, Quantity template, Email template, Status.
**Row menu:** Edit, Preview email, History, Send now, Duplicate, Deactivate or Activate.
**Empty state:** the list's standard empty state with Create notice rule.

### 5.2 Scope

One row per customer. **+** opens a checklist of customers, and each one ticked becomes a row. Customers already in the table show ticked and locked.

| Column | Rule |
|---|---|
| Customer | Required |
| Ship-tos | All ship-tos, or picked ones. Always shown with the address. |
| Pricing source | First party (default) or 3PL. Never both in one row. |
| Product categories | All, or picked |
| Products | All in the picked categories, or picked |
| Sales reps | A count that opens the rep for each ship-to |
| Recipients | A count that opens who receives each ship-to |

| Case | Result |
|---|---|
| All ship-tos | Ship-tos added later are included |
| Picked ship-tos | Ship-tos added later are not included |
| All products, or all in a category | Products added later are included |
| Picked products | Products added later are not included |
| A customer has first-party and 3PL prices | Two rules, one per source (Q7) |
| Ship-to has no pricing in the chosen source | No line is sent. It is logged as "No pricing set up". |
| Ship-to has no recipient | The rule still saves. The ship-to shows as missing a recipient. |

### 5.3 When to send

Each row is a set of days and its own send times. **+** adds a row.

| Days | Behaviour |
|---|---|
| Weekdays, Weekends or All days | Sets those days |
| Custom days | Opens the list of days with none ticked |
| A day already used in another row | Can't be picked again |

| Times | Behaviour |
|---|---|
| Add a time | Half-hour list, or type any time |
| Several times | Allowed. Each one is its own send. |
| Same time twice | Not added twice |
| No time in a row | "Add a send time". The rule can't be created. |

Times are in each **ship-to's local time**.

### 5.4 Quantity templates

A quantity template says which load to price: how many gallons of each product. This matters because freight, shortfall fees and per-delivery fees change with the load and the distance.

| Field | Rule |
|---|---|
| Name | Required. A name already in use gets "(2)". |
| Product category | Required. **+** opens a checklist, and each category ticked becomes a row. |
| Products | Required. All in the category, or picked. |
| Quantity | Required, above 0, gallons |

| Case | Result |
|---|---|
| A row has all of a category | The category isn't offered again |
| A row has some products of a category | The category is offered again, with only the products left |
| All products are taken | The category isn't offered again |
| A category gains a product later | A row with all products includes it. A row with picked products doesn't. |

**List columns:** Template, Product categories, Quantity, Used by, Updated.

### 5.5 Quantity in a notice rule

| Choice | What shows |
|---|---|
| A template | Its rows, read only, plus one editable row: **Other product categories** |
| Custom | One quantity (required), used for every product |

**Other product categories** covers products in the rule's scope that the template has no row for.

| Case | Result |
|---|---|
| Template covers every product in scope | The row doesn't show |
| Some products are not covered | The row shows with 1,000 gal, which can be changed for this rule. |
| Row name or product count pressed | Lists the categories or products it covers |
| Its quantity is cleared | "Enter a quantity" |

A quantity template can't be edited from a rule. Edit it on its own page, or use Custom.

### 5.6 Email templates

| Field | Rule |
|---|---|
| Name | Required |
| Price artifacts | See the table below |
| Decimal places | The tenant's setting (4) unless changed |
| Subject | Text plus {Customer}, {Date} and {Ship-to}. Typing { lists them. Each can be used once. |
| Logo | Optional upload. Can be replaced or removed. |
| Disclaimers | Free text, one per line, at the bottom of the email |

**Price artifacts** is a table: **Show** (checkbox), **Artifact**, **Price display**.

| Artifact | Price display options |
|---|---|
| Margin, Freight, Adders | Include in base price · Show separately |
| Fee, Taxes | Include in base price · Show individually · Show total |

| Choice | In the email | In "Your price" |
|---|---|---|
| Include in base price | Added into the Base price column | Counted |
| Show separately, or Show total | Its own column | Counted |
| Show individually | One column per fee or tax | Counted |
| Show unticked | Nowhere | **Not counted** |

When Show is unticked, its options stay visible but disabled. Leaving an artifact out lowers "Your price", so the tenant should say so in the disclaimers, for example "Taxes not included".

**Choosing one in a rule**

| Choice | Result |
|---|---|
| A template | Used as it is. Later edits to that template apply from the next send. |
| Custom | Starts with fresh fields and an editable name |
| A template, then edited in the rule | Becomes a copy named "Standard · Dec 23, 2026". The name can be changed. The original doesn't change. |

Copies are listed in Email templates and can be used by other rules.

**List columns:** Template, Margin, Fee, Taxes, Freight, Adders, Decimals, Used by, Updated. An unticked artifact reads "Not shown".

### 5.7 Recipients

| Field | Rule |
|---|---|
| Customer | Required |
| Ship-to | Blank means customer level: every ship-to in the rule |
| Name, Email | Required. The email must be valid. |
| Phone | Optional |

| Set up as | They receive |
|---|---|
| Customer level | One email with a section per ship-to |
| One or more ship-tos | One email with only those ship-tos |
| Both, with the same address | One email with all of them |
| No one for a ship-to | Nothing is sent. The log shows **No recipient**. |

A banner lists ship-tos in active rules with no recipient, each with **Add recipient**.

**Sales rep:** the ship-to's own rep if one is set, otherwise the customer's salesperson.

### 5.8 The email

Header with the logo, tenant name and date. Then one section per ship-to, with name and address:

| Part | Content |
|---|---|
| Product | Name, and under it "Based on 1,000 gal" |
| Base price | $/gal, including anything set to Include in base price |
| Other columns | As set in the template |
| Your price | $/gal |
| Order block | "To order at this price", the sales rep's name and phone, and **Place an order** (Q6) |

Disclaimers close the email.

| Case | The email says |
|---|---|
| Freight has no rate for that load | "Quoted on order". The amount is not in Your price (Q2). |
| 3PL fees, taxes or freight passed through | "Billed on order". The amount is not in Your price. |

### 5.9 Holds

A hold keeps prices out of notices until a person decides.

| Field | Rule |
|---|---|
| Rate types, Markets, Products | Each one is All or picked. A price is held when it matches all three. |
| Lasts | Until the next price update, or until removed |
| Reason | Required |

Creating a hold says how many ship-tos it holds. **List columns:** Hold, Reason, Lasts, Ship-tos, Held today, Added, Status.

### 5.10 Send now

Send now, and approving a hold, always confirm first. The dialog says how many emails, ship-tos and prices will go out, how many prices changed since the last send, and how many are held, skipped or have no recipient.

### 5.11 Sent notices and dashboard

**Sent notices** has one row per email: Sent, Customer, Ship-tos, To, Notice rule, Trigger (Scheduled, Send now, Hold approved), Status. It filters by day, customer, ship-to, rule, status and trigger. Opening a row shows the email exactly as it was sent.

**Dashboard:** Notices sent today, Ship-tos notified today, Held today, Next send. Below them, today's sends with their time, rule, trigger, ship-tos, emails and status. Opening a send shows its emails and a **Left out** table with the reason for each line. A banner lists what needs action: no recipient, emails not sent, lines skipped, lines held.

### 5.12 Actions by status

| Item | Status | Edit | Other actions |
|---|---|---|---|
| Notice rule | Active | Yes, applies from the next send | Send now, Duplicate, Deactivate |
| Notice rule | Inactive | Yes | Activate, Duplicate. Nothing is sent. |
| Hold | Active | No. Remove it and add a new one. | Approve (sends now), Remove (sends nothing) |
| Hold | Approved or Removed | No | None, kept as a record |
| Email | Delivered | No | View |
| Email | Failed | No | View, Retry |
| Email | No recipient | No | View. Add a recipient for the next send. |

Once an email has gone out it can't be changed or deleted, only followed by a newer one.

### 5.13 Design system rule

The UI must follow the FP design system (FP-DS-2026) and reuse its layouts and components: lists, side sheets, tables, multi-selects, dialogs, banners and status pills. **If something needed is missing, don't invent it. Stop, bring Yash options, and build only what is agreed.**

**Not settled yet:**

- Price artifacts has two versions behind an A/B switch: tabs (A) and radio buttons (B). Build one, without the switch (Q10).
- Whether the design system's rules apply to the customer's email itself. To confirm with Pavan.

## 6. Logic

**Price**

1. **The price is always the engine's.** It is calculated at the moment of sending, and nobody can edit it.
2. **Base price** comes from the rate type and market. The quantity never changes it.
3. **Your price** = base price + every artifact with Show ticked. Discounts are already taken off the margin (Q9).
4. **Everything is per gallon.** Amounts charged per delivery are divided by the quantity.

**Quantity and freight distance**

5. **Quantity used for a product:** the template row that covers it, otherwise the rule's Other product categories row. With Custom, the rule's own quantity.
6. **Where the miles start:** the freight's own starting point when its setup names one (its benchmark terminal, hub or contract origin) (Q1). When the freight goes by the actual terminal, which isn't known before an order, the miles start from the **market address**: the address of the market on that ship-to and product's price.
7. **This is backend only.** Nobody picks a starting point in a quantity template or a notice rule, and no screen, warning or email shows the market address. If the market has no address, freight is "Quoted on order".
8. **Freight** uses the rate for those gallons and road miles from that starting point to the ship-to. Outside every range it is quoted, never $0.
9. **Shortfall fee:** when the quantity is under the freight's minimum, the fee is spread over the gallons and included in Freight.
10. **Fees:** per-gallon and per-delivery fees count, and so do fees by quantity or distance range. Fees that need facts from the delivery (hours, assets, manual review) are left out.

**Worked example.** Base $2.90, margin $0.20, taxes $0.30, delivery fee $50. Freight is $0.18/gal up to 500 gal and $0.12/gal from 501 to 1,000 gal. The minimum is 800 gal, with a shortfall fee of $0.10 for each gallon short.

| | 1,000 gal | 500 gal |
|---|---|---|
| Base + margin + taxes | $3.40 | $3.40 |
| Delivery fee | $50 ÷ 1,000 = $0.05 | $50 ÷ 500 = $0.10 |
| Freight rate | $0.12 | $0.18 |
| Shortfall | None | 300 × $0.10 ÷ 500 = $0.06 |
| **Your price** | **$3.57** | **$3.74** |

**Lines left out**

11. A line without a valid price is **left out and logged**. It is never sent blank, as zero, or with an old price.

| Reason logged | When |
|---|---|
| Held | An active hold matches it |
| No pricing set up | The ship-to has no pricing for that product and source |
| No base price today | No base price is in effect at send time |
| Base price not updated today | The latest base price is from an earlier day |
| Vendor pricing, no base price | The price comes from the vendor at order time |

12. An email with no lines left is not sent. A customer whose lines are all on Vendor pricing gets no email. *(Decided: Yash and Akshay, 2026-12-24.)*
    - **Pass-through on any other rate type is still sent.** The base price is known, so the line goes out and the passed-through fees, tax or freight say "Billed on order". *(Decided: Yash, 2026-12-24.)*
13. A line skipped at one send is checked again at the next one. It doesn't go out by itself in between (Q8).

**Sending**

14. **Time zone.** A rule set for 6:00 PM goes out at 6:00 PM in each ship-to's local time. "Today" and holidays are also read in the ship-to's local time.
15. **One email per address.** Ship-tos in the same rule, for the same address, at the same moment share one email. A customer-level recipient with ship-tos in two time zones gets two emails.
16. **Different rules send different emails**, even to the same address.
17. **Daylight saving.** A time that doesn't exist that day goes out at the next valid minute. A time that happens twice goes out once.
18. **A missed send** (outage) goes out once when the service is back, if it is still the same day for the ship-to. Otherwise it is logged as missed.
19. **No double sends.** A rule sends at most once per ship-to and scheduled time, even if the job runs again.
20. **Send now** ignores the schedule and holidays, but not holds. The scheduled send still goes out.
21. **Changes during a send** apply from the next one.

**Holds**

22. A hold applies to scheduled sends and Send now, from the moment it is created.
23. **Until the next price update** ends the hold for a rate type and market when its next base price arrives.
24. **Approve** sends the held lines now, at the current engine price, in every active rule that covers them, then ends the hold. A line that another hold also covers stays held.
25. **Remove** ends the hold and sends nothing. Its lines return at the next send.

**Delivery and record**

26. **Failed** means the mail server rejected or bounced the email. **Retry** sends the same email again with the same prices, one email at a time.
27. **The sent email is stored whole:** the rendered email, its lines, quantities, freight starting points, template, recipients and sales rep. Later changes never alter it.
28. A notice doesn't lock or change any order's price.

**When something it depends on changes**

29. Customer or ship-to deactivated: left out from the next send. Its past emails stay.
30. Product deactivated: left out from the next send.
31. Market address changed: used from the next send. Past emails don't change.
32. A template can't be deleted while a rule uses it.
33. A tenant only ever sees and sends to its own customers.

## 7. Logging and audit

Every entry has who, when, and before → after, and **names the item**: the rule and its code, the template, the hold or the recipient. One editing session makes one entry. A change that was put back makes none, and a swap is one change rather than a remove and an add.

| Event | History (on the item) | Activity feed |
|---|---|---|
| Rule created, edited, activated or deactivated | "When to send · Weekdays: 6:00 PM → 6:00 PM, 8:30 PM" | Same, with name and code. Impact: "Affects 45 ship-tos". |
| Customer, ship-to or product added or removed | Names what changed, with a count when there are many | Same |
| Email template edited | "Freight: Include in base price → Show separately" | Same. Impact: "Used by 6 notice rules". |
| Quantity template edited | "Diesel: 1,000 gal → 2,500 gal · Pasadena" | Same. Impact: "Used by 3 notice rules". |
| Recipient or sales rep changed | On the rule: old and new name and address | Same |
| Hold created, approved or removed | On the hold: scope and reason | Same. Impact: "200 ship-tos held" or "45 emails sent". |
| Send now | On the rule: who, and the counts sent, held and skipped | Same, with a link to the send |
| Retry | On the email: who and when | Same |
| Scheduled send | — | System: "PN-1002 · 42 emails sent, 2 lines held, 1 failed", with a link |
| Hold ended by a price update | On the hold | System entry naming the hold |

Email templates, quantity templates and recipients need a History card too. The mock shows one only on the notice rule.

Known bugs to avoid: entries that don't name their item ([ClickUp z97h2mpg01](https://app.clickup.com/t/z97h2mpg01)) and needless remove and add pairs ([ClickUp 86exut2am](https://app.clickup.com/t/86exut2am)).

## 8. Data model (suggested)

```
notice_rules
  id, code                -- PN-####
  name, active
  email_template_id
  quantity_template_id    -- null = Custom
  quantity_gallons        -- Custom, or Other product categories
  excluded_holidays

notice_rule_scopes        -- one per customer
  notice_rule_id, customer_id
  pricing_source          -- first_party | third_party
  shipto_ids              -- null = all, including new ones
  category_ids, product_ids   -- null = all

notice_rule_schedules
  notice_rule_id, days, times      -- ship-to local time

notice_email_templates
  name, is_default, artifacts      -- per artifact: hidden | include | separate | individual | total
  decimals, subject, logo_url, disclaimers

notice_quantity_templates
  name
notice_quantity_template_rows
  quantity_template_id, category_id
  product_ids             -- null = all in the category
  gallons

notice_recipients
  customer_id, shipto_id  -- null shipto = customer level
  name, email, phone

notice_shipto_reps
  shipto_id, name, email, phone

notice_holds
  rate_type_ids, market_ids, product_ids   -- empty = all
  lasts                   -- next_update | removed
  reason, ended_at, ended_by, end_type     -- approved | removed | price_update

notice_sends
  notice_rule_id, scheduled_for, sent_at
  trigger                 -- scheduled | send_now | hold_approved
notice_emails
  send_id, customer_id, to_addresses, subject
  rendered_html, snapshot -- lines, quantities, freight start, template, rep
  status                  -- delivered | failed | no_recipient
  failure_reason
notice_left_out_lines
  send_id, shipto_id, product_id, reason, hold_id
```

Setup tables also have `created_by`, `updated_by`, `created_at`, `updated_at` and `deleted_at`. A hold's status is derived. Sends and emails are never updated, except an email's delivery status and retries. Changes write to `pricing_activity_logs`.

## 9. Acceptance criteria

**Placement and lists**
- [ ] Price notices is in the Pricing menu with the seven pages in the order of section 4, behind the flag
- [ ] Each list has the columns, filters and row actions in section 5

**Notice rule**
- [ ] A rule can't be created without a name, a customer, days, a send time, a quantity and a template name (when Custom)
- [ ] Edits autosave, and closing the sheet right after an edit keeps it
- [ ] + on Scope adds one row per customer ticked, and a customer can't be added twice
- [ ] Every case in 5.2 behaves as listed, including ship-tos and products added later
- [ ] A day can be in only one When to send row, and Custom days starts with none ticked
- [ ] Nothing is sent on an excluded holiday
- [ ] The preview shows the real email for the rule as it is now, and the arrows work in both sizes
- [ ] An inactive rule sends nothing, and Send now is disabled

**Quantity**
- [ ] A fully covered category isn't offered again, and a partly covered one offers only the products left
- [ ] A quantity template is read only inside a rule
- [ ] Products without a row use Other product categories, 1,000 gal to start
- [ ] Freight set to the actual terminal is priced from the market address, and one rule covers ship-tos in different markets
- [ ] The market address and the freight's starting point show nowhere in templates, rules or emails
- [ ] A market without an address gives "Quoted on order"
- [ ] The worked example gives $3.57 at 1,000 gal and $3.74 at 500 gal
- [ ] Changing the quantity never changes the base price
- [ ] Each product in the email states its gallons

**Email template**
- [ ] Every row of the Price display table in 5.6 gives the listed columns and total
- [ ] An unticked artifact is left out of the email and of Your price, and its options are disabled
- [ ] Editing a template inside a rule makes a dated copy and never changes the original
- [ ] Editing a template on its own page applies to its rules from the next send
- [ ] Each subject variable can be used once and is filled in the sent email

**Sending**
- [ ] Emails go out at the set time in each ship-to's local time
- [ ] An address gets one email per rule and moment, with a section per ship-to
- [ ] Each reason in rule 11 leaves the line out and shows in Left out
- [ ] No email has a blank, zero or old price, and an email with no lines isn't sent
- [ ] A job that runs twice doesn't send twice
- [ ] Missed sends and daylight saving behave as in rules 17 and 18
- [ ] Send now confirms first, with correct counts

**Holds**
- [ ] A hold covers every matching ship-to without picking them one by one
- [ ] Approve sends the held lines now at the current price, and Remove sends nothing
- [ ] A hold that lasts until the next price update ends by itself when the price arrives
- [ ] A line under two holds stays held until both end

**Record**
- [ ] A sent email opens exactly as sent after its rule, template or prices change
- [ ] Failed emails show on the dashboard, and Retry sends the same email again
- [ ] Ship-tos with no recipient show in the log and in the Recipients banner
- [ ] A sent email can't be edited or deleted
- [ ] A tenant never sees another tenant's rules, recipients or emails

**Audit and design**
- [ ] Every event in section 7 is logged, names its item, and shows before → after
- [ ] Scheduled sends and holds that end by themselves make System entries
- [ ] FP-DS-2026 components are used throughout, and anything missing was agreed with Yash before it was built

## 10. Open questions

**Settle before building**

**Q1. When the freight's setup names its own starting point (benchmark terminal, hub or contract origin), do we keep it, or always use the market address?** Keeping it matches the freight on the order.
*Decided (PM, Dec 24, 2026):* no benchmark terminal in quantity templates or notice rules; the market address is the fallback.
*Assumption: the freight's own starting point is kept, and the market address is used only when it has none.* **Decide: Akshay.**

**Q2. When freight is "Quoted on order", should Your price still be sent?** It leaves freight out, so it looks lower than what the customer will pay.
*Assumption: it is sent, with the note.* **Decide: Yash and Akshay.**

**Q3. Should the notice say when its prices take effect?** One customer asked for this, because prices sent in the evening often start at midnight or later. The design shows only the date.
*Assumption: not shown, and the price in effect at send time is used.* If notices carry tomorrow's prices, rules 1 and 11 must use the effective time instead. **Decide: Akshay.**

**Q4. Should customers on credit hold be left out?** Asked for on a customer call, with a way to release one for a time. Not in the design.
*Assumption: not in Phase 1. Leave the ship-to out of the rule.* **Decide: Akshay.**

**Q5. Is a midday send by rate type or market needed in Phase 1?** The ticket asks for it: pick a rate type or market, see the ship-tos affected, and send. The design only has Send now for one rule at a time.
*Assumption: not in Phase 1. Send now on each rule covers it.* **Decide: Akshay.**

**Can be settled during the build**

**Q6. What does Place an order open?** On a customer call we said it opens an email draft to the salesperson.
*Assumption: that, sent to the ship-to's sales rep.* **Decide: Yash.**

**Q7. Should one customer's first-party and 3PL prices share an email?**
*Assumption: no, two rules and two emails.* **Decide: Akshay.**

**Q8. If a base price arrives after the send time, should those lines go out by themselves?**
*Assumption: no, someone presses Send now.* **Decide: Akshay.**

**Q9. Should the discount and the shortfall fee have their own lines?**
*Assumption: no. The discount is inside margin and the shortfall fee is inside freight.* **Decide: Yash.**

**Q10. Which Price artifacts version, tabs (A) or radio buttons (B)?**
*Assumption: B.* **Decide: Yash.**

**Q11. Is one quantity template per rule enough?**
*Decided (PM, Dec 24, 2026):* yes. With no terminal in the template, one rule works for ship-tos in different regions.

**Q12. Do recipients come from customer contacts, or a separate list?**
*Assumption: a separate list for notices.* **Decide: Akshay.**

**Q13. Is an unsubscribe link needed?**
*Assumption: no, recipients are removed by hand.* **Decide: Akshay, with legal.**

**Q14. Who is told about failed emails and held prices?** One customer needs an end-of-day recap of held customers.
*Assumption: the dashboard only, no alert email.* **Decide: Akshay.**

**Q15. Who can approve a hold or edit a shared template?**
*Assumption: anyone who can edit pricing.* **Decide: Akshay.**

**Q16. Should a new rule stay open after it is created?**
*Assumption: it closes and returns to the list.* **Decide: Yash.**

## 11. What differs from the ticket, and why

| Ticket | This PRD | Why |
|---|---|---|
| Schedule is set per ship-to | Set on a notice rule that covers many ship-tos | One place to manage hundreds of ship-tos. A ship-to can still have its own rule. |
| Each ship-to sends once a day | Several times a day, by day of the week, with holidays | Asked for on customer calls |
| Same address and same time are combined into one email | Same, but only within one rule | Two rules can have different templates |
| Midday update by rate type or market | Send now on a rule, or approving a hold | The design sends by rule. Open as Q5. |
| Reviewer approves, or skips for today | Approve, or Remove | A hold is on a rate type and market, not on one email |
| Tax is one line or itemized | The same choice for fees too | Same need |
| No quantity | Quantity templates, 1,000 gal by default | Freight and per-delivery fees can't be shown per gallon without a load |
