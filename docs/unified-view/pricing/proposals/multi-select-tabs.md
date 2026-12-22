# Proposed rule: multi-selects show what is picked (tabs)

**From:** Yash (Pricing), 2026-12-17 · **For:** Pavan, to make it the FPDS default
**Status:** proposal. Pricing uses it today; the DS's shared `TableCellMultiSelect` is unchanged.

## The rule

Every multi-select list (a table cell or a field) opens with three tabs above its options:

**All · Selected · Unselected**, each with its count.

1. **The tabs are there in every state**, even with nothing ticked (Yash, 2026-12-09; this replaces "once something is ticked").
2. **The list always opens on All, with what is picked on top** (Yash, 2026-12-22), under "Select all shown". Each group keeps the list's own order, and rows hold still while ticking (rule 3).
3. **A tab's rows hold still while it is open.** Unticking a row on Selected leaves it in place until the tab changes. The counts update at once.
4. **"Select all shown" acts on the open tab and the search together.**
5. **"All …" is one row, and it stands alone.** It is the first row ("All ship-tos, including new ones"). Ticking it clears the other ticks. It is never also listed as an option.
6. **A value taken on another row (UX-103)** is listed under All, shown ticked and disabled, and left out of the counts.
7. **Ticks are a draft.** Apply commits them. Closing without Apply changes nothing.
8. **The cell names what is picked:** one or two names, then "+N".

## Several values in one form field (added 2026-12-22)

FPDS sends several values in one field to `molecule.token-multi-select` (chips). Contract management uses this checkbox list in a field instead (Yash, 2026-12-22): a contract's fuel products, ship-tos and assets. Chips read as heavy in a narrow sheet, and the list's Selected tab already shows what is picked.

9. **A field with several values uses this list,** boxed like an input. The field shows as many names as fit, then "+N".
10. **A ship-to option always shows its address** on a line under its name. An asset option shows its ship-to, then its equipment and capacity. Search covers every line.
11. **"Add a custom value" is pinned at the bottom** (pricing artifacts, 2026-12-22), under the scrolling list, not a tick. Picking it replaces the rest and closes; its amount is typed beside the field.
12. **An option's value sits at the right edge** ("$0.1200"), its name at the left; the closed field shows the total the same way.
13. **The list hugs its options, up to 400px, then scrolls** (Yash, 2026-12-22), in place of the fixed 400px. It keeps the height it opened at while tabs and search change, so it doesn't jump.

**Needs Pavan's approval:** this departs from `molecule.token-multi-select` (03-molecules.md).

## Why

PM feedback from UAT: "we can't tell what is selected". In a long list (customers, ship-tos, counties) the picks scroll out of sight, and the old cell only gave a count.
A single-select dropdown that ticks values taken on other rows (the notice rule's Customer cell) read like a multi-select but behaved like one pick. People asked why it wasn't a multi-select.

## Where Pricing uses it

Tax setup, Tax exemptions, Tax holidays, Freight setup, Vendor pricing margins and vendors, and price-notice rule scope (customers, ship-tos, categories, products).
Contract management (2026-12-21): the contract's fuel products, specific ship-tos and specific assets, each one field (rules 9 and 10, 2026-12-22).
Built from DS parts (Popover, Command, Checkbox, Apply) in `prototypes/unified-view/pricing/SelectionTabsMultiSelect.tsx`.

## Ask

Fold this into `TableCellMultiSelect` (and the field multi-select) as the default, so every module gets it.
