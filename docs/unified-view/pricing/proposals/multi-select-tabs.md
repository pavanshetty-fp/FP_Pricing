# Proposed rule: multi-selects show what is picked (tabs)

**From:** Yash (Pricing), 2026-12-17 · **For:** Pavan, to make it the FPDS default
**Status:** proposal. Pricing uses it today; the DS's shared `TableCellMultiSelect` is unchanged.

## The rule

Every multi-select list (a table cell or a field) opens with three tabs above its options:

**All · Selected · Unselected**, each with its count.

1. **The tabs are there in every state**, even with nothing ticked (Yash, 2026-12-09; this replaces "once something is ticked").
2. **The list always opens on All.**
3. **A tab's rows hold still while it is open.** Unticking a row on Selected leaves it in place until the tab changes. The counts update at once.
4. **"Select all shown" acts on the open tab and the search together.**
5. **"All …" is one row, and it stands alone.** It is the first row ("All ship-tos, including new ones"). Ticking it clears the other ticks. It is never also listed as an option.
6. **A value taken on another row (UX-103)** is listed under All, shown ticked and disabled, and left out of the counts.
7. **Ticks are a draft.** Apply commits them. Closing without Apply changes nothing.
8. **The cell names what is picked:** one or two names, then "+N".

## Row pickers: picking makes rows (added 2026-12-21)

The same tabs apply when each pick becomes a table row (FPDS §10f "Picking several makes rows"). Example: a contract's products, ship-tos and assets.

9. **One list for the whole table.** Every row's picker lists all the table's values, ticked, and each can be unticked. Its tabs and counts work as above.
10. **Apply updates the table:** an unticked value's row goes, each new tick adds a row after this one (an empty row is filled), and a table emptied this way keeps one empty row to pick from.
11. **The cell shows its own row's value**, not the "one or two names, then +N" summary (rule 8).

Built with Pricing's `SelectionTabsMultiSelect` and a new `display` option for rule 11 (Pricing's own file; nothing shared changed).

## Why

PM feedback from UAT: "we can't tell what is selected". In a long list (customers, ship-tos, counties) the picks scroll out of sight, and the old cell only gave a count.
A single-select dropdown that ticks values taken on other rows (the notice rule's Customer cell) read like a multi-select but behaved like one pick. People asked why it wasn't a multi-select.

## Where Pricing uses it

Tax setup, Tax exemptions, Tax holidays, Freight setup, Vendor pricing margins and vendors, and price-notice rule scope (customers, ship-tos, categories, products).
Contract management (2026-12-21): the contract's fuel products, specific ship-tos and specific assets (row pickers).
Built from DS parts (Popover, Command, Checkbox, Apply) in `prototypes/unified-view/pricing/SelectionTabsMultiSelect.tsx`.

## Ask

Fold this into `TableCellMultiSelect` (and the field multi-select) as the default, so every module gets it.

Also take in the row-picker case, rules 9–11, so tables where picking makes rows (FPDS §10f) use the same list.
