import * as React from "react";
import { toast } from "sonner";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { SheetField, SheetSection } from "@/components/side-sheet/parts";
import {
  TableCellSelect,
  TableRequiredLabel,
} from "@/components/form-layout/table-cells";
import { LocationMap } from "../../customer-portal/LocationMap";
import { RecordSheet } from "../RecordSheet";
import { TokenMultiSelect } from "../TokenMultiSelect";
import { CUSTOMERS, PRODUCTS, productOf } from "./seed";
import {
  MODE_LABEL,
  addShipto,
  jobFor,
  jobMessage,
  modeOf,
  nearestFrom,
  useChangeLog,
} from "./changeLogStore";
import { lockMessage, useBulkLock } from "./bulkRules";
import { miles, type Point } from "./nearestMarket";

/*
  ADD A SHIP-TO (Yash, 2026-12-02) — the live Add ShipTo form's parts that
  pricing reads, on the shared create sheet: the customer and the site's name,
  its location (the ship-to map: search or press, then confirm), and Pricing
  setup — a row per product with its rate type and market.

  THE MARKET FOLLOWS THE CUSTOMER'S SHIP-TO PRICING (PM, 2026-12-02):
  · Nearest market — the nearest market to the pin, filled in; "Nearest
    market · 38 mi" under it. Picking another makes it the person's.
  · Customer pricing — the customer's market; the
    list still opens with the nearest first, each market's distance beside it.
*/

const TH = "px-3 py-2.5 text-left";

export function AddShiptoSheet({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: (rowId: string) => void;
}) {
  if (!open) return null;
  return <AddShiptoBody onClose={onClose} onAdded={onAdded} />;
}

