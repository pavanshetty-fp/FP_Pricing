# Changelog

Every published version of the FleetPanda Design System (FPDS), newest first. The line-by-line history is the GitHub repo `pavanshetty-fp/FP-DS-2026`, branch `main`; each version names the commit it was built from.

## v1.20 — 2027-01-02

Built from commit `13dc3c7`.

Six spacing and radius values had been chosen by eye rather than taken from
the scale. They are back on it, and one rule that was never written down now
is.

- **A 24px button corners at `sm`, not `md`.** `md` is tuned for a 36px
  control; the same 8px on a 24px one eats a third of the height and the
  button reads as a lozenge. Three buttons in every list's view row — Create
  order, its plain twin, and Export — had been hand-set to 4px to get away
  from `md`, which put them off the ramp entirely. The rule is now in the UI
  rules and on the button's own spec card, so the next small button does not
  have to guess.
- **Smaller corrections of the same kind:** the table's loading checkbox, and
  the gaps in a column's resize grip.
- **"Leave blank for no limit" is gone from under Credit limit.** Helper text
  that teaches a control is not allowed; the box now reads **No limit** while
  it is empty, which is what empty means, and clears the moment you type.
- **Twelve more misses on record (M-078 to M-088)** — mostly from the load
  planning work, plus one from this session.

Three checks were each blind in their own way and can see again: one reported
a phone bezel as a fault because its exemption named only one of the two files
that draw it; one read code comments as if they were words on the screen; and
one crashed on the first malformed entry in the misses log instead of
reporting it.

## v1.19 — 2026-12-17

Built from commit `0c0480e`.

Nothing in the design system itself changed this time. What changed is the
misses log behind it — the record of everything Pavan has had to point out —
and the check that reads it.

- **Twenty-three more misses on record (M-055 to M-077)**, almost all from the
  load planning work: a truck that could be booked in two towns at one minute,
  a match percentage that measured the wrong thing, a handover that kept the
  last truck's column, labels that vanished in the dark theme, a whole page
  shrunk into a modal, a picture shipped at twice its own pixels.
- **The log reads again.** Eleven entries had been written in three different
  shapes, none of them the one the check expects, and `npm run eval` had been
  crashing on the first of them. They are back in the proper shape with nothing
  dropped. 77 logged, 39% guarded by a script.
- **The repeating patterns, now that they can be counted:** reaching for
  something generic over what already exists (17), unifying part of a unit but
  not all of it (14), and not looking at the edges (11).

## v1.18 — 2026-11-16

Built from commit `d511674`.

- **Accessibility is now "User view configuration"** and lives in the account menu (your initials, top right), under Profile. It is no longer at the foot of the left menu. Same settings; the panel opens under the avatar. Unified View and Customer Portal.

## v1.17 — 2026-11-13

Built from commit `172e78d`.

- **Copy pass across every module (UX-167):**
  - Sentence case everywhere: "Schedule details", "Create order".
  - One spelling per term: Ship-to, Top off, PO number, (gal).
  - "Create" makes a record; "Add" adds a row inside a form.
  - Empty lines read "No … yet."
  - 360 titles read "{name} · Asset".
- **A new check** flags Title Case or a second spelling on any new screen.

## v1.16 — 2026-11-13

Built from commit `155e847`.

- **Top off checkboxes sit at the left** of their column: the select-all comes first in the header, then "Top off", with each row's tick lined up under it. Applies to the 3PL delivery order, the Customer Portal order, and the recurring create and delivery sheets.

## v1.15 — 2026-11-13

Built from commit `aeadb2b`.

- **Asset 360 (Master Data):** the first tab is **Overview**, holding every table the Lovable asset page has: movement orders, deliveries, service orders, agreement and maintenance, compliance and leak checks, equipment, billing. Asset journey and Asset activity log stay as their own tabs.
- **Overview keeps the four figures** (tank level, capacity, deliveries, monitor) on screen while the tables scroll. Scroll down over the figures to hide them; scroll up at the top of the tables to bring them back. The other tabs scroll as before.
- **One status chip**, On rent or Available. Under the name sit two groups: what and where │ ownership and condition.
- **Monitor link** is its own card at the bottom of the right column; Unlink asks first.
- **Assets list:** a new Ship-to column (name and address), Deliveries at a fixed width, the rest sharing the space evenly. "Not linked" shows a broken-link icon.
- **Right column on every 360 page** ends with a whole card; nothing is cut at the bottom.

## v1.14 — 2026-11-13

Built from commit `6278dbd`.

- **Banners move to the top of every list**, right under the page title and above the views row, saved views, Create and Export. They sit 8px from the title and 8px from what follows. Chosen from three versions tried on Sales Orders; applies to Sales, Service Work and the Customer Portal's Orders and Invoices (UX-140).

## v1.13 — 2026-11-13

Built from commit `e8d2ce4`.

- **Archive** is a new menu item. It holds the module pages whose records Master Data now holds: 3PL directory, Sales customers and Sales assets. Master Data stays its own menu item (IX-101).
- **No Archive action** on any record any more. It had been added without being asked.
- **Activity log is always on the right**, as on the 3PL delivery order, in every module, including the Directory and Customer Portal sheets that had it as a clock icon. The right column now scrolls all the way to its last card, and Activity alone fills the column top to bottom (IX-100).
- **Modal** is as wide as its content (756–1200px), 24px from the top and bottom. **Full page** keeps its content in a centred column of the same width.
- **Settings → Information page view** (was Detail page view) shows a small looping wireframe of how a record opens: side sheet, modal or full page (IX-102).
- **3PL Orders lane:** Invitations is a plain card reading "Vendor invites · Pending" until vendors are invited.

## v1.12 — 2026-11-13

