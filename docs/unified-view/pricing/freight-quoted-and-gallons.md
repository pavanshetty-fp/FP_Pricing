# Freight: quoted price, rate edit on the order, rates by gallons

Yash, 2026-12-17. Branch `freight-quoted`.

## What is built

**Quoted price (standard freight only)**
- Freight setup › Mileage ranges: the last range's rate ends in "/gal ▾", which offers **Rate per gallon** or **Quoted**. A quoted range shows one "Quoted ▾" cell across all its rate columns, and nothing can be added after it. This also works on each gallon-range tab.
- An order is quoted when:
  - its miles land in the quoted range,
  - its miles fall past the last range,
  - or, by gallons, its gallons fall past the last gallon range.
- On the order:
  - The line shows two small fields: the rate per gallon in Rate, the line's total in Amount. Either one sets the quote.
  - A caution banner on top reads "Freight needs a quote". Its **Enter quote** scrolls to the freight line, blinks it once and puts the cursor in the field. Nothing is blocked.
- Enter or leaving a field keeps it; Escape drops an edit. A configured freight can also be picked with Change freight.

**Freight rate edited on the order**
- A pencil beside the rate edits the rate per gallon; a pencil beside the amount edits the line's total. Each product is edited on its own. The freight group (the whole order's) changes from the pencil beside the freight name.
- Once a rate or total is put in, the origin line under the rate is hidden.
- After an edit:
  - The name reads just "Freight", with no source line.
  - The label under the amount is "Manually adjusted" (the original rate and amount show on hover), or "Quoted" for a quote.
  - A reset icon sits beside the rate.
- Changing the freight group replaces any rate entered on the order.
- Changing the origin also replaces any rate entered on the order; the toast says "freight rates reset".

**Group rates by gallons**
- This is a toggle under One rate for everything (Yash, 2026-12-22; it was a third radio). Product category gets the same toggle later. Each gallon range (0–1,000 gal, 1,001–2,000 gal …) is a tab with its own mileage ranges.
- Gallon ranges chain like mileage ranges. The last one may be No limit; anything past the last range is quoted.
- **Generate gallon ranges** sets an end, an interval, and optionally a No limit range. Each new range copies the first tab's mileage ranges.
- The range is picked by the order's total gallons.

**On the lists (Yash, 2026-12-24)**
- **Group by**, two levels at most: Standard freight by Rates by, Carrier, Status. Contract by Customer, Status. Customer freight by Customer, Origin, Freight group, Carrier. The live app's Destination is left out, as a row here is a count of ship-tos.
- **Rates by** replaces Product categories on Standard freight and is new on Customer freight: "One rate", "3 gallon ranges", "3 categories". The count opens each range or category with its rate; a category with no rates says "No freight". It is also a filter on Standard freight.
- **Fold-out:** the chevron on a standard freight shows its mileage ranges, as dev does (Mileage range · Base rate · Fuel surcharge · Pump fee · Total freight rate; a fee that is off has no column). Gallon ranges and rate groups are tabs above that one table. Dev stacks one table per rate group.
- **For the developer:** Standard freight rate opens with a ready view, "Grouped by rates". A saved view remembers its Group by.
- **Ship-to:** the count sits under the rate. **Order:** the rate's hover leads with the gallon range used ("2,001–5,000 gal · 106–140 mi").

**Sample data**
- Gulf Coast standard: last range 126–150 mi is quoted.
- Texas intrastate: ranges stop at 120 mi.
- Permian basin: by category, Diesel (with Biofuels) and Gasoline.
- For the demo (2026-12-24), standard freights are spread 5 by gallons (Houston market, Austin hub, Lake Charles hub, FCOIN - Midland, Spot haul), 5 by category (Permian basin, Austin market, Houston hub, Star Transport - Houston, Louisiana parishes) and 3 at one rate.
- Houston market: by gallons, 0–2,000 / 2,001–5,000 / 5,001–8,000 gal.
- Short haul - Baton Rouge's last range is now open-ended, so it no longer makes orders quoted.
- A quoted order to open in Order well: ORD-74533 (Gulf South Utilities, Pascagoula Service Center 10). Sample order numbers can move when sample ship-tos or orders are added.

**Gallon range entry.** The pencil and bin sit on the open range's tab. The pencil turns it into one small "[start] – [end] gal" field, with the cursor in the end; a new range opens that way. Start and end are both put in. Ranges run back to back and only rise, as miles do: each starts the gallon after the last one ends, and ends past its own start. A new start moves the last range's end, a new end moves the next range's start, and a deleted range's gallons go to the next one. The field stays open with a red border until they do, and such a freight does not save. When the tabs run over, "Add gallon range" shows as just + and opens out on hover. **Generate ranges** is one menu: Gallon ranges or Mileage ranges. The Reset beside it is gone.

## Open questions

1. **Origin after a manual rate:** now an origin change replaces the entered rate, as a freight group change does. Confirm with the team.
2. **How is a quote entered (Akshay)?** Do they quote the total, the rate per gallon, or both? Both are built for now.
3. **Which gallons pick the range (Akshay)?** It is the order's total gallons for now. Products may come in later, each priced on its own gallons.
4. **Fuel surcharge and pump fee on a quoted range (Akshay):** are they quoted too, or still added on top of the quote? They show "—" for now.
5. **Edit point on the order:** the rate's own edit sits beside the price, and the group change stays order-wide in the actions. Should there instead be one edit on the freight name that holds the group and both values?
6. **Order price trace (Change log):** it has no freight at all; freight changes show only in the order's own History.
7. **Check after use:** generating gallon ranges copies the first tab's mileage ranges into every new tab.
