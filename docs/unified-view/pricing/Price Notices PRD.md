# PRD: Price notices (Phase 1)

**Owner:** Yash · **Area:** Pricing › Price notices · **Status:** Draft for review, updated Dec 24, 2026 · **Ticket:** [ClickUp 86eyehu48](https://app.clickup.com/t/86eyehu48) · **Feature flag:** `pricing-price-notices` (suggested name), needs the Pricing module on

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
- One recipient and one sales rep per ship-to, both set in Dispatch
- A new **Will receive Price Notice** checkbox on the POC details in Dispatch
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
- Template sheets, right side: **Used by**, the rules that use it. Email templates also show a preview: one sample email for one ship-to, with no arrows, because a template has no customers. That preview leaves out **To** and the "To order at this price" block. The preview in a notice rule keeps both.
- Dispatch, POC details: a new checkbox, **Will receive Price Notice**, beside **Email delivery/extraction ticket**. See 5.7.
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

Each row is a customer, some of its ship-tos, and what they are sent. **+** opens a checklist of customers, and each one ticked becomes a row. There is no "All customers" option in Phase 1.

**A customer can have several rows**, for example ship-tos A and B for diesel, and C and D for gasoline. A ship-to can be in only one row of a rule.

| Column | Rule |
|---|---|
| Customer | Required |
| Ship-tos | Required. All ship-tos, or picked ones. Always shown with the address. |
| Pricing source | First party (default) or 3PL. Never both in one row. |
| Product categories | All, or picked |
| Products | All in the picked categories, or picked |
| Sales reps | A count that opens a read-only side sheet: each ship-to with its address, and its sales rep |
| Recipients | A count that opens a read-only side sheet: each ship-to with its address, and its recipient |

| Case | Result |
|---|---|
| All ship-tos | Ship-tos added later are included |
| Picked ship-tos | Ship-tos added later are not included |
| All products, or all in a category | Products added later are included |
| Picked products | Products added later are not included |
| A customer still has ship-tos left | It can be added again. The new row starts with no ship-tos picked. |
| A ship-to is already in another row | It stays in the list, disabled, and reads **Already selected** |
| Every ship-to of a customer is in a row, or a row has All ship-tos | The customer is disabled in the list and reads **Already selected** |
| A customer has several rows | "All ship-tos, including new ones" isn't offered. Ship-tos added later are not included. |
| A row has a customer but no ship-tos | "Select ship-tos". A new rule can't be created. In an existing rule the row isn't saved until ship-tos are picked. |
| One ship-to needs both first-party and 3PL prices | Two rules, one per source (Q7) |
| Ship-to has no pricing in the chosen source | No line is sent. It is logged as "No pricing set up". |
| Ship-to has no recipient | The rule still saves. The ship-to shows as missing a recipient. |

### 5.3 When to send

Each row is a set of days and its own send times. **+** adds a row.

| Days | Behaviour |
|---|---|
| All days | Sets all seven days |
| Custom | Opens the list of days with none ticked. A run of days reads "Mon – Fri". |
| A day already used in another row | Can't be picked again |

| Times | Behaviour |
|---|---|
| Add a time | Half-hour list only. No other times. |
| Several times | Allowed. Each one is its own send. |
| Same time twice | Not added twice |
| No time in a row | "Add a send time". The rule can't be created. |

Times are in the **tenant's configured time zone**, and the column names it: **Send times (PST)**.

**PST is only the example in the mock. The label must not be fixed.** It comes from the tenant's time zone setting: a tenant set to IST sees "Send times (IST)", and one set to EST sees "Send times (EST)".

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
| A template | Its rows, read only. Below them, a separate table: **Not in [template name]**, with one **Not configured** tag beside the title |
| Custom | One quantity (required), used for every product |

**Not in [template name]** lists the products in the rule's scope that the template has no row for. It has one row per product category, never merged into one.

| Column | Rule |
|---|---|
| Product category | The name. No tag on the rows |
| Products | How many of its products are not configured. Press to list them. |
| Default quantity | Required, gallons. Starts at 1,000 and can be changed for this rule. |

| Case | Result |
|---|---|
| Template covers every product in scope | The table doesn't show |
| A category is partly in the template | It also shows here, with only the products left |
| A default quantity is cleared | "Enter a quantity" |

A quantity template can't be edited from a rule. Edit it on its own page, or use Custom.

### 5.6 Email templates

| Field | Rule |
|---|---|
| Name | Required |
| Price artifacts | See the table below |
| Subject | Text plus {Customer}, {Date} and {Ship-to}. Typing { lists them. Each can be used once. |
| Logo | Optional upload. Can be replaced or removed. |
| Disclaimers | Free text, one per line, at the bottom of the email. Shown in the preview card too. |

**Decimal places** are not set here. Every price notice uses the tenant's decimal setting.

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

**List columns:** Template, Margin, Fee, Taxes, Freight, Adders, Used by, Updated. An unticked artifact reads "Not shown".

### 5.7 Recipients

Recipients and sales reps are **set in Dispatch and read-only in Price notices**. There are no customer-level recipients: everything is per ship-to.

**New checkbox in Dispatch**

| | |
|---|---|
| Where | POC details, beside **Email delivery/extraction ticket** |
| Label | **Will receive Price Notice** |
| Default | Off, for new and existing POCs |
| On | That POC becomes a price notice recipient |
| Off again | They stop receiving notices from the next send |

**One recipient and one sales rep per ship-to**

| Case | Result |
|---|---|
| Several POCs of a ship-to have the checkbox on | The most recently created one is the recipient |
| A ship-to has several sales reps | The most recently created one is used |
| A ship-to has no sales rep of its own | The customer's salesperson |
| One person is the recipient of several ship-tos | One email, with a section per ship-to |
| No POC of a ship-to has the checkbox on | Nothing is sent. The log shows **No recipient**. |
| None of a recipient's ship-tos has a price to send in this rule | No email to them. In the rule's Recipients side sheet, **No price to send** shows under their email. |

**Every email has exactly one recipient.**

**Recipients can outnumber emails.** The Recipients count in Scope is everyone set up on the ship-tos in scope. An email goes only to a recipient with at least one price to send. Example: 24 ship-tos with 8 recipients, but 2 recipients have ship-tos with no diesel price, so 6 emails go out. If only some of a person's ship-tos have a price, their email lists only those, and nothing is marked.

**Recipients page:** one row per person, read-only. Columns: Recipient, Customer, Ship-tos, Email, Notice rules. Recipients have no phone. Opening a row shows the person and their ship-tos with addresses. A banner lists ship-tos in active rules with no recipient.

In a notice rule, Sales reps and Recipients always open as side sheets over the rule, even when the user's page view is Full page. Recipients shows ship-to, recipient and email. Sales reps shows ship-to, sales rep, email and phone. Both have search, Filters and Group By (by person).

**Address rule:** wherever a ship-to's name shows in Price notices, its address shows under it. Several ship-tos show as a count that opens the names and addresses.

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
3. **Your price** = base price + every artifact with Show ticked. It is shown with the tenant's decimal places. Discounts are already taken off the margin (Q9).
4. **Everything is per gallon.** Amounts charged per delivery are divided by the quantity.

**Quantity and freight distance**

5. **Quantity used for a product:** the template row that covers it, otherwise the rule's default quantity for that product category. With Custom, the rule's own quantity.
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

14. **Time zone.** Send times, "today" and holidays are read in the tenant's configured time zone, for every ship-to. A rule set for 6:00 PM by a tenant on EST goes out at 6:00 PM EST everywhere. If the tenant's time zone changes, the times keep their clock value and use the new zone from the next send.
15. **One email per recipient.** A recipient's ship-tos in the same rule and customer share one email, even when they sit in different scope rows. Recipients are read from Dispatch at send time.
16. **Different rules send different emails**, even to the same address.
17. **Daylight saving.** A time that doesn't exist that day goes out at the next valid minute. A time that happens twice goes out once.
18. **A missed send** (outage) goes out once when the service is back, if it is still the same day in the tenant's time zone. Otherwise it is logged as missed.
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
30. Product deactivated: left out from the next send. A POC or sales rep removed in Dispatch: the next most recently created one is used from the next send.
31. Market address changed: used from the next send. Past emails don't change.
32. A template can't be deleted while a rule uses it.
33. A tenant only ever sees and sends to its own customers.

## 7. Logging and audit

Every entry has who, when, and before → after, and **names the item**: the rule and its code, the template, the hold or the recipient. One editing session makes one entry. A change that was put back makes none, and a swap is one change rather than a remove and an add.

| Event | History (on the item) | Activity feed |
|---|---|---|
| Rule created, edited, activated or deactivated | "When to send · All days: 6:00 PM → 6:00 PM, 8:30 PM" | Same, with name and code. Impact: "Affects 45 ship-tos". |
| Customer, ship-to or product added or removed | Names what changed, with a count when there are many | Same |
| Email template edited | "Freight: Include in base price → Show separately" | Same. Impact: "Used by 6 notice rules". |
| Quantity template edited | "Diesel: 1,000 gal → 2,500 gal" | Same. Impact: "Used by 3 notice rules". |
| Will receive Price Notice turned on or off | On the POC in Dispatch: who and when | "Wade Pruitt now receives price notices for 4 ship-tos" |
| A ship-to's recipient or sales rep changes | — | Old and new name and email, with the ship-to |
| Hold created, approved or removed | On the hold: scope and reason | Same. Impact: "200 ship-tos held" or "45 emails sent". |
| Send now | On the rule: who, and the counts sent, held and skipped | Same, with a link to the send |
| Retry | On the email: who and when | Same |
| Scheduled send | — | System: "PN-1002 · 42 emails sent, 2 lines held, 1 failed", with a link |
| Hold ended by a price update | On the hold | System entry naming the hold |

Email templates and quantity templates need a History card too. The mock shows one only on the notice rule.

Known bugs to avoid: entries that don't name their item ([ClickUp z97h2mpg01](https://app.clickup.com/t/z97h2mpg01)) and needless remove and add pairs ([ClickUp 86exut2am](https://app.clickup.com/t/86exut2am)).

## 8. Data model (suggested)

```
notice_rules
  id, code                -- PN-####
  name, active
  email_template_id
  quantity_template_id    -- null = Custom
  quantity_gallons        -- Custom only
  excluded_holidays

notice_rule_default_quantities   -- categories the template has no row for
  notice_rule_id, category_id, gallons    -- 1,000 when missing

notice_rule_scopes        -- a customer can have several; a ship-to is in one per rule
  notice_rule_id, customer_id
  pricing_source          -- first_party | third_party
  shipto_ids              -- null = all, including new ones
  category_ids, product_ids   -- null = all

notice_rule_schedules
  notice_rule_id, days, times      -- tenant's time zone, on the half hour

notice_email_templates
  name, is_default, artifacts      -- per artifact: hidden | include | separate | individual | total
  subject, logo_url, disclaimers   -- decimals come from the tenant's setting

notice_quantity_templates
  name
notice_quantity_template_rows
  quantity_template_id, category_id
  product_ids             -- null = all in the category
  gallons

pocs (Dispatch, existing)
  receives_price_notice   -- new, boolean, default false
  -- recipient of a ship-to = its latest created POC with this on
  -- sales reps are also read from Dispatch; no notice tables for either

notice_holds
  rate_type_ids, market_ids, product_ids   -- empty = all
  lasts                   -- next_update | removed
  reason, ended_at, ended_by, end_type     -- approved | removed | price_update

notice_sends
  notice_rule_id, scheduled_for, sent_at
  trigger                 -- scheduled | send_now | hold_approved
notice_emails
  send_id, customer_id, to_address, subject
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
- [ ] + on Scope adds one row per customer ticked, and there is no All customers option
- [ ] A customer can be added again only while it has ship-tos left, and a ship-to is never in two rows
- [ ] Ship-tos used in another row stay in the list, disabled, reading "Already selected"
- [ ] Every case in 5.2 behaves as listed, including ship-tos and products added later
- [ ] A day can be in only one When to send row. The choices are All days and Custom, and Custom starts with none ticked.
- [ ] Send times are half-hour steps only, and the header shows the tenant's own time zone (IST for an IST tenant, EST for an EST tenant)
- [ ] Nothing is sent on an excluded holiday
- [ ] The preview shows the real email for the rule as it is now, and the arrows work in both sizes
- [ ] An inactive rule sends nothing, and Send now is disabled

**Quantity**
- [ ] A fully covered category isn't offered again, and a partly covered one offers only the products left
- [ ] A quantity template is read only inside a rule
- [ ] Categories not configured in the template show in their own table, "Not in [template name]", one row each, with one Not configured tag beside the title and a required default quantity of 1,000 gal to start
- [ ] Changing one category's default changes only that category's prices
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
- [ ] The template's preview shows one sample email without arrows, To or the order block, and disclaimers show in the preview card
- [ ] The Recipients side sheet shows ship-to with address, recipient and email, with no phone; the Sales reps side sheet also shows phone
- [ ] Both side sheets can be searched, filtered and grouped by person
- [ ] Prices use the tenant's decimal places, and there is no decimals field

**Recipients and sales reps**
- [ ] Dispatch's POC details have Will receive Price Notice beside the delivery ticket checkbox, off by default
- [ ] Turning it on makes the POC a recipient, and turning it off stops notices from the next send
- [ ] Each ship-to has one recipient and one sales rep: the most recently created
- [ ] The Sales reps and Recipients side sheets and the Recipients page are read-only and show each ship-to with its address
- [ ] No recipient can be set for a whole customer
- [ ] A recipient with no price to send on any of their ship-tos gets no email and shows "No price to send" in the Recipients side sheet

**Sending**
- [ ] Emails go out at the set time in the tenant's time zone
- [ ] Each email has one recipient, with a section for each of their ship-tos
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

**Q7. Can one ship-to get first-party and 3PL prices in the same email?** Different ship-tos of a customer can already use different sources, one per scope row.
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
*Decided (PM, Dec 24, 2026):* from Dispatch. A POC with Will receive Price Notice on is a recipient. The most recently created one is used, one per ship-to.

**Q13. Is an unsubscribe link needed?**
*Assumption: no, the checkbox is turned off in Dispatch.* **Decide: Akshay, with legal.**

**Q14. Who is told about failed emails and held prices?** One customer needs an end-of-day recap of held customers.
*Assumption: the dashboard only, no alert email.* **Decide: Akshay.**

**Q15. Who can approve a hold or edit a shared template?**
*Assumption: anyone who can edit pricing.* **Decide: Akshay.**

**Q16. Should a new rule stay open after it is created?**
*Assumption: it closes and returns to the list.* **Decide: Yash.**

**Q17. A POC saved on the customer in Dispatch, not on a ship-to: what does the checkbox do?** The POC details also open from the customer's own page, and there are no customer-level recipients.
*Assumption: they receive nothing until they are a POC of a ship-to.* **Decide: Akshay and Karan.**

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