function AddShiptoBody({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (rowId: string) => void;
}) {
  const log = useChangeLog();
  const ents = log.entityMap;
  const lock = useBulkLock();
  const [customer, setCustomer] = React.useState("");
  const [name, setName] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [point, setPoint] = React.useState<Point | null>(null);
  const [products, setProducts] = React.useState<string[]>([]);
  /* Markets picked by hand, by product id — the person's, never replaced. */
  const [hand, setHand] = React.useState<Record<string, string>>({});

  const cust = CUSTOMERS.find((c) => c.name === customer);
  const mode = cust ? modeOf(cust.id, log) : null;
  /* What a new ship-to of this customer starts from. */
  const start = React.useMemo(() => {
    if (!cust) return null;
    return (
      log.customerOwn[cust.id] ??
      log.rows.find(
        (r) =>
          r.customerId === cust.id && r.applied === "customer" && r.configured,
      ) ??
      log.rows.find((r) => r.customerId === cust.id && r.configured) ??
      null
    );
  }, [cust, log.customerOwn, log.rows]);

  const pickCustomer = (v: string) => {
    setCustomer(v);
    setHand({});
    const c = CUSTOMERS.find((x) => x.name === v);
    /* ITS USUAL PRODUCTS, to start — the three it prices most. */
    const tally = new Map<string, number>();
    for (const r of log.rows)
      if (c && r.customerId === c.id)
        tally.set(r.productId, (tally.get(r.productId) ?? 0) + 1);
    setProducts(
      [...tally.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([id]) => productOf(id).name),
    );
  };

  /* THE MARKETS, NEAREST FIRST — every market with a location, by road miles. */
  const ranked = React.useMemo(
    () => nearestFrom(point, { entities: log.entities, meta: log.meta }),
    [point, log.entities, log.meta],
  );
  const distance = new Map(ranked.map((c) => [c.id, c.miles]));
  const nameOf = (id: string) => ents.get(id)?.name ?? "";
  const marketNames = [
    ...ranked.map((c) => nameOf(c.id)),
    ...[...ents.values()]
      .filter((e) => e.setting === "market" && !distance.has(e.id))
      .map((e) => e.name),
  ];
  const idOfMarket = (n: string) =>
    [...ents.values()].find((e) => e.setting === "market" && e.name === n)
      ?.id ?? "";

  /** A product's market as the form shows it, and where it came from. */
  const auto = (): { id: string; via: string } => {
    /* NEAREST MARKET WAITS FOR THE PIN — never the customer's old market. */
    if (mode === "nearest")
      return ranked[0]
        ? { id: ranked[0].id, via: `Nearest market · ${miles(ranked[0].miles)}` }
        : { id: "", via: "Nearest market" };
    return { id: start?.market ?? "", via: mode ? MODE_LABEL[mode] : "" };
  };
  const marketFor = (pid: string) =>
    hand[pid] ? { id: hand[pid], via: "Manual" } : auto();
  const productIds = products
    .map((n) => PRODUCTS.find((p) => p.name === n)?.id)
    .filter((x): x is string => !!x);

  const missing = [
    !cust && {
      key: "customer",
      label: "Choose a customer",
      target: "add-shipto-details",
    },
    !name.trim() && {
      key: "name",
      label: "Enter a name",
      target: "add-shipto-details",
    },
    !point && {
      key: "location",
      label: "Confirm the location",
      target: "add-shipto-location",
    },
    !productIds.length && {
      key: "products",
      label: "Add a product",
      target: "add-shipto-pricing",
    },
  ].filter(Boolean) as { key: string; label: string; target: string }[];

  const submit = () => {
    if (lock) return void toast.warning(lockMessage(lock.name));
    if (missing.length || !cust) return;
    if (jobFor(cust.id, log)) return void toast.warning(jobMessage(cust.id));
    const markets = Object.fromEntries(
      Object.entries(hand).filter(([pid]) => productIds.includes(pid)),
    );
    const res = addShipto({
      customerId: cust.id,
      name: name.trim(),
      address: address.trim(),
      point,
      products: productIds,
      markets,
    });
    toast.success(
      `${name.trim()} added${mode === "nearest" ? ` · ${nameOf(ranked[0]?.id ?? "") || "market"} assigned` : ""}`,
    );
    onAdded(`${res.shiptoId}~${productIds[0]}`);
    onClose();
  };

  return (
    <RecordSheet
      open
      onOpenChange={(v) => !v && onClose()}
      mode="create"
      size="data"
      fit={{ tables: [[240, 180, 240]] }}
      createTitle="Add ship-to"
      editTitle=""
      createAction="Add ship-to"
      editAction=""
      showCancel={false}
      pending={missing}
      headerSubtitle={
        <span className="text-sm text-muted-foreground">
          Pricing configuration
        </span>
      }
      onSubmit={submit}
    >
      <div className="flex min-w-0 flex-col gap-10">
        <SheetSection title="Details" id="add-shipto-details">
          <div className="grid grid-cols-2 gap-4">
            <SheetField label="Customer" required>
              <Combobox
                value={customer}
                options={CUSTOMERS.map((c) => c.name)}
                placeholder="Select customer"
                searchPlaceholder="Search customers…"
                onValueChange={pickCustomer}
                aria-label="Customer"
                className="w-full"
              />
            </SheetField>
            <SheetField label="Name" required>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter ship-to name"
              />
            </SheetField>
          </div>
        </SheetSection>

        <SheetSection title="Location" id="add-shipto-location">
          <LocationMap
            className="h-80"
            address={address}
            location={point}
            geofence={null}
            assets={[]}
            onAssetMove={() => {}}
            onConfirm={(p) => {
              setPoint({
                lat: Number(p.lat.toFixed(6)),
                lng: Number(p.lng.toFixed(6)),
              });
              setAddress(
                [p.street, p.city, p.state].filter(Boolean).join(", ") ||
                  `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`,
              );
            }}
          />
        </SheetSection>

        <SheetSection title="Pricing setup" id="add-shipto-pricing">
          <SheetField label="Products" required>
            <TokenMultiSelect
              options={PRODUCTS.map((p) => p.name)}
              value={products}
              onChange={setProducts}
              addLabel="Add products"
              searchPlaceholder="Search products…"
            />
          </SheetField>
        </SheetSection>

        {/* A ROW PER PRODUCT — its rate type and its market (the live form's
            "Add Pricing for a Product"). The section is the table's frame. */}
        {productIds.length > 0 && (
          <SheetSection title="Markets" id="add-shipto-markets" flush>
            <table className="w-full table-fixed border-collapse">
              <colgroup>
                <col className="w-[38%]" />
                <col className="w-[26%]" />
                <col />
              </colgroup>
              <thead>
                <tr className="border-b border-border bg-fp-table-header">
                  <th className={TH}>
                    <TableRequiredLabel>Product</TableRequiredLabel>
                  </th>
                  <th className={TH}>
                    <TableRequiredLabel>Rate type</TableRequiredLabel>
                  </th>
                  <th className={TH}>
                    <TableRequiredLabel required>Market</TableRequiredLabel>
                  </th>
                </tr>
              </thead>
              <tbody>
                {productIds.map((pid) => {
                  const m = marketFor(pid);
                  return (
                    <tr
                      key={pid}
                      className="h-11 border-b border-border last:border-b-0"
                    >
                      <td className="truncate px-3 text-sm">
                        {productOf(pid).name}
                      </td>
                      <td className="truncate px-3 text-sm">
                        {start ? nameOf(start.rateType) : "—"}
                      </td>
                      <td className="relative p-0">
                        <TableCellSelect
                          value={nameOf(m.id)}
                          options={marketNames}
                          description={
                            m.via ? (
                              <span className="text-xs text-muted-foreground">
                                {m.via}
                              </span>
                            ) : undefined
                          }
                          optionTag={(o) => {
                            const d = distance.get(idOfMarket(o));
                            return d === undefined ? null : (
                              <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                                {miles(d)}
                              </span>
                            );
                          }}
                          placeholder="Select market"
                          aria-label={`Market for ${productOf(pid).name}`}
                          onChange={(v) =>
                            /* PICKING WHAT THE FORM FILLED IN is not a hand pick. */
                            setHand((h) => {
                              const { [pid]: _was, ...rest } = h;
                              return idOfMarket(v) === auto().id
                                ? rest
                                : { ...rest, [pid]: idOfMarket(v) };
                            })
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </SheetSection>
        )}
      </div>
    </RecordSheet>
  );
}
