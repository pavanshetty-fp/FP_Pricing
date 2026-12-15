import * as React from "react";
import { toast } from "sonner";
import { Boxes, ImageUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/ui/combobox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SheetField, SheetSection } from "@/components/side-sheet/parts";
import { RecordSheet, useDraftSaveState, DraftStatusChip } from "../RecordSheet";
import { RailCard, SheetRail } from "../SheetCards";
import { NOW } from "./changeLog";
import { useChangeLog } from "./changeLogStore";
import { EmailSheet, PreviewCard } from "./NoticeParts";
import { CURRENT_USER } from "./seed";
import {
  MODE_LABEL,
  PARTS,
  PART_LABEL,
  SUBJECT_VARS,
  TENANT_DECIMALS,
  createTemplate,
  emailsOf,
  runRule,
  updateTemplate,
  useNotices,
  type NoticeTemplate,
  type PartMode,
} from "./notices";

/*
  PRICE NOTICES › TEMPLATE (Yash, 2026-12-15). How a notice shows the
  engine's price — never what the price is. Each part shown separately, in
  the price, or not shown; fees and taxes one column or one each; quantity,
  decimals, subject, logo and disclaimers.

  THE SAME FIELDS IN TWO PLACES — here, and under the template a notice rule
  picks (the mock). An existing template autosaves (UV interactions §1); a
  new one is created by its footer.
*/

export type TemplateDraft = Omit<NoticeTemplate, "id" | "editedAt" | "editedBy">;

const BLANK: TemplateDraft = {
  name: "",
  parts: { margin: "separate", fee: "separate", tax: "separate", freight: "separate", adders: "separate" },
  feeColumns: "one",
  taxColumns: "one",
  quantity: 1,
  decimals: null,
  subject: "Today's pricing for {Customer}",
  logo: "fleetpanda-fuels-logo.png",
  logoMeta: "PNG · 47 KB",
  disclaimers: "",
};

const DECIMALS = [`Tenant setting (${TENANT_DECIMALS})`, "2", "3", "4", "5"];
const MODES: PartMode[] = ["separate", "include", "hide"];

export const draftOf = (t: NoticeTemplate | undefined): TemplateDraft => {
  if (!t) return BLANK;
  const { id: _i, editedAt: _a, editedBy: _b, ...rest } = t;
  return rest;
};