Built from commit `192a083`.

- **Every list now has the 3PL Delivery Orders head:** Table, Board and Map are tabs on the views row (in place of "All"); the Settings gear and the collapse chevron sit at the end of the search row; the chevron folds the page title and the views row. Sales, Service Work, 3PL Recurring and Directory, Master Data and the Customer Portal (IX-98).
- **Full page detail view** no longer runs end to end: the content sits in a centred column as wide as the sheet's content, between 756px and 1200px (IX-99).

## v1.11 — 2026-11-12

Built from commit `d0c18ef`.

- **Export sheet:** the count large, with calendar and filter icons beside it that open the page's own pop-ups. Below it sit headed sections with no dividers: Overview, Gallons by product, By status and Orders. 3PL Delivery Orders and Sales Orders show this summary. Applied filters show only when some are on.
- **Detail page view** lives only in the Settings gear. The ··· menu entry is gone from every sheet. Every list has the gear and the header "Search by column" tab.
- **Tables that run off to the right** now show a thin scrollbar under them: drag it, or click the track (IX-97).
- **List view is removed** from 3PL, Sales and Service Work (archived).
- **Order lines:** Qty and Top off now come right after Product on the 3PL delivery order, the Customer Portal order and the 3PL recurring create. Top off is only as wide as its header, and "gal" sits right after the quantity.
- **Delivery window timeline:** every hour is labelled, from 12a to 12a.

## v1.10 — 2026-11-10

Built from commit `de2cadb`.

- **Fixed:** on 3PL Delivery Orders the top of Create Order and the ends of the views row's line were cut off by the collapse-header fold. They are whole again.
- **New clip check** (`scripts/eval/clip-check.browser.js`): it finds anything a clipping box cuts and now runs on every page before work is reported and on every push.

## v1.9 — 2026-11-10

Built from commit `e351d83`.

- **Settings sheet:** no "Show all" on the Board or Table tab. On 3PL Delivery Orders every column and every card field now starts shown, and you switch off what you don't want.

## v1.8 — 2026-11-10

Built from commit `3cade40`.

- **Settings sheet tabs** now sit on a full-width line, and the content starts 16px below it (was 40px). The Tabs spec gains rule 3: line tabs plus their content are one unit.

## v1.7 — 2026-11-10

Built from commit `0a094cb`.

- **Settings gear** is now an outlined button, set apart from the date by a thin divider (IX-96).
- **Collapse header:** a chevron beside the gear folds away the page title and views rows so the board or table gets the room. It shows in every view, and the header comes back when you leave the page.

## v1.6 — 2026-11-10

Built from commit `c642441`.

- **Dark theme swimlanes are clearly visible.** The lane is a step lighter than the board, and the cards are darker inside it. A hovered lane now goes a shade lighter instead of fading into the board.

## v1.5 — 2026-11-10

Built from commit `6be4369`.

- **Board cards are back to their full width** in every module. The 20% narrower card from v1.4 is reverted.

## v1.4 — 2026-11-10

Built from commit `342b4cb`.

- **Board cards are 20% narrower** in every module. The lane padding stays at 8px, and about six lanes now fit on a 1440px screen.

## v1.3 — 2026-11-10

Built from commit `f7f8c14`.

- **Cursors:** the hand cursor now means "this takes you somewhere": links, link-styled text, and cards, rows and tiles that open a record. Buttons, tabs, toggles and their labels, stage steps and tick-to-select rows keep the normal arrow (IX-95, with a check).

## v1.2 — 2026-11-10

Built from commit `fd5892f`.

- **Board lanes:** an even 8px inside every lane (top, header to cards, sides and bottom), and the lane tray a little darker. This applies in every module and to the list view's lane.

## v1.1 — 2026-11-08

Built from commit `6ee1977`.

- **3PL Delivery Orders uses Version 2 only.** The displays are tabs on the views row. Version 1 is archived as "Version 1: Separate Views".
- **Settings:** one gear beside the view tabs opens a narrow sheet with three tabs: Table (columns), Board (card fields) and Detail page view (IX-93).
- **Search by column** now lives in the table header. A darker grey tab slides in at the right edge when you hover the header row (IX-94).

## v1.0 — 2026-11-08

First version on DocsHub. Built from commit `dc67c48`.

- **Detail page view:** every detail page's ··· menu starts with "Detail page view": open detail pages as Side sheet (default), Modal or Full page. One choice for all modules (IX-92).
- **View motion:** the table settles up a few pixels as it arrives, list and map slide in from the left, and the map zooms in from 80%. The board still arrives from the right.
- **List view:** the cards sit in a lane like the board's, then a gap, then the record.
- **Master Data:** Customers, Ship-tos, Products, Vendors, Terminals and Suppliers pages, each with its 360 sheet.

## Before v1.0 — highlights

### 2026-11-03
- Master Data module with Assets and Asset 360: the journey timeline, a log of type tiles over a table, and details as one card per subject.
- Full table units inside sheets. A new check flags repeated wording.

### 2026-11-02
- One board in every module; the other board versions are archived.
- Banners sit above the toolbar everywhere.
- The add button sits on the saved-views row, and the view tools sit beside the view switch.
- Lanes collapse.

### 2026-10-27 – 10-29
- Geist is the only font.
- The 3PL board no longer has a Quoting lane (archived).
- New order types and the driver unit.
- POC details card. A tick column in every picker.
- The list view's rail is narrower (296px).

### 2026-10-20 – 10-26
- Accessibility panel in the main navigation: light/dark, text size, screen size, contrast.
- The misses log became a check.
- One highlighted card per sheet.
- The shared delivery timeline and recurring section are used in every module.
- Top off comes before Qty in every lines table.
