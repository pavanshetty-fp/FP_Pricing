# Proposed rule: several names are a count, never a cut-off line

**From:** Yash (Pricing), 2026-12-22 · **For:** Pavan, to make it the FPDS default
**Status:** proposal. Pricing uses it today; no locked rule file was changed.

## The rule

In a table cell that can hold several names (products, ship-tos, assets, taxes, locations, recipients):

1. **One name prints as itself.** "Diesel Dyed Transport".
2. **Two or more print the count.** "2 products", never "ULSD #2 Clear, Diesel Dye…".
3. **Pressing the count opens the full list** on the shared `BreakdownCard`; the press does not open the row. Ship-tos open the shared ship-tos side sheet, with addresses.
4. **Everything prints its own words.** "All products", "All ship-tos".
5. Search, filters and export still use the names.

## How it sits with today's rules

- UX-50 already opens `BreakdownCard` when the whole cell is a figure. This makes the figure the default for several names.
- UX-50 and `molecule.overflow-chip` also allow the first name with "+N". **Question for Pavan:** should the count replace "+N" in lists everywhere, or only in Pricing?

## Where it is used

Contracts list, contract priority, preferred contracts, selection rules list, Tax exemption, Freight origin groups, Price notice holds and sent notices. Component: `prototypes/unified-view/pricing/CountList.tsx`.