/** Price parts, columns and the email's parts — a template's fields. */
export function TemplateFields({ d, setD, idPrefix }: { d: TemplateDraft; setD: (f: (x: TemplateDraft) => TemplateDraft) => void; idPrefix: string }) {
  const setPart = (p: (typeof PARTS)[number], m: PartMode) => setD((x) => ({ ...x, parts: { ...x.parts, [p]: m } }));
  const file = React.useRef<HTMLInputElement>(null);
  /* THE LOGO OPENS THE FILE PICKER — the image is kept on the template and
     drawn in the email. */
  const upload = (f: File | undefined) => {
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () =>
      setD((x) => ({ ...x, logo: f.name, logoSrc: String(reader.result), logoMeta: `${(f.name.split(".").pop() ?? "").toUpperCase()} · ${Math.max(1, Math.round(f.size / 1024))} KB` }));
    reader.readAsDataURL(f);
  };
  return (
    <>
      <SheetSection title="Price parts" flush>
        <table className="w-full table-fixed border-collapse text-sm">
          <thead>
            <tr className="border-b border-border bg-fp-table-header">
              <th className="px-3 py-2.5 text-left font-medium">Part</th>
              {MODES.map((m) => (
                <th key={m} className="px-3 py-2.5 text-center font-medium">
                  {MODE_LABEL[m]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PARTS.map((p) => (
              <tr key={p} className="h-11 border-b border-border last:border-b-0">
                <td className="px-3">{PART_LABEL[p]}</td>
                {MODES.map((m) => (
                  <td key={m} className="px-3 text-center">
                    <RadioGroup value={d.parts[p]} onValueChange={(v) => setPart(p, v as PartMode)} className="inline-flex">
                      <RadioGroupItem value={m} aria-label={`${PART_LABEL[p]}: ${MODE_LABEL[m]}`} />
                    </RadioGroup>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </SheetSection>

      <SheetSection title="Columns">
        <div className="grid grid-cols-2 gap-x-6 gap-y-5">
          <SheetField label="Fee columns">
            <Segments
              value={d.feeColumns}
              options={[
                ["one", "One column"],
                ["each", "Column per fee"],
              ]}
              onChange={(feeColumns) => setD((x) => ({ ...x, feeColumns }))}
              disabled={d.parts.fee !== "separate"}
              label="Fee columns"
            />
          </SheetField>
          <SheetField label="Tax columns">
            <Segments
              value={d.taxColumns}
              options={[
                ["one", "One column"],
                ["each", "Column per tax"],
              ]}
              onChange={(taxColumns) => setD((x) => ({ ...x, taxColumns }))}
              disabled={d.parts.tax !== "separate"}
              label="Tax columns"
            />
          </SheetField>
          <SheetField label="Quantity">
            <InputGroup>
              <InputGroupInput
                type="number"
                min={1}
                value={String(d.quantity)}
                onChange={(e) => setD((x) => ({ ...x, quantity: Math.max(1, Number(e.target.value) || 1) }))}
                aria-label="Quantity in gallons"
              />
              <InputGroupAddon align="inline-end">
                <InputGroupText>gal</InputGroupText>
              </InputGroupAddon>
            </InputGroup>
          </SheetField>
          <SheetField label="Decimal places">
            <Combobox
              className="w-full"
              value={d.decimals === null ? DECIMALS[0] : String(d.decimals)}
              options={DECIMALS}
              searchThreshold={99}
              onValueChange={(v) => setD((x) => ({ ...x, decimals: v === DECIMALS[0] ? null : Number(v) }))}
              aria-label="Decimal places"
            />
          </SheetField>
        </div>
      </SheetSection>

      <SheetSection title="Email">
        <SheetField
          label={
            <span className="flex items-center justify-between">
              Subject
              {unusedVars(d.subject).length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="xs">
                    <Plus />
                    Add variable
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {unusedVars(d.subject).map((v) => (
                    <DropdownMenuItem key={v} onSelect={() => setD((x) => ({ ...x, subject: `${x.subject}${x.subject.endsWith(" ") || !x.subject ? "" : " "}${v}` }))}>
                      {v}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              )}
            </span>
          }
        >
          <SubjectInput value={d.subject} onChange={(subject) => setD((x) => ({ ...x, subject }))} />
        </SheetField>
        <SheetField label="Logo">
          <input
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/svg+xml"
            className="hidden"
            aria-label="Logo file"
            id={`${idPrefix}-logo`}
            onChange={(e) => {
              upload(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {d.logo ? (
            <div className="flex items-center gap-3 rounded-md border border-border p-2 pr-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-md border border-border bg-fp-surface-1b">
                {d.logoSrc ? (
                  <img src={d.logoSrc} alt="" className="size-10 object-contain" />
                ) : (
                  <span className="flex size-8 items-center justify-center rounded-md bg-brand text-brand-foreground [&_svg]:size-5">
                    <Boxes />
                  </span>
                )}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{d.logo}</span>
                {d.logoMeta && <span className="text-xs text-muted-foreground">{d.logoMeta}</span>}
              </span>
              <Button variant="ghost" size="icon-sm" aria-label="Replace logo" onClick={() => file.current?.click()}>
                <ImageUp />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label="Remove logo" onClick={() => setD((x) => ({ ...x, logo: null, logoSrc: null, logoMeta: undefined }))}>
                <Trash2 />
              </Button>
            </div>
          ) : (
            <Button variant="outline" className="w-fit" onClick={() => file.current?.click()}>
              <ImageUp />
              Upload logo
            </Button>
          )}
        </SheetField>
        <SheetField label="Disclaimers">
          <Textarea rows={4} value={d.disclaimers} onChange={(e) => setD((x) => ({ ...x, disclaimers: e.target.value }))} aria-label="Disclaimers" />
        </SheetField>
      </SheetSection>
    </>
  );
}

export function NoticeTemplateSheet({
  id,
  level = 1,
  onClose,
  onCreated,
}: {
  id: string | null;
  level?: 1 | 2;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const n = useNotices();
  const log = useChangeLog();
  const creating = id === null;
  const [start] = React.useState<TemplateDraft>(() => draftOf(n.templates.find((x) => x.id === id)));
  const [d, setD] = React.useState<TemplateDraft>(start);
  const saveState = useDraftSaveState(d, !creating);
  const [expanded, setExpanded] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (creating) return;
    const t = window.setTimeout(() => {
      if (!d.name.trim() || JSON.stringify(d) === JSON.stringify(start)) return;
      updateTemplate({ ...d, name: d.name.trim(), id: id!, editedAt: NOW, editedBy: CURRENT_USER }, CURRENT_USER);
    }, 600);
    return () => window.clearTimeout(t);
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps

  const usedBy = n.rules.filter((r) => r.templateId === id);
  /* THE PREVIEW — the first rule on this template, else the first rule. */
  const sample = usedBy[0] ?? n.rules[0];
  const emails = React.useMemo(() => {
    if (!sample) return [];
    const run = runRule(sample, log.rows, log.entityMap, n.holds, NOW);
    const tpl: NoticeTemplate = { ...d, id: id ?? "draft", editedAt: NOW, editedBy: CURRENT_USER };
    return emailsOf(sample, run, { recipients: n.recipients, template: tpl, overrides: n.reps, sendId: "preview", t: NOW }).filter((e) => e.status !== "noRecipient");
  }, [d, sample, log.rows, log.entityMap, n.holds, n.recipients, n.reps, id]);

  const missing = [!d.name.trim() && { key: "name", label: "Enter a name", target: "tpl-details" }].filter(Boolean) as { key: string; label: string; target: string }[];
  const create = () => {
    if (missing.length) return;
    const t = createTemplate({ ...d, name: d.name.trim() }, CURRENT_USER);
    toast.success(`${t.name} created`);
    onCreated?.(t.id);
    onClose();
  };

  return (
    <RecordSheet
      open
      level={level}
      onOpenChange={(v) => !v && onClose()}
      mode={creating ? "create" : "edit"}
      fit={{ tables: [[200, 150, 150, 150]], rail: true }}
      createTitle="Create template"
      editTitle={d.name || "Template"}
      createAction="Create template"
      editAction=""
      showCancel={false}
      noFooter={!creating}
      pending={creating ? missing : undefined}
      headerAside={creating ? undefined : <DraftStatusChip tone="neutral" label="Draft" saveState={saveState} showStatus={false} />}
      headerSubtitle={<span className="text-sm text-muted-foreground">Price notices</span>}
      onSubmit={create}
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_var(--fp-rail-w,340px)]">
        <div className="flex min-w-0 flex-col gap-10">
          <SheetSection title="Details" id="tpl-details">
            <SheetField label="Name" required>
              <Input value={d.name} onChange={(e) => setD((x) => ({ ...x, name: e.target.value }))} placeholder="Enter template name" />
            </SheetField>
          </SheetSection>
          <TemplateFields d={d} setD={setD} idPrefix="tpl" />
        </div>
        <SheetRail>
          <PreviewCard emails={emails} onExpand={setExpanded} />
          {!creating && (
            <RailCard title="Used by">
              <ul className="flex flex-col">
                {usedBy.length ? (
                  usedBy.map((r) => (
                    <li key={r.id} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-sm">
                      <span className="truncate">{r.name}</span>
                      <span className="text-xs text-muted-foreground">{r.code}</span>
                    </li>
                  ))
                ) : (
                  <li className="px-4 py-2.5 text-sm text-muted-foreground">No notice rules yet.</li>
                )}
              </ul>
            </RailCard>
          )}
        </SheetRail>
      </div>
      {expanded !== null && <EmailSheet emails={emails} start={expanded} level={2} onClose={() => setExpanded(null)} />}
    </RecordSheet>
  );
}

/** Two or three choices side by side — the shared segmented toggle. */
function Segments<T extends string>({ value, options, onChange, disabled, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; disabled?: boolean; label: string }) {
  return (
    <ToggleGroup type="single" variant="outline" size="sm" value={value} onValueChange={(v) => v && onChange(v as T)} disabled={disabled} aria-label={label} className="w-fit">
      {options.map(([v, text]) => (
        <ToggleGroupItem key={v} value={v} className="px-3 text-sm font-normal data-[state=on]:font-medium">
          {text}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** The variables not yet in the subject — each goes in once. */
const unusedVars = (subject: string) => SUBJECT_VARS.filter((v) => !subject.includes(v));

/**
 * THE SUBJECT, WITH ITS VARIABLES (Yash, 2026-12-15) — typing `{` lists the
 * variables not yet used, narrowed by what follows it; ↑ ↓ move, Enter or a
 * click puts one in, Esc closes. Focus stays in the field.
 */
function SubjectInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = React.useRef<HTMLInputElement>(null);
  const [at, setAt] = React.useState<number | null>(null);
  const [active, setActive] = React.useState(0);
  const caret = ref.current?.selectionStart ?? value.length;
  const query = at === null ? "" : value.slice(at + 1, caret).toLowerCase();
  const options = at === null ? [] : unusedVars(value).filter((v) => v.slice(1, -1).toLowerCase().startsWith(query));
  const open = at !== null && options.length > 0;

  const watch = (next: string, pos: number) => {
    const open = next.lastIndexOf("{", pos - 1);
    const fragment = open < 0 ? "" : next.slice(open, pos);
    setAt(open >= 0 && !fragment.includes("}") && !/\s/.test(fragment) ? open : null);
    setActive(0);
  };
  const pick = (v: string) => {
    if (at === null) return;
    const next = `${value.slice(0, at)}${v}${value.slice(caret)}`;
    onChange(next);
    setAt(null);
    requestAnimationFrame(() => {
      const pos = at + v.length;
      ref.current?.focus();
      ref.current?.setSelectionRange(pos, pos);
    });
  };

  return (
    <Popover open={open}>
      <PopoverAnchor asChild>
        <Input
          ref={ref}
          value={value}
          aria-label="Subject"
          aria-expanded={open}
          aria-autocomplete="list"
          onChange={(e) => {
            onChange(e.target.value);
            watch(e.target.value, e.target.selectionStart ?? e.target.value.length);
          }}
          onBlur={() => setAt(null)}
          onKeyDown={(e) => {
            if (!open) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => (i + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
            } else if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              pick(options[active]);
            } else if (e.key === "Escape") {
              e.preventDefault();
              setAt(null);
            }
          }}
        />
      </PopoverAnchor>
      <PopoverContent align="start" className="w-56 p-1" onOpenAutoFocus={(e) => e.preventDefault()}>
        <ul role="listbox" aria-label="Variables">
          {options.map((v, i) => (
            <li
              key={v}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(v);
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer rounded-sm px-2 py-1.5 text-sm ${i === active ? "bg-accent" : ""}`}
            >
              {v}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
