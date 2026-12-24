import * as React from "react";
import { SheetField, SheetSection, SheetSectionNote } from "@/components/side-sheet/parts";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Switch } from "@/components/ui/switch";
import type { PassKind, PassMarkup, PassThrough } from "./changeLog";

/*
  PASS-THROUGH (Yash, 2026-12-22; freight 2026-12-24). On ANY 3PL record,
  whatever its rate type, the vendor's own fees, taxes and freight are billed on
  to the customer with one % markup each. Three switches, off by default, each
  in the section it replaces: on, the fees (taxes, freight) that apply here are
  not shown and not charged; off, they come back as they were. 0% bills the vendor's figure as
  it is. Percent only in phase 1 — no $ markup.
*/

const KINDS: PassKind[] = ["fee", "tax", "freight"];
const OFF: PassMarkup = { on: false, value: "" };
export const NO_PASS: PassThrough = { fee: OFF, tax: OFF, freight: OFF };
/** The filter value a passed-through fee, tax or freight goes by. */
export const PASS_LABEL = "Pass-through";

/** "Vendor + 10%", or "Vendor provided" with no markup. */
export function passText(m: PassMarkup): string {
  const n = Number(m.value) || 0;
  return n > 0 ? `Vendor + ${n}%` : "Vendor provided";
}

/** How a change states the pass-through, or null when it did not move. */
export function passNote(now: PassThrough | undefined, before: PassThrough | undefined): string | null {
  const p = now ?? NO_PASS;
  const was = before ?? NO_PASS;
  const say = (m: PassMarkup) => (m.on ? passText(m) : "Off");
  if (KINDS.every((k) => say(p[k]) === say(was[k]))) return null;
  return `Pass-through · Fee: ${say(p.fee)} · Tax: ${say(p.tax)} · Freight: ${say(p.freight)}`;
}

/** Digits and one decimal point. */
export const cleanPercent = (v: string) => {
  const [whole, ...rest] = v.replace(/[^0-9.]/g, "").split(".");
  return rest.length ? `${whole}.${rest.join("")}` : whole;
};

interface PassProps {
  kind: PassKind;
  value: PassThrough;
  onChange: (next: PassThrough) => void;
}

/* THE NOTE — one markup over several vendor lines. Tax names stay neutral:
   the vendor submits an amount under any label. */
const EXAMPLE: Record<PassKind, { copy: string; head: string; lines: [string, number][] }> = {
  fee: {
    copy: "Bills the vendor's fees plus your markup, instead of the fees here.",
    head: "Fee",
    lines: [
      ["Delivery fee", 50],
      ["Standard fee", 20],
    ],
  },
  tax: {
    copy: "Bills the vendor's taxes plus your markup, instead of the taxes here.",
    head: "Tax",
    lines: [
      ["Tax 1", 30],
      ["Tax 2", 10],
    ],
  },
  freight: {
    copy: "Bills the vendor's freight plus your markup, instead of the freight here.",
    head: "Freight",
    lines: [["Freight", 120]],
  },
};
const usd = (n: number) => `$${n.toFixed(2)}`;

export function PassNote({ kind }: { kind: PassKind }) {
  const { copy, head, lines } = EXAMPLE[kind];
  const total = lines.reduce((t, [, n]) => t + n, 0);
  return (
    <SheetSectionNote label={`About ${kind} pass-through`}>
      <div className="flex flex-col gap-2 text-muted-foreground">
        <p>{copy}</p>
        <table className="w-full tabular-nums">
          <thead>
            <tr className="border-b border-border">
              <th className="py-1 text-left font-medium">{head}</th>
              <th className="py-1 text-right font-medium">Vendor</th>
              <th className="py-1 text-right font-medium">Billed (+10%)</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(([name, n]) => (
              <tr key={name}>
                <td className="py-1">{name}</td>
                <td className="py-1 text-right">{usd(n)}</td>
                <td className="py-1 text-right">{usd(n * 1.1)}</td>
              </tr>
            ))}
            {lines.length > 1 && (
              <tr className="border-t border-border font-medium text-foreground">
                <td className="py-1">Total</td>
                <td className="py-1 text-right">{usd(total)}</td>
                <td className="py-1 text-right">{usd(total * 1.1)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </SheetSectionNote>
  );
}

function MarkupInput({ kind, value, onChange, className }: PassProps & { className?: string }) {
  return (
    <InputGroup className={className}>
      <InputGroupInput
        inputMode="decimal"
        value={value[kind].value}
        placeholder="0"
        aria-label={`Markup on vendor ${kind === "fee" ? "fees" : kind === "tax" ? "taxes" : "freight"} (%)`}
        onChange={(e) => onChange({ ...value, [kind]: { ...value[kind], value: cleanPercent(e.target.value) } })}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupText>%</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );
}
const turn = (value: PassThrough, kind: PassKind, on: boolean): PassThrough => ({ ...value, [kind]: { ...value[kind], on } });

type SectionProps = PassProps & {
  title: string;
  /** The section's own control, while its list shows. */
  action?: React.ReactNode;
  /** What applies here — shown while the vendor's is not passed through. */
  children: React.ReactNode;
};

/** A 3PL record's Fee, Tax or Freight section. */
export function PassThroughSection({ kind, title, action, value, onChange, children }: SectionProps) {
  const { on } = value[kind];
  const pass = { kind, value, onChange };
  return (
    <SheetSection title={title} id={`pricing-${kind}`} action={on ? undefined : action}>
      <SwitchRow {...pass}>
        {on && (
          <div className="grid grid-cols-2 gap-4 border-t border-border p-4">
            <SheetField label="Markup">
              <MarkupInput {...pass} />
            </SheetField>
          </div>
        )}
      </SwitchRow>
      {!on && children}
    </SheetSection>
  );
}

/** PASS-THROUGH LEADS THE SECTION in a box of its own — its
 *  note beside its label, the switch hard right (UX-105); `children` open
 *  under it. */
function SwitchRow({ kind, value, onChange, children }: PassProps & { children?: React.ReactNode }) {
  const id = `pass-${kind}`;
  return (
    <div className="overflow-hidden rounded-md border border-fp-outline-1">
      <div className="flex items-center justify-between gap-4 bg-fp-surface-1a px-4 py-3">
        <span className="flex items-center gap-1.5">
          <label htmlFor={id} className="text-sm font-medium">
            Pass-through
          </label>
          <PassNote kind={kind} />
        </span>
        <Switch id={id} checked={value[kind].on} onCheckedChange={(on) => onChange(turn(value, kind, on))} />
      </div>
      {children}
    </div>
  );
}
